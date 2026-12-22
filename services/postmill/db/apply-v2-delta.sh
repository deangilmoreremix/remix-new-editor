#!/usr/bin/env bash
# Apply the reviewed upstream-v2.0.0 delta migration (0003), once, after 0001 and 0002, as the restricted migration role.
#   Dry run (default): runs every guard and describes what would happen. Touches nothing, connects to nothing.
#   Apply:             requires POSTMILL_APPROVED_MIGRATION=<sha256 prefix of 0003_postmill_v2_delta.sql> (the owner's go-ahead for THAT file).
# Env: MIGRATION_DATABASE_URL (postmill_migrator, ?schema=postmill), POSTMILL_ALLOWED_DB_HOST, [POSTMILL_ALLOWED_DB_NAME]
# Before it applies anything it runs the read-only pre-flight (verify/0003_preflight.sql) and refuses on any offender. The migration is ONE
# transaction (the file's own BEGIN ... COMMIT): any error rolls everything back. It is not idempotent: a second run fails at its first statement.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
file="$here/migrations/0003_postmill_v2_delta.sql"
sha=$(sha256sum "$file" | cut -c1-16)

node "$here/cli.mjs" sql "$here"/migrations/*.sql
node "$here/cli.mjs" admin "$here"/admin/*.sql
DATABASE_URL="${MIGRATION_DATABASE_URL:?set MIGRATION_DATABASE_URL}" POSTMILL_ALLOW_OWNER_ROLE=0 node "$here/cli.mjs" url
echo "0003 sha256: $sha ($(grep -c '^CREATE TABLE' "$file") tables, $(grep -c '^CREATE TYPE' "$file") enum, $(grep -c '^CREATE .*INDEX' "$file") index creations, $(grep -c '^DROP INDEX' "$file") index drops, $(grep -v '^--' "$file" | grep -c 'DROP NOT NULL') DROP NOT NULL, 0 data statements)"
if [ "${POSTMILL_APPROVED_MIGRATION:-}" != "$sha" ]; then
  echo "DRY RUN: nothing applied. To apply after approval: POSTMILL_APPROVED_MIGRATION=$sha $0"
  exit 0
fi

# psql cannot take ?schema=, and must not see it as a real parameter.
psql_url=$(printf '%s' "$MIGRATION_DATABASE_URL" | sed -E 's/[?&]schema=[^&]*//; s/\?$//')
q() { psql "$psql_url" -X -At -c "$1"; }
[ "$(q "select to_regclass('postmill.\"AIContentEmbedding\"') is not null")" = t ] || { echo "Refusing: 0001 + 0002 are not applied (postmill.AIContentEmbedding missing)."; exit 3; }
[ "$(q "select count(*) from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='postmill' and t.typname='CalendarShareScope'")" = 0 ] || { echo "Refusing: 0003 is already applied (postmill.CalendarShareScope exists). It is first-run only; see DATABASE_MIGRATIONS.md for the rollback."; exit 3; }
echo "pre-flight:"
pre=$(psql "$psql_url" -X -At -f "$here/verify/0003_preflight.sql" | grep '^preflight|')
echo "$pre" | sed 's/^/  /'
if echo "$pre" | grep -E -q '^preflight\|[A-Za-z_]+(duplicates|orphans[A-Za-z_]*|multiple_active_per_org|rows_over_one)\|[1-9]'; then echo "Refusing: pre-flight found offending rows. Repair them first (see DATABASE_MIGRATIONS.md, section 0003)."; exit 3; fi
echo "$pre" | grep -q '^preflight|default_privileges_migrator_to_runtime_rows|2|' || { echo "Refusing: default privileges for postmill_runtime are not in place (new tables would not be readable by the runtime role)."; exit 3; }
psql "$psql_url" -X -q -v ON_ERROR_STOP=1 -f "$file"
echo "applied 0003. Next: run verify/postmill_objects.sql and the checks listed in DATABASE_MIGRATIONS.md (115 tables, runtime DML on all)."
