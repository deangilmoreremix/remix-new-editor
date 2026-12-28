#!/bin/sh
# [smartvideo] Beam entrypoint, run as root under tini. The gate stays root so that it can start each user's editor under
# that user's own Linux ID. It owns the data disk: it lets user IDs pass through the top folders but not list them (0711),
# and gives each user's folder to that user alone. Nothing here may hand the disk to another account.
set -eu

exec node /app/hosted/main.mjs
