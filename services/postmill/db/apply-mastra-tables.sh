#!/usr/bin/env bash
# Apply the reviewed Mastra agent-memory tables migration (0004), once, after 0001..0003, as the restricted migration role.
#   Dry run (default): runs every guard and describes what would happen. Touches nothing, connects to nothing.
#   Apply:             requires POSTMILL_APPROVED_MIGRATION=<sha256 prefix of 0004_postmill_mastra_tables.sql> (the owner's go-ahead for THAT file).
# Env: MIGRATION_DATABASE_URL (postmill_migrator, ?schema=postmill), POSTMILL_ALLOWED_DB_HOST, [POSTMILL_ALLOWED_DB_NAME]
# Before it applies anything it runs the read-only pre-flight (verify/0004_preflight.sql) and refuses unless every expectation holds. The migration is ONE
# transaction (the file's own BEGIN ... COMMIT): any error rolls everything back. It is not idempotent: a second run fails at its first statement.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
file="$here/migrations/0004_postmill_mastra_tables.sql"
sha=$(sha256sum "$file" | cut -c1-16)

node "$here/cli.mjs" sql "$here"/migrations/*.sql
node "$here/cli.mjs" admin "$here"/admin/*.sql
DATABASE_URL="${MIGRATION_DATABASE_URL:?set MIGRATION_DATABASE_URL}" POSTMILL_ALLOW_OWNER_ROLE=0 node "$here/cli.mjs" url
echo "0004 sha256: $sha ($(grep -c '^CREATE TABLE' "$file") tables, $(grep -c '^ALTER TABLE postmill.mastra_scorers ADD COLUMN' "$file") added columns, $(grep -c '^ALTER TABLE ONLY' "$file") constraints, $(grep -c '^CREATE .*INDEX' "$file") index creations, 0 drops, 0 data statements)"
if [ "${POSTMILL_APPROVED_MIGRATION:-}" != "$sha" ]; then
  echo "DRY RUN: nothing applied. To apply after approval: POSTMILL_APPROVED_MIGRATION=$sha $0"
  exit 0
fi

# psql cannot take ?schema=, and must not see it as a real parameter.
psql_url=$(printf '%s' "$MIGRATION_DATABASE_URL" | sed -E 's/[?&]schema=[^&]*//; s/\?$//')
echo "pre-flight:"
pre=$(psql "$psql_url" -X -At -f "$here/verify/0004_preflight.sql" | grep '^preflight|')
echo "$pre" | sed 's/^/  /'
want() { echo "$pre" | grep -q "^preflight|$1|$2|" || { echo "Refusing: pre-flight '$1' is not $2 (see the line above and docs/postmill/DATABASE_MIGRATIONS.md, section 0004)."; exit 3; }; }
want 0004_not_already_applied 0
want old_mastra_tables_present 6
want prior_migrations_present 1
want mastra_scorers_new_columns_present 0
want default_privileges_migrator_to_runtime_rows 2
want runtime_can_create_in_postmill_or_public false
want migrator_can_create_in_postmill true
psql "$psql_url" -X -q -v ON_ERROR_STOP=1 -f "$file"
echo "applied 0004. Next: run verify/postmill_objects.sql and the checks in docs/postmill/DATABASE_MIGRATIONS.md (153 tables, runtime DML on all, no CREATE)."
