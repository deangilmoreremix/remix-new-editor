#!/bin/sh
# Starts the ChatCut supervisor on a Beam Pod.
#
# Beam mounts the durable disk owned by root. The editor used to fail at boot with "SQLITE_ERROR: unable to open database file" because the
# `node` user (uid 1000) could not write to it. So: start as root, hand /data/users to `node`, then drop to `node` for everything that
# follows (the supervisor and every person's editor never run as root).
set -eu

USERS_DIR="${CHATCUT_USERS_DIR:-/data/users}"
mkdir -p "$USERS_DIR"
chown node:node "$USERS_DIR"
chmod 700 "$USERS_DIR"

# tini reaps the editors that the supervisor stops; setpriv drops root without a shell or sudo.
exec setpriv --reuid=node --regid=node --init-groups tini -- node /app/beam/supervisor.mjs
