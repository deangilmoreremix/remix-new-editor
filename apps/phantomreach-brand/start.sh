#!/bin/sh
# Runs the Phantom Reach server on a private port and the gateway on the public one. If either stops, the container stops.
# A mounted disk (Beam's durable disk, a Docker volume) can arrive owned by root: fix /data, then run as the unprivileged "node" user.
set -e
if [ "$(id -u)" = "0" ] && command -v setpriv >/dev/null 2>&1 && id node >/dev/null 2>&1; then
  mkdir -p "${PHANTOM_REACH_HOME:-/data}" && chown node:node "${PHANTOM_REACH_HOME:-/data}"
  exec setpriv --reuid=node --regid=node --init-groups "$0" "$@"
fi
(cd /app/service && exec node_modules/.bin/next start -H 127.0.0.1 -p 3001) &
SERVICE=$!
(cd /app/gateway && exec node gateway.mjs) &
GATEWAY=$!
trap 'kill $SERVICE $GATEWAY 2>/dev/null' TERM INT
# Wait for whichever exits first, then take the other down.
while kill -0 $SERVICE 2>/dev/null && kill -0 $GATEWAY 2>/dev/null; do sleep 2; done
kill $SERVICE $GATEWAY 2>/dev/null || true
exit 1
