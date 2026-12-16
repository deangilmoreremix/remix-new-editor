#!/usr/bin/env bash
# Apply the reviewed pgvector side-table migration (0002), once, after the baseline, as the restricted migration role.
#   Dry run (default): runs every guard and the preconditions' description. Touches nothing.
#   Apply:             requires POSTMILL_APPROVED_MIGRATION=<sha256 prefix of 0002_postmill_pgvector.sql>.
# Env: MIGRATION_DATABASE_URL (postmill_migrator, ?schema=postmill), POSTMILL_ALLOWED_DB_HOST, [POSTMILL_ALLOWED_DB_NAME]
# It never creates, moves or upgrades the pgvector extension; it only checks that `extensions.vector` exists.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
file="$here/migrations/0002_postmill_pgvector.sql"
sha=$(sha256sum "$file" | cut -c1-16)

node "$here/cli.mjs" sql "$here"/migrations/*.sql
DATABASE_URL="${MIGRATION_DATABASE_URL:?set MIGRATION_DATABASE_URL}" POSTMILL_ALLOW_OWNER_ROLE=0 node "$here/cli.mjs" url
echo "0002 sha256: $sha"
if [ "${POSTMILL_APPROVED_MIGRATION:-}" != "$sha" ]; then
  echo "DRY RUN: nothing applied. To apply after approval: POSTMILL_APPROVED_MIGRATION=$sha $0"
  exit 0
fi
psql_url=$(printf '%s' "$MIGRATION_DATABASE_URL" | sed -E 's/[?&]schema=[^&]*//; s/\?$//')
q() { psql "$psql_url" -X -At -c "$1"; }
[ "$(q "select to_regclass('postmill.\"AIContentIndex\"') is not null")" = t ] || { echo "Refusing: baseline 0001 is not applied (postmill.AIContentIndex missing)."; exit 3; }
[ "$(q "select count(*) from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='extensions' and t.typname='vector'")" = 1 ] || { echo "Refusing: extensions.vector does not exist (this script never installs pgvector)."; exit 3; }
[ "$(q "select to_regclass('postmill.\"AIContentEmbedding\"') is null")" = t ] || { echo "Refusing: postmill.AIContentEmbedding already exists. 0002 is first-run only."; exit 3; }
psql "$psql_url" -X -q -v ON_ERROR_STOP=1 -1 -f "$file"
echo "applied 0002."
