#!/usr/bin/env bash
# Offline rehearsal of migration 0004 (Mastra agent-memory tables) on a LOCAL throwaway Postgres (never the Supabase project).
# Usage: rehearse-0004.sh [db-name] [patched-tree]   Needs: local postgres + pgvector, root/sudo to the postgres user, node.
#   patched-tree (optional): a built patched Postmill tree; when given, upstream's own PostgresStore.init() is also run on a copy of the 0003-state
#   database and its catalog is compared with the catalog 0004 produces (the proof that 0004 equals what init() would have created).
# Builds a database shaped like the shared one (pgvector in `extensions`, postmill schema and the two restricted roles prepared by the real admin
# file), applies 0001..0003 as postmill_migrator, then 0004 exactly as production would, and checks: guard, timings, catalog before/after,
# re-run failure mode, runtime-role privileges (DML yes on all tables, DDL no), rollback and re-apply. Existing roles are reused (passwords unchanged).
set -uo pipefail
DB=${1:-v2m_rehearsal}; TREE=${2:-}
here=$(cd "$(dirname "$0")/.." && pwd)
M=$here/migrations
MIGPW=${POSTMILL_REHEARSAL_MIGRATOR_PW:-mig}; RTPW=${POSTMILL_REHEARSAL_RUNTIME_PW:-rt}
pg() { su postgres -c "psql -X -At -v ON_ERROR_STOP=1 -d $1 -c \"$2\""; }
asM() { PGPASSWORD=$MIGPW psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postmill_migrator -d "$DB" "$@"; }
asR() { PGPASSWORD=$RTPW psql -X -At -h 127.0.0.1 -U postmill_runtime -d "$DB" "$@"; }
say() { printf '\n== %s\n' "$*"; }
fail=0; check() { if [ "$1" = ok ]; then echo "  ok   $2"; else echo "  FAIL $2"; fail=1; fi; }
cnt() { echo "tables=$(pg "$DB" "select count(*) from pg_tables where schemaname='postmill'") mastra_tables=$(pg "$DB" "select count(*) from pg_tables where schemaname='postmill' and tablename like 'mastra\_%'") indexes=$(pg "$DB" "select count(*) from pg_indexes where schemaname='postmill'") constraints=$(pg "$DB" "select count(*) from pg_constraint k where k.connamespace='postmill'::regnamespace") enums=$(pg "$DB" "select count(*) from pg_type t where t.typnamespace='postmill'::regnamespace and t.typtype='e'") functions=$(pg "$DB" "select count(*) from pg_proc where pronamespace='postmill'::regnamespace") triggers=$(pg "$DB" "select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relnamespace='postmill'::regnamespace and not t.tgisinternal") sequences=$(pg "$DB" "select count(*) from pg_class where relnamespace='postmill'::regnamespace and relkind='S'")"; }

echo "# 0004 rehearsal on LOCAL scratch Postgres ($(su postgres -c "psql -At -c 'show server_version'" | cut -d' ' -f1)), database $DB, NOT Supabase"
echo "# date: $(date -u +%FT%TZ)"
for f in 0001_postmill_baseline 0002_postmill_pgvector 0003_postmill_v2_delta 0004_postmill_mastra_tables; do echo "# $f.sql sha256 $(sha256sum "$M/$f.sql" | cut -d' ' -f1)"; done

