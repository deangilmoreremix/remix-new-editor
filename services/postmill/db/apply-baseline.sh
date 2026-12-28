#!/usr/bin/env bash
# Apply the reviewed Postmill baseline to the shared database, once, as the restricted migration role.
#   Dry run (default): runs every guard and prints what would be applied. Touches nothing.
#   Apply:             requires POSTMILL_APPROVED_MIGRATION=<sha256 prefix of the SQL file> (the owner's go-ahead for THAT file).
# Env: MIGRATION_DATABASE_URL (postmill_migrator, ?schema=postmill), POSTMILL_ALLOWED_DB_HOST, [POSTMILL_ALLOWED_DB_NAME]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
file="$here/migrations/0001_postmill_baseline.sql"
sha=$(sha256sum "$file" | cut -c1-16)

node "$here/cli.mjs" sql "$file"
node "$here/cli.mjs" admin "$here"/admin/*.sql
DATABASE_URL="${MIGRATION_DATABASE_URL:?set MIGRATION_DATABASE_URL}" POSTMILL_ALLOW_OWNER_ROLE=0 node "$here/cli.mjs" url

echo "baseline sha256: $sha ($(grep -c '^CREATE TABLE' "$file") tables, $(grep -c '^CREATE TYPE' "$file") enums)"
if [ "${POSTMILL_APPROVED_MIGRATION:-}" != "$sha" ]; then
  echo "DRY RUN: nothing applied. To apply after approval: POSTMILL_APPROVED_MIGRATION=$sha $0"
  exit 0
fi

# psql cannot take ?schema=, and must not see it as a real parameter.
psql_url=$(printf '%s' "$MIGRATION_DATABASE_URL" | sed -E 's/[?&]schema=[^&]*//; s/\?$//')
existing=$(psql "$psql_url" -X -At -c "select count(*) from information_schema.tables where table_schema='postmill'")
if [ "$existing" != "0" ]; then echo "Refusing: the postmill schema already has $existing tables. Baseline is first-run only."; exit 3; fi
psql "$psql_url" -X -q -v ON_ERROR_STOP=1 -1 -f "$file"
echo "applied. Next: mark upstream's own migration history as applied (no SQL is re-run):"
echo "  for m in 0_init 20260629151301_campaign_metadata 20260629183542_org_default_model; do prisma migrate resolve --applied \$m; done"
