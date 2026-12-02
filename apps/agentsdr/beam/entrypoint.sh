#!/usr/bin/env bash
# Boots PostgreSQL 16 and AgentSDR inside one Beam Pod. Data lives on the durable disk (DATA, default /data).
# Required secrets (Beam secrets, see docs/AGENTSDR_DEPLOYMENT.md): BETTER_AUTH_SECRET INTEGRATION_CREDENTIALS_KEY UNSUBSCRIBE_SECRET APP_URL
# Optional: RESEND_API_KEY AUTH_EMAIL_FROM (needed for sign-up emails in production), AUTH_SIGNUP (invite-only|open), CRON_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
# Run exactly ONE instance: the scheduled jobs run inside the app process.
set -euo pipefail
DATA="${DATA:-/data}"; PGBIN=/usr/lib/postgresql/16/bin; PGPORT=15432
for v in BETTER_AUTH_SECRET INTEGRATION_CREDENTIALS_KEY UNSUBSCRIBE_SECRET APP_URL; do
  [ -n "${!v:-}" ] || { echo "agentsdr: missing required secret $v" >&2; exit 1; }
done
case "${BETTER_AUTH_SECRET}${INTEGRATION_CREDENTIALS_KEY}${UNSUBSCRIBE_SECRET}" in *changeme*|*CHANGEME*) echo "agentsdr: a secret still holds a placeholder" >&2; exit 1;; esac

mkdir -p "$DATA/pg"; chown -R postgres:postgres "$DATA/pg"; chmod 700 "$DATA/pg"
as_pg() { runuser -u postgres -- "$@"; }
stop() { as_pg "$PGBIN/pg_ctl" -D "$DATA/pg" -m fast stop 2>/dev/null || true; kill "${app:-0}" 2>/dev/null || true; }
trap 'stop; exit 0' TERM INT

[ -f "$DATA/pg/PG_VERSION" ] || as_pg "$PGBIN/initdb" -D "$DATA/pg" -A scram-sha-256 --pwfile=<(printf '%s' "${POSTGRES_PASSWORD:-$BETTER_AUTH_SECRET}") >/dev/null
rm -f "$DATA/pg/postmaster.pid"
as_pg "$PGBIN/pg_ctl" -D "$DATA/pg" -o "-p $PGPORT -c listen_addresses=127.0.0.1 -k /tmp" -l "$DATA/pg/log" -w start >/dev/null
export PGPASSWORD="${POSTGRES_PASSWORD:-$BETTER_AUTH_SECRET}"
psql -h 127.0.0.1 -p $PGPORT -U postgres -tAc "select 1 from pg_database where datname='agentsdr'" | grep -q 1 \
  || psql -h 127.0.0.1 -p $PGPORT -U postgres -qc "CREATE DATABASE agentsdr"

export DATABASE_URL="postgres://postgres:${PGPASSWORD}@127.0.0.1:${PGPORT}/agentsdr" DATABASE_SSL=disable
APP_URL="${APP_URL%/}"
export BETTER_AUTH_URL="${BETTER_AUTH_URL:-$APP_URL}" NEXT_PUBLIC_APP_URL="${NEXT_PUBLIC_APP_URL:-$APP_URL}" OPENROUTER_SITE_URL="${OPENROUTER_SITE_URL:-$APP_URL}"
cd /app
bun scripts/db/setup.ts --if-empty
bun server.js &
app=$!
wait "$app"; stop
