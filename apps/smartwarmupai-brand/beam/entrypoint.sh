#!/usr/bin/env bash
# Boots Postgres, Redis, NATS, the API (backend), the consumer (control plane: processes mailbox and job events) and the worker
# (execution plane: connects to mailboxes and sends) inside one Beam Pod. Data lives on the durable disk (DATA, default /data).
# Every secret comes from Beam (README.md lists them); the pod refuses to start when one is missing, malformed or a published
# development value. env.sh holds the production settings, none of them secret.
set -euo pipefail
DATA="${DATA:-/data}"; PGBIN=/usr/lib/postgresql/16/bin; RUN=/tmp/run
. /app/boot-lib.sh
swai_check_secrets || { echo "refusing to start: fix the secrets above (README.md, Secrets)" >&2; exit 1; }
# A Beam setting must not loosen the published-default refusal in the backend.
unset ALLOW_INSECURE_DEFAULTS KMS_LOCAL_MASTER_KEY_FILE
# Keep what the caller supplied over env.sh. The gate's max ages are kept too; the backend only lets them shorten access.
keep=(KMS_LOCAL_MASTER_KEY CREDENTIALS_ENCRYPTION_KEY AUTH_SECRET PORTAL_EDGE_TOKEN INTERNAL_API_TOKEN POSTGRES_APP_PASSWORD
  STUDIO_ORIGINS APP_URL CLERK_ISSUER CLERK_SECRET_KEY CLERK_AUTHORIZED_PARTIES
  BOX_GOOGLE_CLIENT_ID BOX_GOOGLE_CLIENT_SECRET BOX_OUTLOOK_CLIENT_ID BOX_OUTLOOK_CLIENT_SECRET
  MAIL_TRANSPORT EMAIL_NAME EMAIL_ADDRESS EMAIL_BRAND_NAME SMTP_HOST SMTP_PORT SMTP_SECURITY SMTP_USERNAME SMTP_PASSWORD SMTP_AUTH SMTP_EHLO_NAME
  SMARTVIDEO_ACCESS_MAX_AGE SMARTVIDEO_BACKGROUND_MAX_AGE)
declare -A saved; for v in "${keep[@]}"; do saved[$v]="${!v:-}"; done
mkdir -p "$RUN" "$DATA/pg" "$DATA/blobs" "$DATA/redis" "$DATA/state" "$DATA/nats"
chown -R postgres:postgres "$DATA/pg"
as_pg() { runuser -u postgres -- "$@"; }
# Shutdown order matters: the services may be mid-write, so signal them first, wait up to 30s for them to exit, and only then
# stop NATS, Postgres and Redis. Only PIDs that exist are signalled (`kill 0` would signal this whole process group).
stop() {
  local p limit=$((SECONDS+30))
  for p in "${worker:-}" "${consumer:-}" "${backend:-}"; do [ -z "$p" ] || kill "$p" 2>/dev/null || true; done
  for p in "${worker:-}" "${consumer:-}" "${backend:-}"; do
    while [ -n "$p" ] && kill -0 "$p" 2>/dev/null && [ "$SECONDS" -lt "$limit" ]; do sleep 0.5; done
  done
  [ -z "${nats:-}" ] || kill "$nats" 2>/dev/null || true
  as_pg "$PGBIN/pg_ctl" -D "$DATA/pg" -m fast stop 2>/dev/null || true
  redis-cli -p 16379 shutdown save 2>/dev/null || true
}
trap 'stop; exit 0' TERM INT

swai_pg_start
redis-server --port 16379 --bind 127.0.0.1 --daemonize yes --dir "$DATA/redis" >/dev/null
# JetStream keeps its streams on the durable disk, so queued mailbox and job events survive a restart.
nats-server -js -sd "$DATA/nats" -a 127.0.0.1 -p 4222 >"$RUN/nats.log" 2>&1 &
nats=$!
sleep 2

set -a; . /app/env.sh; set +a
for v in "${keep[@]}"; do [ -z "${saved[$v]}" ] || export "$v=${saved[$v]}"; done
# Not overridable: a deployed pod always runs as production with the SmartVideo paid-access gate on.
export APP_ENV=prod SMARTVIDEO_ENTITLEMENT=required
export PRIMARY_DB="$(swai_primary_db)"
export BLOB_FS_ROOT="$DATA/blobs" GEODB_PATH=/tmp/none.mmdb
[ -z "${STUDIO_ORIGINS:-}" ] || export CORS_ALLOW_ORIGINS="$STUDIO_ORIGINS,$CORS_ALLOW_ORIGINS"
# Platform mail goes to the log until an SMTP host is configured; then SMTP unless the caller chose a transport.
if [ -z "${SMTP_HOST:-}" ]; then export MAIL_TRANSPORT=log
elif [ -z "${saved[MAIL_TRANSPORT]}" ]; then export MAIL_TRANSPORT=smtp
fi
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
