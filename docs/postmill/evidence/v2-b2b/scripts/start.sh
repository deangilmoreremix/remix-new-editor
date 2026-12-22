#!/usr/bin/env bash
cd /tmp/claude-0/s/590833020237/scratchpad/v2b2b/rt
source ./env.sh
export SMARTVIDEO_APPROVAL_PUBLIC_KEYS="$(cat approval-public-keys.json)"
cd ../tree/apps/backend
exec node -r ./register-paths.cjs dist/apps/backend/src/main.js
