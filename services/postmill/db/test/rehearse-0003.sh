#!/usr/bin/env bash
# Offline rehearsal of migration 0003 (upstream v2.0.0 delta) on a LOCAL throwaway Postgres (never the Supabase project).
# Usage: rehearse-0003.sh [db-name]   Needs: local postgres + pgvector, root/sudo to the postgres user, node.
# It builds a database shaped like the shared one (pgvector in `extensions`, postmill schema and the two restricted roles prepared by the
# real admin file), applies 0001 + 0002 as postmill_migrator, then 0003 exactly as production would, and checks:
# guard, timings, catalog before/after, re-run failure mode, runtime-role privileges (DML yes, DDL no), new enum value usable after commit.
# Existing roles are reused (their passwords are NOT changed); a missing role is created with a throwaway password. Nothing outside DB $1 is touched.
set -uo pipefail
DB=${1:-v2d_rehearsal}
here=$(cd "$(dirname "$0")/.." && pwd)
M=$here/migrations
MIGPW=${POSTMILL_REHEARSAL_MIGRATOR_PW:-mig}; RTPW=${POSTMILL_REHEARSAL_RUNTIME_PW:-rt}
pg() { su postgres -c "psql -X -At -v ON_ERROR_STOP=1 -d $1 -c \"$2\""; }
asM() { PGPASSWORD=$MIGPW psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postmill_migrator -d "$DB" "$@"; }
asR() { PGPASSWORD=$RTPW psql -X -At -h 127.0.0.1 -U postmill_runtime -d "$DB" "$@"; }
say() { printf '\n== %s\n' "$*"; }
fail=0; check() { if [ "$1" = ok ]; then echo "  ok   $2"; else echo "  FAIL $2"; fail=1; fi; }

echo "# 0003 rehearsal on LOCAL scratch Postgres ($(su postgres -c "psql -At -c 'show server_version'" | cut -d' ' -f1)), database $DB, NOT Supabase"
echo "# date: $(date -u +%FT%TZ)"
for f in 0001_postmill_baseline 0002_postmill_pgvector 0003_postmill_v2_delta; do echo "# $f.sql sha256 $(sha256sum "$M/$f.sql" | cut -d' ' -f1)"; done

