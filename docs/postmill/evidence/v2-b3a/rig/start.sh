#!/bin/bash
R=/tmp/claude-0/s/590833020237/scratchpad/v2b3a
source $R/rig/env.sh
export RUN=$R/rig/run BROKER_SRC=/home/user/remix-new-editor/services/postmill/broker/src/server.mjs
L=$R/rig/logs; mkdir -p $L $UPLOAD_DIRECTORY
DNS="--import $R/rig/dnsmap.mjs"
[ "${USE_EVIL_KEY:-}" = 1 ] && export USE_EVIL_KEY
(cd $R/rig && nohup node $DNS broker.mjs > $L/broker.log 2>&1 &)
(cd $R/pm/apps/backend && NODE_OPTIONS="$DNS" nohup node --experimental-require-module ./dist/apps/backend/src/main.js > $L/backend.log 2>&1 &)
(cd $R/pm/apps/frontend && NODE_OPTIONS="$DNS" nohup ../../node_modules/.bin/next start -p 6690 > $L/frontend.log 2>&1 &)
(cd $R/rig && nohup node $DNS edge.mjs > $L/edge.log 2>&1 &)
(cd $R/rig && nohup node $DNS host.mjs smartvid 6602 > $L/host-smartvid.log 2>&1 &)
(cd $R/rig && nohup node $DNS host.mjs go 6603 > $L/host-go.log 2>&1 &)
echo started
