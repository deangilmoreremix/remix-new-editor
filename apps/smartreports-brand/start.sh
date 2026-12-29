#!/bin/sh
# Runs the gateway on the public port and (when Chromium is installed) the browser worker. The retired upstream server runs on a private port only with SMARTREPORTS_UPSTREAM=1.
# If the gateway (or the upstream server, when it runs) stops, the container stops; the browser worker is restarted if it stops.
#
# Started as root, it fixes the owner of the mounted /data disk and then runs everything else without root:
#   - the gateway (and the upstream server, when on) as the "node" user, with /data private to that user;
#   - the browser worker as the separate "browser" user with an empty environment, so a page that broke out of Chromium would find no secret,
#     no saved API key and no audit data to take (Chromium runs with --no-sandbox, which a container needs).
set -e
DATA="${PHANTOM_REACH_HOME:-/data}"
if [ "$(id -u)" = "0" ] && command -v setpriv >/dev/null 2>&1 && id node >/dev/null 2>&1; then
  mkdir -p "$DATA" && chown node:node "$DATA" && chmod 700 "$DATA"
  WORKER=""
  if [ "${BROWSER_WORKER:-1}" != "0" ] && id browser >/dev/null 2>&1 && [ -x "${CHROMIUM_PATH:-/usr/bin/chromium}" ]; then
    export BROWSER_WORKER_URL="http://127.0.0.1:${BROWSER_WORKER_PORT:-3002}"
    mkdir -p /tmp/browser-home && chown browser:browser /tmp/browser-home && chmod 700 /tmp/browser-home
    start_worker() {
      setpriv --reuid=browser --regid=browser --clear-groups env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/tmp/browser-home LANG=C.UTF-8 \
        CHROMIUM_PATH="${CHROMIUM_PATH:-/usr/bin/chromium}" BROWSER_WORKER_PORT="${BROWSER_WORKER_PORT:-3002}" \
        node /app/free-audit/src/browser/worker.mjs &
      WORKER=$!
    }
    start_worker
  fi
  setpriv --reuid=node --regid=node --init-groups "$0" "$@" &
  MAIN=$!
  trap 'kill $MAIN $WORKER 2>/dev/null' TERM INT
  while kill -0 "$MAIN" 2>/dev/null; do
    if [ -n "$WORKER" ] && ! kill -0 "$WORKER" 2>/dev/null; then sleep 2; start_worker; fi
    sleep 2
  done
  [ -n "$WORKER" ] && kill "$WORKER" 2>/dev/null
  exit 1
fi
# The upstream dashboard is retired: its Next.js server only starts when SMARTREPORTS_UPSTREAM=1 (rollback; needs an image built with WITH_UPSTREAM=1).
SERVICE=""
if [ "${SMARTREPORTS_UPSTREAM:-0}" = "1" ]; then
  (cd /app/service && exec node_modules/.bin/next start -H 127.0.0.1 -p 3001) &
  SERVICE=$!
fi
(cd /app/gateway && exec node gateway.mjs) &
GATEWAY=$!
trap 'kill $SERVICE $GATEWAY 2>/dev/null' TERM INT
# Wait for whichever exits first, then take the other down.
while kill -0 $GATEWAY 2>/dev/null && { [ -z "$SERVICE" ] || kill -0 $SERVICE 2>/dev/null; }; do sleep 2; done
kill $SERVICE $GATEWAY 2>/dev/null || true
exit 1