say "guard (db/cli.mjs) over every migration and the admin file"
node "$here/cli.mjs" sql "$M"/*.sql && check ok "guard passes all migrations" || check no "guard"
node "$here/cli.mjs" admin "$here"/admin/*.sql >/dev/null && check ok "guard passes the admin file" || check no "admin guard"

say "build scratch database shaped like production"
su postgres -c "psql -X -At -c 'drop database if exists $DB'" >/dev/null 2>&1
su postgres -c "psql -X -At -c 'create database $DB'" >/dev/null
pg "$DB" "create schema extensions; create extension vector with schema extensions;" >/dev/null
for r in postmill_migrator:$MIGPW postmill_runtime:$RTPW; do
  n=${r%%:*}; pw=${r##*:}
  [ "$(pg postgres "select count(*) from pg_roles where rolname='$n'")" = 1 ] || su postgres -c "psql -X -q -c \"create role $n login password '$pw' nosuperuser nocreatedb nocreaterole nobypassrls\""
done
tmp=$(mktemp); chmod 644 "$tmp"; grep -v -E '^CREATE ROLE' "$here/admin/00_prepare_postmill.sql" > "$tmp"   # roles handled above; everything else is the real admin file
su postgres -c "psql -X -q -v ON_ERROR_STOP=1 -d $DB -f $tmp" >/dev/null; rm -f "$tmp"
echo "  schema + grants prepared by the real admin file; pgvector: $(pg "$DB" "select extversion||' in '||extnamespace::regnamespace from pg_extension where extname='vector'")"

say "apply 0001 + 0002 as postmill_migrator (the state production is in today)"
asM -f "$M/0001_postmill_baseline.sql" && asM -f "$M/0002_postmill_pgvector.sql" && check ok "baseline + pgvector applied" || check no "baseline"
echo "  tables=$(pg "$DB" "select count(*) from pg_tables where schemaname='postmill'") indexes=$(pg "$DB" "select count(*) from pg_indexes where schemaname='postmill'") enums=$(pg "$DB" "select count(*) from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='postmill' and t.typtype='e'")"
say "pre-flight (read only) before 0003"
asM -At -f "$here/verify/0003_preflight.sql" | grep '^preflight' | sed 's/^/  /'
asM -At -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort > "$DB.before.catalog"

say "apply 0003 as postmill_migrator, timed"
s=$(date +%s.%N); asM -f "$M/0003_postmill_v2_delta.sql"; rc=$?; e=$(date +%s.%N)
printf '  exit=%s elapsed=%.3fs\n' "$rc" "$(echo "$e - $s" | bc)"; [ $rc = 0 ] && check ok "0003 applied" || check no "0003 apply"
echo "  tables=$(pg "$DB" "select count(*) from pg_tables where schemaname='postmill'") indexes=$(pg "$DB" "select count(*) from pg_indexes where schemaname='postmill'") constraints=$(pg "$DB" "select count(*) from pg_constraint k join pg_namespace n on n.oid=k.connamespace where n.nspname='postmill'") enums=$(pg "$DB" "select count(*) from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='postmill' and t.typtype='e'")"
asM -At -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort > "$DB.after.catalog"
echo "  catalog lines before=$(wc -l < "$DB.before.catalog") after=$(wc -l < "$DB.after.catalog"); removed by 0003 (expected: the 2 replaced indexes, 4 NOT NULL flags, nothing else):"
diff "$DB.before.catalog" "$DB.after.catalog" | grep '^<' | cut -c1-150 | sed 's/^/    /'

say "re-run 0003 (failure mode)"
asM -f "$M/0003_postmill_v2_delta.sql" 2>&1 | sed 's/^/  /'; [ "${PIPESTATUS[0]}" != 0 ] && check ok "second apply fails" || check no "second apply unexpectedly succeeded"
asM -At -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort | cmp -s - "$DB.after.catalog" && check ok "catalog unchanged by the failed re-run (single transaction rolled back)" || check no "catalog changed by re-run"

say "runtime role: DML on every table incl. the 15 new ones, no DDL"
bad=$(asR -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='postmill' and c.relkind='r' and not (has_table_privilege('postmill_runtime', c.oid, 'SELECT') and has_table_privilege('postmill_runtime', c.oid, 'INSERT') and has_table_privilege('postmill_runtime', c.oid, 'UPDATE') and has_table_privilege('postmill_runtime', c.oid, 'DELETE'))")
[ "$bad" = 0 ] && [ "$(pg "$DB" "select count(*) from pg_tables where schemaname='postmill'")" -ge 115 ] && check ok "postmill_runtime has SELECT/INSERT/UPDATE/DELETE on all $(pg "$DB" "select count(*) from pg_tables where schemaname='postmill'") tables (tables without full DML: $bad)" || check no "tables without full DML: $bad"
extra=$(asR -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace cross join lateral aclexplode(c.relacl) a where n.nspname='postmill' and c.relkind='r' and a.grantee='postmill_runtime'::regrole and a.privilege_type not in ('SELECT','INSERT','UPDATE','DELETE')")
[ "$extra" = 0 ] && check ok "runtime role holds no privilege beyond DML (TRUNCATE/REFERENCES/TRIGGER: $extra)" || check no "extra privileges: $extra"
echo "  sequences in postmill: $(pg "$DB" "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='postmill' and c.relkind='S'") (ids are cuid/uuid text; default privileges for sequences are unchanged if any appear)"
new15=$(asR -c "select string_agg(relname, ',' order by relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='postmill' and c.relkind='r' and relname in ('RedeemedLifetimeCode','FileUsageEvent','SubscriptionGrantIntent','OrganizationDeletionIntent','SubscriptionCancellationFeedback','PaymentEventEffect','PaymentRefundDecision','InboxSavedReply','NotificationDelivery','NotificationDigestDelivery','AIBudgetReservation','StorageCleanupTask','BrandHashtagSet','AIRagSourceVersion','CalendarShare') and has_table_privilege('postmill_runtime', c.oid, 'SELECT,INSERT,UPDATE,DELETE')")
n15=$(echo "$new15" | tr ',' '\n' | grep -c .); echo "  new tables with full DML for runtime: $n15/15"; [ "$n15" = 15 ] && check ok "all 15 new tables writable by the runtime role" || check no "new tables with DML: $n15/15"
asR <<'SQL' 2>&1 | sed 's/^/  /'
begin;
insert into postmill."Organization"(id,name,"updatedAt") values ('rehearsal-org','r',now());
insert into postmill."StorageCleanupTask"(id,"organizationId","dedupeKey",path,"providerType","updatedAt") values ('t1','rehearsal-org','k1','p','LOCAL',now());
update postmill."StorageCleanupTask" set attempts = 2 where id='t1';
select 'runtime DML on new table StorageCleanupTask: rows=' || count(*) || ' attempts=' || max(attempts) from postmill."StorageCleanupTask";
delete from postmill."StorageCleanupTask" where id='t1';
select 'new enum value usable after commit: ' || 'IMPORT'::postmill."CreationMethod";
rollback;
SQL
for ddl in 'create table postmill.rt_probe(a int)' 'alter table postmill."Post" add column rt_probe int' 'drop table postmill."Post"' 'create index rt_probe on postmill."Post"(id)' "alter type postmill.\"CreationMethod\" add value 'RT'" 'truncate postmill."Post"' 'drop index postmill."Post_integrationId_releaseId_key"' 'create table public.rt_probe(a int)'; do
  out=$(asR -c "$ddl" 2>&1); echo "$out" | grep -q -E 'permission denied|must be owner' && check ok "runtime DDL refused: $ddl" || { check no "runtime DDL NOT refused: $ddl -> $out"; }
done
say "ALTER TYPE ... ADD VALUE inside a transaction: the new label is unusable until COMMIT (why 0003 never uses 'IMPORT' itself)"
asM -At 2>&1 <<'SQL' | sed 's/^/  /'
begin;
alter type postmill."CreationMethod" add value 'ZZ_PROBE';
select 'ZZ_PROBE'::postmill."CreationMethod";
rollback;
SQL
echo "  (rolled back; label present afterwards: $(pg "$DB" "select count(*) from pg_enum e join pg_type t on t.oid=e.enumtypid where t.typname='CreationMethod' and e.enumlabel='ZZ_PROBE'"))"
RB="$here/../../../docs/postmill/evidence/v2-db-delta/0003_rollback_while_empty.sql"
if [ -f "$RB" ]; then
  say "rollback (admin-only, while empty) and re-apply"
  s=$(date +%s.%N); asM -f "$RB" 2>&1 | sed 's/^/  /'; rc=${PIPESTATUS[0]}; e=$(date +%s.%N); printf '  rollback exit=%s elapsed=%.3fs\n' "$rc" "$(echo "$e - $s" | bc)"
  asM -At -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort > "$DB.rb.catalog"
  d=$(diff "$DB.before.catalog" "$DB.rb.catalog" | grep -c '^[<>]'); echo "  catalog lines differing from the pre-0003 state: $d (expected 4: the unremovable IMPORT label in the enum and enumset lines)"
  diff "$DB.before.catalog" "$DB.rb.catalog" | grep '^[<>]' | cut -c1-120 | sed 's/^/    /'
  [ $rc = 0 ] && [ "$d" = 4 ] && check ok "rollback restores the pre-0003 catalog except the IMPORT label" || check no "rollback result"
  asM -f "$M/0003_postmill_v2_delta.sql" && asM -At -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort | cmp -s - "$DB.after.catalog" && check ok "0003 re-applies after the rollback and gives the identical catalog (ADD VALUE IF NOT EXISTS)" || check no "re-apply after rollback"
  rm -f "$DB.rb.catalog"
fi
say "result"; [ $fail = 0 ] && echo "ALL CHECKS PASSED" || echo "SOME CHECKS FAILED"
rm -f "$DB.before.catalog" "$DB.after.catalog"; exit $fail
