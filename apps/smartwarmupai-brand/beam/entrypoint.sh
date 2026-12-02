#!/usr/bin/env bash
# Boots Postgres, Redis, NATS, the API (backend), the consumer (control plane: processes mailbox and job events) and the worker
# (execution plane: connects to mailboxes and sends) inside one Beam Pod. Data lives on the durable disk (DATA, default /data).
# Mail settings (MAIL_TRANSPORT, SMTP_*, EMAIL_*) supplied by the caller override env.sh. Required secrets (set them as Beam secrets, see README.md): KMS_LOCAL_MASTER_KEY CREDENTIALS_ENCRYPTION_KEY AUTH_SECRET
# PORTAL_EDGE_TOKEN INTERNAL_API_TOKEN. Optional: STUDIO_ORIGINS (comma separated origins allowed to call the API), APP_URL, and CLERK_ISSUER / CLERK_SECRET_KEY / CLERK_AUTHORIZED_PARTIES (one login with the host app's Clerk session; off without CLERK_ISSUER).
set -euo pipefail
DATA="${DATA:-/data}"; PGBIN=/usr/lib/postgresql/16/bin; RUN=/tmp/run
for v in KMS_LOCAL_MASTER_KEY CREDENTIALS_ENCRYPTION_KEY AUTH_SECRET PORTAL_EDGE_TOKEN INTERNAL_API_TOKEN; do
  [ -n "${!v:-}" ] || { echo "missing required secret $v" >&2; exit 1; }
done
# Keep what the caller supplied: env.sh holds upstream's published dev defaults, which must never win.
keep=(KMS_LOCAL_MASTER_KEY CREDENTIALS_ENCRYPTION_KEY AUTH_SECRET PORTAL_EDGE_TOKEN INTERNAL_API_TOKEN STUDIO_ORIGINS APP_URL SSO_AUTO_PROVISION CLERK_ISSUER CLERK_SECRET_KEY CLERK_AUTHORIZED_PARTIES BOX_GOOGLE_CLIENT_ID BOX_GOOGLE_CLIENT_SECRET BOX_OUTLOOK_CLIENT_ID BOX_OUTLOOK_CLIENT_SECRET MAIL_TRANSPORT EMAIL_NAME EMAIL_ADDRESS EMAIL_BRAND_NAME SMTP_HOST SMTP_PORT SMTP_SECURITY SMTP_USERNAME SMTP_PASSWORD SMTP_AUTH SMTP_EHLO_NAME)
declare -A saved; for v in "${keep[@]}"; do saved[$v]="${!v:-}"; done
mkdir -p "$RUN/nats" "$DATA/pg" "$DATA/blobs" "$DATA/redis" "$DATA/state"
chown -R postgres:postgres "$DATA/pg"
as_pg() { runuser -u postgres -- "$@"; }
# Shutdown order matters: the services may be mid-write, so signal them first, wait up to 30s for them to exit, and only then
# stop Postgres and Redis. Only PIDs that exist are signalled (`kill 0` would signal this whole process group).
stop() {
  local p limit=$((SECONDS+30))
  for p in "${worker:-}" "${consumer:-}" "${backend:-}"; do [ -z "$p" ] || kill "$p" 2>/dev/null || true; done
  for p in "${worker:-}" "${consumer:-}" "${backend:-}"; do
    while [ -n "$p" ] && kill -0 "$p" 2>/dev/null && [ "$SECONDS" -lt "$limit" ]; do sleep 0.5; done
  done
  as_pg "$PGBIN/pg_ctl" -D "$DATA/pg" -m fast stop 2>/dev/null || true
  redis-cli -p 16379 shutdown save 2>/dev/null || true
}
trap 'stop; exit 0' TERM INT

[ -f "$DATA/pg/PG_VERSION" ] || as_pg "$PGBIN/initdb" -D "$DATA/pg" -A trust >/dev/null
rm -f "$DATA/pg/postmaster.pid"
as_pg "$PGBIN/pg_ctl" -D "$DATA/pg" -o "-p 15432 -c max_locks_per_transaction=256 -c listen_addresses=127.0.0.1 -k /tmp" -l "$DATA/pg/log" -w start >/dev/null
psql -h 127.0.0.1 -p 15432 -U postgres -tAc "select 1 from pg_roles where rolname='warmbly'" | grep -q 1 \
  || psql -h 127.0.0.1 -p 15432 -U postgres -qc "CREATE ROLE warmbly LOGIN SUPERUSER PASSWORD 'warmbly'" -c "CREATE DATABASE warmbly_dev OWNER warmbly"
redis-server --port 16379 --bind 127.0.0.1 --daemonize yes --dir "$DATA/redis" >/dev/null
nats-server -js -sd "$RUN/nats" -a 127.0.0.1 -p 4222 >"$RUN/nats.log" 2>&1 &
sleep 2

set -a; . /app/env.sh; set +a
for v in "${keep[@]}"; do [ -z "${saved[$v]}" ] || export "$v=${saved[$v]}"; done
export BLOB_FS_ROOT="$DATA/blobs" GEODB_PATH=/tmp/none.mmdb
export CORS_ALLOW_ORIGINS="${STUDIO_ORIGINS:-},${CORS_ALLOW_ORIGINS}"
cd /app/src
/app/bin/migrate
/app/bin/backend &
backend=$!
# The consumer and worker need the API up first: the worker fetches mailbox keys from it.
api_ready=; deadline=$((SECONDS+90))
while [ "$SECONDS" -lt "$deadline" ]; do
  left=$((deadline-SECONDS)); cap=$(( left < 10 ? left : 10 )); [ "$cap" -ge 1 ] || cap=1
  curl -fs --connect-timeout 2 --max-time "$cap" localhost:8080/health >/dev/null 2>&1 && { api_ready=1; break; }
  sleep 1
done
[ -n "$api_ready" ] || { echo "the API did not become healthy within 90s; stopping the pod so it restarts" >&2; stop; exit 1; }
/app/bin/consumer &
consumer=$!
# Same settings as upstream's compose for the worker: it reads keys over HTTP from the API, not from Postgres.
(
  export ENCRYPTED_KEYS_PROVIDER=http ENCRYPTED_KEYS_BACKEND_URL=http://127.0.0.1:8080 ENCRYPTED_KEYS_WORKER_TOKEN="$INTERNAL_API_TOKEN" \
         MAIL_TLS_INSECURE=false WORKER_STATE_DIR="$DATA/state" GOOGLE_APPLICATION_CREDENTIALS_JSON=
  exec /app/bin/worker
) &
worker=$!
# Stop the whole pod if any of the three exits. Otherwise a crashed consumer or worker would leave /health answering
# through the API while mailbox sync and sending have silently stopped; exiting lets Beam start a fresh pod.
while kill -0 "$backend" 2>/dev/null && kill -0 "$consumer" 2>/dev/null && kill -0 "$worker" 2>/dev/null; do sleep 1; done
echo "a SmartWarmupAI process exited; stopping the pod so it restarts" >&2
stop; exit 1