say "guard (db/cli.mjs) over every migration and the admin file"
node "$here/cli.mjs" sql "$M"/*.sql && check ok "guard passes all migrations" || check no "guard"
node "$here/cli.mjs" admin "$here"/admin/*.sql >/dev/null && check ok "guard passes the admin file" || check no "admin guard"

say "build scratch database shaped like production, with 0001 + 0002 + 0003 applied (the state production is in after 0003)"
su postgres -c "psql -X -At -c 'drop database if exists $DB'" >/dev/null 2>&1
su postgres -c "psql -X -At -c 'create database $DB'" >/dev/null
pg "$DB" "create schema extensions; create extension vector with schema extensions;" >/dev/null
for r in postmill_migrator:$MIGPW postmill_runtime:$RTPW; do
  n=${r%%:*}; pw=${r##*:}
  [ "$(pg postgres "select count(*) from pg_roles where rolname='$n'")" = 1 ] || su postgres -c "psql -X -q -c \"create role $n login password '$pw' nosuperuser nocreatedb nocreaterole nobypassrls\""
done
tmp=$(mktemp); chmod 644 "$tmp"; grep -v -E '^CREATE ROLE' "$here/admin/00_prepare_postmill.sql" > "$tmp"
su postgres -c "psql -X -q -v ON_ERROR_STOP=1 -d $DB -f $tmp" >/dev/null; rm -f "$tmp"
for f in 0001_postmill_baseline 0002_postmill_pgvector 0003_postmill_v2_delta; do asM -f "$M/$f.sql" || check no "apply $f"; done
echo "  before: $(cnt)"
say "pre-flight (read only) before 0004"
asM -At -f "$here/verify/0004_preflight.sql" | grep '^preflight' | cut -c1-120 | sed 's/^/  /'
asM -At -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort > "$DB.before.catalog"
if [ -n "$TREE" ]; then
  su postgres -c "psql -X -At -c 'drop database if exists ${DB}_init'" >/dev/null 2>&1; su postgres -c "psql -X -At -c 'create database ${DB}_init template $DB'" >/dev/null
fi

say "apply 0004 as postmill_migrator, timed"
s=$(date +%s.%N); asM -f "$M/0004_postmill_mastra_tables.sql"; rc=$?; e=$(date +%s.%N)
printf '  exit=%s elapsed=%.3fs\n' "$rc" "$(echo "$e - $s" | bc)"; [ $rc = 0 ] && check ok "0004 applied" || check no "0004 apply"
echo "  after:  $(cnt)"
asM -At -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort > "$DB.after.catalog"
echo "  catalog lines before=$(wc -l < "$DB.before.catalog") after=$(wc -l < "$DB.after.catalog"); lines removed by 0004 (expected: none):"
diff "$DB.before.catalog" "$DB.after.catalog" | grep -c '^<' | sed 's/^/    removed: /'
echo "  post-apply pre-flight:"; asM -At -f "$here/verify/0004_preflight.sql" | grep '^preflight' | cut -c1-110 | sed 's/^/    /'

if [ -n "$TREE" ]; then
  say "authoritative comparison: run @mastra/pg PostgresStore.init() (schemaName 'postmill') as postmill_migrator on a copy of the pre-0004 database"
  ( cd "$here/derive" && URL="postgresql://postmill_migrator:$MIGPW@127.0.0.1:5432/${DB}_init" TREE="$TREE" node init-mastra.cjs ) 2>&1 | tail -2 | sed 's/^/  /'
  PGPASSWORD=$MIGPW psql -X -At -h 127.0.0.1 -U postmill_migrator -d "${DB}_init" -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort > "$DB.init.catalog"
  echo "  catalog lines init()=$(wc -l < "$DB.init.catalog") 0004=$(wc -l < "$DB.after.catalog"); differences (expected: only the observability function and trigger that 0004 leaves out):"
  diff "$DB.init.catalog" "$DB.after.catalog" | grep '^[<>]' | cut -c1-140 | sed 's/^/    /'
  d=$(diff "$DB.init.catalog" "$DB.after.catalog" | grep -c '^[<>]')
  fn=$(diff "$DB.init.catalog" "$DB.after.catalog" | grep -c -E '^< function\|trigger_set_timestamps\|'); tg=$(diff "$DB.init.catalog" "$DB.after.catalog" | grep -c -E '^< trigger\|mastra_ai_spans\|mastra_ai_spans_timestamps\|')
  [ "$d" = 2 ] && [ "$fn" = 1 ] && [ "$tg" = 1 ] && check ok "0004 catalog equals init() catalog except the unused observability function + trigger" || check no "0004 differs from init() ($d lines)"
  su postgres -c "psql -X -At -c 'drop database if exists ${DB}_init'" >/dev/null 2>&1; rm -f "$DB.init.catalog"
fi

say "re-run 0004 (failure mode)"
asM -f "$M/0004_postmill_mastra_tables.sql" 2>&1 | sed 's/^/  /'; [ "${PIPESTATUS[0]}" != 0 ] && check ok "second apply fails" || check no "second apply unexpectedly succeeded"
asM -At -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort | cmp -s - "$DB.after.catalog" && check ok "catalog unchanged by the failed re-run (single transaction rolled back)" || check no "catalog changed by re-run"

say "runtime role: DML on every table, no DDL, no extra privileges"
bad=$(asR -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='postmill' and c.relkind='r' and not (has_table_privilege('postmill_runtime', c.oid, 'SELECT') and has_table_privilege('postmill_runtime', c.oid, 'INSERT') and has_table_privilege('postmill_runtime', c.oid, 'UPDATE') and has_table_privilege('postmill_runtime', c.oid, 'DELETE'))")
tot=$(pg "$DB" "select count(*) from pg_tables where schemaname='postmill'")
[ "$bad" = 0 ] && [ "$tot" = 153 ] && check ok "postmill_runtime has SELECT/INSERT/UPDATE/DELETE on all $tot tables (without full DML: $bad)" || check no "tables without full DML: $bad of $tot"
mb=$(asR -c "select count(*) from pg_class c where c.relnamespace='postmill'::regnamespace and c.relkind='r' and c.relname like 'mastra\_%' and not has_table_privilege('postmill_runtime', c.oid, 'SELECT,INSERT,UPDATE,DELETE')")
[ "$mb" = 0 ] && check ok "all 44 mastra_* tables writable by the runtime role" || check no "mastra tables without DML: $mb"
extra=$(asR -c "select count(*) from pg_class c cross join lateral aclexplode(c.relacl) a where c.relnamespace='postmill'::regnamespace and c.relkind='r' and a.grantee='postmill_runtime'::regrole and a.privilege_type not in ('SELECT','INSERT','UPDATE','DELETE')")
[ "$extra" = 0 ] && check ok "runtime role holds no privilege beyond DML (TRUNCATE/REFERENCES/TRIGGER: $extra)" || check no "extra privileges: $extra"
nm=$(pg "$DB" "select count(*) from pg_class c where c.relnamespace='postmill'::regnamespace and c.relkind in ('r','i','S') and c.relowner::regrole::text <> 'postmill_migrator'")
[ "$nm" = 0 ] && check ok "every postmill table/index/sequence is owned by postmill_migrator" || check no "objects not owned by migrator: $nm"
asR <<'SQL' 2>&1 | sed 's/^/  /'
begin;
insert into postmill.mastra_threads(id,"resourceId",title,metadata,"createdAt","updatedAt") values ('t1','r1','rehearsal',null,now(),now());
insert into postmill.mastra_messages(id,thread_id,content,role,type,"createdAt","resourceId") values ('m1','t1','{}','user','v2',now(),'r1');
update postmill.mastra_threads set title = 'renamed' where id='t1';
select 'runtime DML on mastra_threads/mastra_messages: ' || (select count(*) from postmill.mastra_threads) || ' thread, ' || (select count(*) from postmill.mastra_messages) || ' message';
delete from postmill.mastra_messages where id='m1'; delete from postmill.mastra_threads where id='t1';
select 'rows after delete: ' || (select count(*) from postmill.mastra_threads);
rollback;
SQL
for ddl in 'create table postmill.rt_probe(a int)' 'create table public.rt_probe(a int)' 'create table if not exists postmill.mastra_threads(a int)' 'create index rt_probe on postmill.mastra_threads(id)' 'alter table postmill.mastra_threads add column rt_probe int' 'drop table postmill.mastra_threads' 'truncate postmill.mastra_threads' 'create schema rt_probe'; do
  out=$(asR -c "$ddl" 2>&1); echo "$out" | grep -q -E 'permission denied|must be owner' && check ok "runtime DDL refused: $ddl" || { check no "runtime DDL NOT refused: $ddl -> $out"; }
done

RB="$here/../../../docs/postmill/evidence/v2-patch-0013/db-0004/0004_rollback_while_empty.sql"
if [ -f "$RB" ]; then
  say "rollback (admin-only, while empty) and re-apply"
  s=$(date +%s.%N); asM -f "$RB" 2>&1 | sed 's/^/  /'; rc=${PIPESTATUS[0]}; e=$(date +%s.%N); printf '  rollback exit=%s elapsed=%.3fs\n' "$rc" "$(echo "$e - $s" | bc)"
  asM -At -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort > "$DB.rb.catalog"
  d=$(diff "$DB.before.catalog" "$DB.rb.catalog" | grep -c '^[<>]'); echo "  catalog lines differing from the pre-0004 state: $d (expected 0)"
  [ $rc = 0 ] && [ "$d" = 0 ] && check ok "rollback restores the exact pre-0004 catalog" || check no "rollback result"
  asM -f "$M/0004_postmill_mastra_tables.sql" && asM -At -f "$here/verify/catalog.sql" | grep -v -E '^(BEGIN|ROLLBACK)$' | sort | cmp -s - "$DB.after.catalog" && check ok "0004 re-applies after the rollback and gives the identical catalog" || check no "re-apply after rollback"
  say "rollback refuses when a Mastra table holds data"
  asM -c "insert into postmill.mastra_threads(id,\"resourceId\",title,\"createdAt\",\"updatedAt\") values ('keep','r','t',now(),now())"
  asM -f "$RB" 2>&1 | grep -m1 -E 'division by zero|ERROR' | sed 's/^/  /'; [ "${PIPESTATUS[0]}" != 0 ] && check ok "rollback refused while a row exists (nothing dropped)" || check no "rollback ran over data"
  [ "$(pg "$DB" "select count(*) from pg_tables where schemaname='postmill' and tablename like 'mastra\_%'")" = 44 ] && check ok "all 44 mastra tables still present after the refused rollback" || check no "tables lost"
  asM -c "delete from postmill.mastra_threads where id='keep'"
  rm -f "$DB.rb.catalog"
fi
say "result"; [ $fail = 0 ] && echo "ALL CHECKS PASSED" || echo "SOME CHECKS FAILED"
rm -f "$DB.before.catalog" "$DB.after.catalog"; exit $fail
