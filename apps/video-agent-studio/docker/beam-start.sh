#!/bin/sh
# [smartvideo] Beam start (instead of docker/entrypoint.sh): the access gate takes the public port where socat would,
# and the editor listens on loopback only.
set -eu
node /app/gateway/gateway.mjs &
# The editor and the agents it runs never see the signing secret.
unset SMARTCHAT_SSO_SECRET
exec node node_modules/vite/bin/vite.js --config config/vite.config.ts \
  --host 127.0.0.1 --port "${OPENCHATCUT_INTERNAL_PORT:-5198}" --strictPort
