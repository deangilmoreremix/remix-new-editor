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

# Single-container hosts (Beam) have no sidecar, so Redis can run inside this container: loopback only, password from REDIS_URL,
# no persistence (cache, throttling and one-time OAuth state; losing it on a restart just signs people in again).
redis=""
if [ "${SMARTVIDEO_EMBEDDED_REDIS:-}" = "1" ]; then
  REDIS_BIN="${SMARTVIDEO_REDIS_BIN:-redis-server}"
  # Take the password and port from REDIS_URL and refuse anything that is not a loopback address.
  read -r redis_host redis_port redis_pass < <(node -e '
    const u = new URL(process.env.REDIS_URL || "redis://invalid");
    process.stdout.write([u.hostname, u.port || "6379", decodeURIComponent(u.password)].join(" ") + "\n");
  ') || { echo "entrypoint: REDIS_URL is missing or not a URL" >&2; exit 66; }
  case "$redis_host" in 127.0.0.1|localhost) ;; *) echo "entrypoint: SMARTVIDEO_EMBEDDED_REDIS=1 needs REDIS_URL on 127.0.0.1 (got $redis_host)" >&2; exit 66 ;; esac
  [ -n "$redis_pass" ] || { echo "entrypoint: REDIS_URL must carry a password" >&2; exit 66; }
  printf 'requirepass %s\n' "$redis_pass" > /tmp/redis.conf; chmod 600 /tmp/redis.conf
  "$REDIS_BIN" /tmp/redis.conf --bind 127.0.0.1 --port "$redis_port" --save "" --appendonly no --maxmemory 256mb --maxmemory-policy noeviction &
  redis=$!
fi

node "$BROKER" &
broker=$!
bash "$UPSTREAM" &
upstream=$!

shutdown() {
  kill -TERM "$broker" "$upstream" $redis 2>/dev/null
  wait "$broker" "$upstream" $redis 2>/dev/null
  exit 0
}
trap shutdown TERM INT

wait -n "$broker" "$upstream" $redis
status=$?
kill -TERM "$broker" "$upstream" $redis 2>/dev/null
wait "$broker" "$upstream" $redis 2>/dev/null
exit "$status"
