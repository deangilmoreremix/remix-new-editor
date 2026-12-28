#!/bin/sh
# [smartvideo] Beam entrypoint: runs as root only long enough to hand the data
# directory to the unprivileged `node` user, then starts Vite directly on the
# Beam-exposed public port.
#
# Why: a Beam durable disk is mounted owned by root, so the editor (uid 1000)
# could not create its SQLite database and failed at boot with
# "SQLITE_ERROR: unable to open database file".
# Bind Vite to PUBLIC_PORT (5199) directly: Beam routes to this port, so no
# socat bridge is needed. Beam reverse-proxies over loopback, so the editor sees
# a loopback socket address and its auth model (loopback + trusted editor Host)
# is preserved. Set OPENCHATCUT_EDITOR_URL to the public editor URL and
# OPENCHATCUT_ALLOWED_HOSTS so Vite accepts Beam's hostname.
set -eu

PUBLIC_PORT="${OPENCHATCUT_PORT:-5199}"

DATA_DIR="${OPENCHATCUT_DATA_DIR:-$HOME/.openchatcut}"
mkdir -p "$DATA_DIR"
chown node:node "$DATA_DIR"
find "$DATA_DIR" ! -user node -exec chown node:node {} + 2>/dev/null || true

echo "[OpenChatCut] data: $DATA_DIR · listening on :${PUBLIC_PORT}"
exec node node_modules/vite/bin/vite.js --config config/vite.config.ts \
  --host 0.0.0.0 --port "$PUBLIC_PORT" --strictPort
