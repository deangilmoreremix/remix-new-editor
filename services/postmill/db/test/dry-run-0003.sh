#!/usr/bin/env bash
# Rehearsal of apply-v2-delta.sh on a LOCAL scratch database (default v2d_apply): dry run touches nothing, wrong hash applies nothing,
# the pre-flight blocks a duplicate, the right hash applies once, a second apply is refused, an owner role and schema=public are refused.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
DB=${1:-v2d_apply}
export POSTMILL_ALLOWED_DB_HOST=127.0.0.1 POSTMILL_ALLOWED_DB_NAME=$DB POSTMILL_ALLOW_OWNER_ROLE=0
export MIGRATION_DATABASE_URL="postgresql://postmill_migrator:${POSTMILL_REHEARSAL_MIGRATOR_PW:-mig}@127.0.0.1:5432/$DB?schema=postmill"
pg() { su postgres -c "psql -X -At -v ON_ERROR_STOP=1 -d $1" <<<"$2"; }
su postgres -c "psql -X -At -c 'drop database if exists $DB'" >/dev/null 2>&1; su postgres -c "psql -X -At -c 'create database $DB'" >/dev/null
pg "$DB" "create schema extensions; create extension vector with schema extensions;" >/dev/null
tmp=$(mktemp); chmod 644 "$tmp"; grep -v -E '^CREATE ROLE' "$here/admin/00_prepare_postmill.sql" > "$tmp"; su postgres -c "psql -X -q -v ON_ERROR_STOP=1 -d $DB -f $tmp" >/dev/null; rm -f "$tmp"
for m in 0001_postmill_baseline 0002_postmill_pgvector; do PGPASSWORD=${POSTMILL_REHEARSAL_MIGRATOR_PW:-mig} psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postmill_migrator -d "$DB" -f "$here/migrations/$m.sql"; done
count() { pg "$DB" "select count(*) from pg_tables where schemaname='postmill'"; }
echo "tables before: $(count)"
out=$("$here/apply-v2-delta.sh" 2>&1 || true); echo "$out" | tail -2; echo "$out" | grep -q "DRY RUN" && echo "dry run: ok"; [ "$(count)" = 100 ] && echo "dry run changed nothing: ok"
out2=$(POSTMILL_APPROVED_MIGRATION=deadbeef "$here/apply-v2-delta.sh" 2>&1 || true); echo "$out2" | grep -q "DRY RUN" && echo "wrong hash -> still dry run: ok"; [ "$(count)" = 100 ] || { echo BAD; exit 1; }
sha=$(sha256sum "$here/migrations/0003_postmill_v2_delta.sql" | cut -c1-16)
pg "$DB" "insert into postmill.\"Organization\"(id,name,\"updatedAt\") values ('o1','o',now()); insert into postmill.\"UsedCodes\"(id,code,\"orgId\",\"updatedAt\") values ('a','DUP','o1',now()),('b','DUP','o1',now())" >/dev/null
out3=$(POSTMILL_APPROVED_MIGRATION=$sha "$here/apply-v2-delta.sh" 2>&1 || true); echo "$out3" | grep -q "pre-flight found offending rows" && echo "pre-flight refuses a duplicate UsedCodes.code before anything runs: ok"; [ "$(count)" = 100 ] || { echo BAD; exit 1; }
pg "$DB" "delete from postmill.\"UsedCodes\"; delete from postmill.\"Organization\"" >/dev/null
out4=$(POSTMILL_APPROVED_MIGRATION=$sha "$here/apply-v2-delta.sh" 2>&1 || true); echo "$out4" | tail -1; echo "first approved apply: $(echo "$out4" | grep -c '^applied 0003')"
t=$(count); echo "postmill tables after apply: $t"; [ "$t" = 115 ]
out5=$(POSTMILL_APPROVED_MIGRATION=$sha "$here/apply-v2-delta.sh" 2>&1 || true); echo "$out5" | tail -1; echo "$out5" | grep -q "first-run only" && echo "second apply refused: ok"
MIGRATION_DATABASE_URL="postgresql://postgres:x@127.0.0.1:5432/$DB?schema=postmill" "$here/apply-v2-delta.sh" >/dev/null 2>&1 && { echo "owner role accepted: BAD"; exit 1; } || echo "owner role refused: ok"
MIGRATION_DATABASE_URL="postgresql://postmill_migrator:mig@127.0.0.1:5432/$DB?schema=public" "$here/apply-v2-delta.sh" >/dev/null 2>&1 && { echo "public schema accepted: BAD"; exit 1; } || echo "schema=public refused: ok"
