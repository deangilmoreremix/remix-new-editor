#!/usr/bin/env bash
# Start the shared Postmill service WITHOUT upstream's auto-migrating entrypoints (pm2-run runs `migrate deploy`, dev-entrypoint
# runs `db push --accept-data-loss`). Migrations are a separate, approved, one-time step (db/apply-baseline.sh).
# Env: DATABASE_URL (postmill_runtime, ?schema=postmill), POSTMILL_ALLOWED_DB_HOST, REDIS_URL, FRONTEND_URL, ... (see services/postmill/deploy/env.example)
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
node "$here/db/cli.mjs" url
cd "${POSTMILL_SRC:?set POSTMILL_SRC to the patched copy of vendor/postmill (see apply-patches.sh)}"
# Upstream's own production start scripts for the two processes (no migrate step): NestJS backend on :3000, Next.js on :4200.
exec pnpm run --parallel start:prod:backend start:prod:frontend
