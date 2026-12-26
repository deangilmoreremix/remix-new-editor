#!/usr/bin/env bash
# Boots PostgreSQL 16 and AgentSDR inside one Beam Pod. Data lives on the durable disk (DATA, default /data).
# Required secrets (Beam secrets, see docs/AGENTSDR_DEPLOYMENT.md): BETTER_AUTH_SECRET INTEGRATION_CREDENTIALS_KEY UNSUBSCRIBE_SECRET APP_URL
# SMARTAGENTSDR_SSO_SECRET (>= 32 chars, same value as the SmartVideo servers) SMARTAGENTSDR_OPERATOR_EMAILS (comma separated)
# Run exactly ONE instance: the scheduled jobs run inside the app process.
set -euo pipefail
DATA="${DATA:-/data}"; PGBIN=/usr/lib/postgresql/16/bin; PGPORT=15432; export DATA
for v in BETTER_AUTH_SECRET INTEGRATION_CREDENTIALS_KEY UNSUBSCRIBE_SECRET APP_URL SMARTAGENTSDR_SSO_SECRET SMARTAGENTSDR_OPERATOR_EMAILS; do
  [ -n "${!v:-}" ] || { echo "agentsdr: missing required secret $v" >&2; exit 1; }
done
[ "${#SMARTAGENTSDR_SSO_SECRET}" -ge 32 ] || { echo "agentsdr: SMARTAGENTSDR_SSO_SECRET must be at least 32 characters" >&2; exit 1; }
case "${BETTER_AUTH_SECRET}${INTEGRATION_CREDENTIALS_KEY}${UNSUBSCRIBE_SECRET}" in *changeme*|*CHANGEME*) echo "agentsdr: a secret still holds a placeholder" >&2; exit 1;; esac

mkdir -p "$DATA/pg"; chown -R postgres:postgres "$DATA/pg"; chmod 700 "$DATA/pg"
as_pg() { runuser -u postgres -- "$@"; }
# Backups: a dump on the durable disk, newest 36 kept. The pod scales to zero after idle time, and Beam stops it WITHOUT a clean shutdown (no signal
# reaches this script: measured on a real deployment), so there is no "back up when stopping". Instead: a dump at start, then every 2 hours while
# awake, each only if the newest is older than 2 hours. Postgres recovers by itself from the unclean stop (under a second), so the data is safe; the
# dumps are for disasters. The durable disk is Beam's only copy: copy them off it (R2/S3) if the data matters.
backup() {
  mkdir -p "$DATA/backups"
  f="$DATA/backups/agentsdr-$(date -u +%Y%m%d-%H%M%S).sql.gz"
  pg_dump "$DATABASE_URL" | gzip > "$f" || rm -f "$f"
  ls -1t "$DATA"/backups/agentsdr-*.sql.gz 2>/dev/null | tail -n +37 | xargs -r rm -f || true
}
recent_backup() { [ -n "$(find "$DATA/backups" -name 'agentsdr-*.sql.gz' -mmin -120 2>/dev/null | head -n 1)" ]; }
stop() { ( recent_backup || timeout 60 bash -c "set -o pipefail; $(declare -f backup); backup" ) 2>/dev/null || true; as_pg "$PGBIN/pg_ctl" -D "$DATA/pg" -m fast stop 2>/dev/null || true; [ -z "${app:-}" ] || kill "$app" 2>/dev/null || true; }
trap 'stop; exit 0' TERM INT

if [ ! -f "$DATA/pg/PG_VERSION" ]; then
  # initdb runs as postgres and cannot open a pipe made by root (process substitution fails with "Permission denied"), so the password
  # goes through a short-lived file that only postgres can read.
  pwfile=$(mktemp); chown postgres:postgres "$pwfile"; chmod 600 "$pwfile"
  printf '%s' "${POSTGRES_PASSWORD:-$BETTER_AUTH_SECRET}" > "$pwfile"
  as_pg "$PGBIN/initdb" -D "$DATA/pg" -A scram-sha-256 --pwfile="$pwfile" >/dev/null
  rm -f "$pwfile"
fi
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
# db:setup only fills an EMPTY database, and its snapshot can lag the code, so upstream's migrations run here (beam/migrations.txt). Each runs
# ONCE per database (some rewrite stage settings that customers can change afterwards). Dump first; a failed dump or migration stops the pod.
psql -v ON_ERROR_STOP=1 -qc "CREATE TABLE IF NOT EXISTS smartvideo_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())" "$DATABASE_URL"
applied=$(psql -v ON_ERROR_STOP=1 -tAc "SELECT name FROM smartvideo_migrations" "$DATABASE_URL")
pending=$(grep -v '^#' /app/beam-migrations.txt | grep . | grep -vxF "${applied:-none}" || true)
if [ -n "$pending" ]; then
  mkdir -p "$DATA/backups"
  dump="$DATA/backups/pre-migrate-$(date -u +%Y%m%d-%H%M%S).sql.gz"
  pg_dump "$DATABASE_URL" | gzip > "$dump.tmp"; mv "$dump.tmp" "$dump"
  for f in $pending; do
    bun "/app/migrations/$(basename "$f" .ts).js" || { echo "agentsdr: migration $f failed" >&2; exit 1; }
    echo "INSERT INTO smartvideo_migrations (name) VALUES (:'name')" | psql -v ON_ERROR_STOP=1 -v name="$f" -q "$DATABASE_URL"
  done
fi
# upstream's schema snapshot lags its code: apply the idempotent fixes in beam/post-setup.sql (stops the pod if one fails)
psql -v ON_ERROR_STOP=1 -q "$DATABASE_URL" -f /app/beam-post-setup.sql

# Restore: gunzip -c /data/backups/<file>.sql.gz | psql "$DATABASE_URL"
( recent_backup || backup; while true; do sleep 7200; recent_backup || backup; done ) &

bun server.js &
app=$!
wait "$app"; stop
