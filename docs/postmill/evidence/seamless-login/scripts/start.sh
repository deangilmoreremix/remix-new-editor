#!/bin/bash
# Starts the local seamless-login rig. Usage: start.sh [DISABLE_REGISTRATION value, default true]
export SL_DISABLE_REGISTRATION=${1:-true}
R=/tmp/claude-0/s/590833020237/scratchpad/sl; L=$R/logs; mkdir -p $L $R/pids
source $R/rig/env.sh
export PATH=/opt/node24/bin:/opt/node22/bin:$PATH
export SSO_CLIENT_ID=$POSTMILL_OAUTH_CLIENT_ID SSO_CLIENT_SECRET=$POSTMILL_OAUTH_CLIENT_SECRET
cd $R/work
start() { name=$1; shift; "$@" > $L/$name.log 2>&1 & echo $! > $R/pids/$name.pid; }
export NODE_EXTRA_CA_CERTS=/tmp/pm-e2e/run/cert.pem
start clerksim node --import $R/rig/dnsmap.mjs $R/rig/clerksim.mjs
start broker env BROKER_SRC=/home/user/remix-new-editor/services/postmill/broker/src/server.mjs node $R/rig/broker.mjs
(cd apps/backend && start backend node --experimental-require-module ./dist/apps/backend/src/main.js)
(cd apps/frontend && start frontend pnpm exec next start -p 4600)
start edge node $R/rig/edge.mjs
start host-remix env NODE_EXTRA_CA_CERTS=$R/rig/ca-both.pem node --import $R/rig/dnsmap.mjs $R/rig/hostsim.mjs remix 5602
start host-ohb env NODE_EXTRA_CA_CERTS=$R/rig/ca-both.pem node --import $R/rig/dnsmap.mjs $R/rig/hostsim.mjs ohb 5603
start host-other env NODE_EXTRA_CA_CERTS=$R/rig/ca-both.pem node --import $R/rig/dnsmap.mjs $R/rig/hostsim.mjs other 5604
sleep 1; echo started
