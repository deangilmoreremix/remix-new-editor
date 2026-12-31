#!/bin/bash
RIG=/tmp/claude-0/s/590833020237/scratchpad/pf10b/rig; P=$RIG/..
source $RIG/env.sh
export RUN BROKER_SRC=/home/user/remix-new-editor/services/postmill/broker/src/server.mjs
L=$RIG/logs; mkdir -p $L $UPLOAD_DIRECTORY; : > $L/pids
DNS="--import $RIG/dnsmap.mjs"
redis-server --port 7390 --daemonize no --save "" --appendonly no --bind 127.0.0.1 > $L/redis.log 2>&1 &
echo redis=$! >> $L/pids
sleep 1
(cd $RIG && node $DNS broker.mjs > $L/broker.log 2>&1 & echo broker=$! >> $L/pids)
(cd $P/patched/apps/backend && NODE_OPTIONS="$DNS" node --experimental-require-module ./dist/apps/backend/src/main.js > $L/backend.log 2>&1 & echo backend=$! >> $L/pids)
(cd $RIG && node $DNS edge.mjs > $L/edge.log 2>&1 & echo edge=$! >> $L/pids)
for i in $(seq 1 120); do curl -s -o /dev/null http://127.0.0.1:7600/health && break; sleep 1; done
curl -s -o /dev/null -w "backend health %{http_code}\n" http://127.0.0.1:7600/health
cat $L/pids
