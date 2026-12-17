#!/usr/bin/env bash
source /tmp/pub02/rig/env.sh
export DATABASE_URL="$(grep '^export DATABASE_URL=' /tmp/pm-e2e/run/env.sh | sed 's/^export DATABASE_URL=//; s/"//g')"
export SSRF_ALLOWED_PRIVATE_CIDRS=127.0.0.0/8
export NODE_EXTRA_CA_CERTS=/tmp/pub02/rig/bsky-cert.pem
export SMARTVIDEO_APPROVAL_PUBLIC_KEYS="$(cat /tmp/pub02/rig/approval-public-keys.json)"
export NODE_OPTIONS="--require /tmp/pub02/rig/dnsmap.cjs --experimental-require-module"
cd /tmp/pm-e2e/postmill/apps/backend
exec node -r ./register-paths.cjs dist/apps/backend/src/main.js
