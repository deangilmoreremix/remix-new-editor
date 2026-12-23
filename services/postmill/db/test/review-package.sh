#!/usr/bin/env bash
# Rehearses the admin-approval package on a LOCAL throwaway Postgres (never Supabase): fingerprint -> admin step -> migrations 0001+0002
# -> fingerprint/inventory -> documented rollback -> fingerprint. The post-rollback fingerprint must equal the original.
set -euo pipefail
DB=${1:-svreview}
here=$(cd "$(dirname "$0")/.." && pwd)
P() { su postgres -c "$(printf '%q ' psql -X -At -v ON_ERROR_STOP=1 "$@")"; }
for d in $(P -d postgres -c "select datname from pg_database where datname in ('svsim','svreview')"); do P -d "$d" -c "drop owned by postmill_runtime" -c "drop owned by postmill_migrator" >/dev/null 2>&1 || true; done
P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1; P -d postgres -c "drop role if exists postmill_runtime" >/dev/null 2>&1 || true; P -d postgres -c "drop role if exists postmill_migrator" >/dev/null 2>&1 || true
P -d postgres -c "create database $DB" >/dev/null
P -d $DB >/dev/null <<SQL
create schema extensions; create extension vector with schema extensions;
create schema agentos; create schema smartcrm;
create table public.customer_canary (id int primary key, email text); insert into public.customer_canary values (1,'a@example.com');
create table smartcrm.contacts (id int primary key);
SQL
fp() { P -d $DB -f "$here/verify/fingerprint.sql" | grep -v '^BEGIN$\|^ROLLBACK$'; }
tmp=$(mktemp -d); fp > $tmp/before.txt
echo "== BEFORE (fingerprint)"; cat $tmp/before.txt
echo; echo "== install: admin step, then 0001 and 0002 as postmill_migrator"
P -q -d $DB -v migrator_password=mig -v runtime_password=rt -f "$here/admin/00_prepare_postmill.sql" >/dev/null
for m in "$here"/migrations/*.sql; do PGPASSWORD=mig psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postmill_migrator -d $DB -f "$m" >/dev/null && echo "applied $(basename $m)"; done
fp > $tmp/after.txt
echo; echo "== AFTER vs BEFORE (diff of fingerprints; only schemas, roles, postmill_schema and the two postmill USAGE grants on extensions may differ)"; diff $tmp/before.txt $tmp/after.txt || true
echo; echo "== inventory of what Postmill added"; P -d $DB -f "$here/verify/postmill_objects.sql" | grep -v '^BEGIN$\|^ROLLBACK$'
echo; echo "== rollback (docs/postmill/DATABASE_MIGRATIONS.md, run as admin)"
P -d $DB <<'SQL'
BEGIN;
DROP OWNED BY postmill_runtime;
DROP OWNED BY postmill_migrator;   -- drops schema postmill and everything in it, the default privileges, and the USAGE grants on extensions
COMMIT;
SQL
P -d postgres -c "DROP ROLE postmill_runtime" -c "DROP ROLE postmill_migrator" >/dev/null && echo "roles dropped"
fp > $tmp/rolled.txt
echo; echo "== AFTER ROLLBACK vs BEFORE"; if diff $tmp/before.txt $tmp/rolled.txt; then echo "IDENTICAL: the database is back to its pre-install fingerprint"; else echo "DIFFERENT"; exit 1; fi
rm -rf $tmp
