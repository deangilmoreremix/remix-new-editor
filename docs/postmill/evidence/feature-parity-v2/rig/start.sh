#!/bin/bash
# usage: start.sh [all|core]   core = broker + backend + frontend (the deployed service); all adds edge TLS and the two fake host apps
RIG=/tmp/claude-0/s/590833020237/scratchpad/v2parity/rig; source $RIG/env.sh
export RUN BROKER_SRC=/home/user/remix-new-editor/services/postmill/broker/src/server.mjs
L=$RIG/logs; mkdir -p $L $UPLOAD_DIRECTORY; : > $L/pids
DNS="--import $RIG/dnsmap.mjs"
(cd $RIG && setsid nohup node $DNS broker.mjs > $L/broker.log 2>&1 & echo broker=$! >> $L/pids)
(cd $RIG/../patched/apps/backend && NODE_OPTIONS="$DNS" setsid nohup node --experimental-require-module ./dist/apps/backend/src/main.js > $L/backend.log 2>&1 & echo backend=$! >> $L/pids)
(cd $RIG/../patched/apps/frontend && ln -sfn .next-sso .next && NODE_OPTIONS="$DNS" setsid nohup ../../node_modules/.bin/next start -p 6690 > $L/frontend.log 2>&1 & echo frontend=$! >> $L/pids)
if [ "${1:-all}" = all ]; then
(cd $RIG && setsid nohup node $DNS edge.mjs > $L/edge.log 2>&1 & echo edge=$! >> $L/pids)
(cd $RIG && setsid nohup node $DNS host.mjs smartvid 6602 > $L/host-smartvid.log 2>&1 & echo host1=$! >> $L/pids)
(cd $RIG && setsid nohup node $DNS host.mjs go 6603 > $L/host-go.log 2>&1 & echo host2=$! >> $L/pids)
fi
for i in $(seq 1 90); do curl -s -o /dev/null http://127.0.0.1:6600/health && break; sleep 1; done
for i in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:6690/ && break; sleep 1; done
cat $L/pids
