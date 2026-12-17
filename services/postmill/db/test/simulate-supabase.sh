#!/usr/bin/env bash
# Offline rehearsal on a LOCAL throwaway Postgres (never the Supabase project): builds a database shaped like the shared one
# (existing `public` tables with data, pgvector in `extensions`), applies the Postmill baseline as the restricted migration
# role, and proves nothing outside `postmill` changed. Needs a local postgres with pgvector and sudo to the postgres user.
set -euo pipefail
DB=${1:-svsim}
here=$(cd "$(dirname "$0")/.." && pwd)
psqlA() { su postgres -c "psql -v ON_ERROR_STOP=1 -X -At -d $1 -c \"$2\""; }
su postgres -c "psql -X -At -c \"drop database if exists $DB\"" >/dev/null
su postgres -c "psql -X -At -c \"create database $DB\"" >/dev/null
for r in postmill_migrator postmill_runtime; do su postgres -c "psql -X -At -c \"drop owned by $r\" -d postgres" >/dev/null 2>&1 || true; su postgres -c "psql -X -At -c \"drop role if exists $r\"" >/dev/null 2>&1 || true; done
su postgres -c "psql -X -At -v ON_ERROR_STOP=1 -d $DB" <<SQL >/dev/null
create schema extensions; create extension vector with schema extensions;
create table public.customer_canary (id int primary key, email text); insert into public.customer_canary values (1,'a@example.com'),(2,'b@example.com');
create schema smartcrm; create table smartcrm.contacts (id int primary key); insert into smartcrm.contacts values (7);
SQL
# The real admin file, exactly as it would be run by an approved admin.
su postgres -c "psql -X -q -v ON_ERROR_STOP=1 -v migrator_password=mig -v runtime_password=rt -d $DB -f $here/admin/00_prepare_postmill.sql" >/dev/null
before=$(psqlA $DB "select md5(string_agg(table_schema||'.'||table_name, ',' order by 1)) from information_schema.tables where table_schema not in ('postmill','information_schema','pg_catalog')")
rows_before=$(psqlA $DB "select (select count(*) from public.customer_canary)||'/'||(select count(*) from smartcrm.contacts)")
if [ "${SKIP_BASELINE:-0}" = 1 ]; then echo "prepared (baseline not applied)"; exit 0; fi
for m in "$here"/migrations/*.sql; do PGPASSWORD=mig psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postmill_migrator -d $DB -f "$m" >/dev/null; done
after=$(psqlA $DB "select md5(string_agg(table_schema||'.'||table_name, ',' order by 1)) from information_schema.tables where table_schema not in ('postmill','information_schema','pg_catalog')")
rows_after=$(psqlA $DB "select (select count(*) from public.customer_canary)||'/'||(select count(*) from smartcrm.contacts)")
tables=$(psqlA $DB "select count(*) from information_schema.tables where table_schema='postmill' and table_type='BASE TABLE'")
types=$(psqlA $DB "select count(*) from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='postmill' and t.typtype='e'")
stray=$(psqlA $DB "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','smartcrm','extensions') and c.relname in ('User','Organization','Post')")
echo "postmill tables=$tables enums=$types stray_in_other_schemas=$stray"
echo "other-schema table list unchanged: $([ "$before" = "$after" ] && echo yes || echo NO)"
echo "existing rows unchanged: $rows_before -> $rows_after"
[ "$before" = "$after" ] && [ "$rows_before" = "$rows_after" ] && [ "$stray" = 0 ] && [ "$tables" -ge 99 ]
