#!/usr/bin/env bash
# Runs the SmartVideo identity broker beside upstream's all-in-one entrypoint (nginx + NestJS + Next.js).
# If either side exits the container exits, so the platform restarts a fully healthy stack. No migrations run here.
set -u
UPSTREAM="${SMARTVIDEO_UPSTREAM_ENTRYPOINT:-/app/docker/entrypoint.sh}"
BROKER="${SMARTVIDEO_BROKER_ENTRY:-/app/smartvideo/broker/src/server.mjs}"

# The broker refuses to start without its secrets; fail loudly now rather than serving a Postmill nobody can sign into.
for v in SSO_HOST_APPS SSO_SIGNING_SECRET SSO_CLIENT_ID SSO_CLIENT_SECRET FRONTEND_URL; do
  [ -n "${!v:-}" ] || { echo "entrypoint: $v is not set" >&2; exit 64; }
done
# Refuse the local-testing escapes in a real deployment.
if [ "${SSO_INSECURE_COOKIE:-}" = "1" ] || [ -n "${SSRF_ALLOWED_PRIVATE_CIDRS:-}" ] || [ "${INNGEST_DEV:-}" = "1" ]; then
  echo "entrypoint: SSO_INSECURE_COOKIE / SSRF_ALLOWED_PRIVATE_CIDRS / INNGEST_DEV are for local testing only; unset them" >&2
  exit 65
fi

node "$BROKER" &
broker=$!
bash "$UPSTREAM" &
upstream=$!

shutdown() {
  kill -TERM "$broker" "$upstream" 2>/dev/null
  wait "$broker" "$upstream" 2>/dev/null
  exit 0
}
trap shutdown TERM INT

wait -n "$broker" "$upstream"
status=$?
kill -TERM "$broker" "$upstream" 2>/dev/null
wait "$broker" "$upstream" 2>/dev/null
exit "$status"
