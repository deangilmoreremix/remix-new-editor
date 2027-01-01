#!/bin/bash
RIG=/tmp/claude-0/s/590833020237/scratchpad/fe-run/rig; source $RIG/env.sh
export RUN BROKER_SRC=/home/user/remix-new-editor/services/postmill/broker/src/server.mjs
L=$RIG/logs; mkdir -p $L $UPLOAD_DIRECTORY; : > $L/pids
DNS="--import $RIG/dnsmap.mjs"
redis-server --port 7391 --daemonize no --save "" --appendonly no --bind 127.0.0.1 > $L/redis.log 2>&1 &
echo redis=$! >> $L/pids; sleep 1
(cd $RIG && setsid nohup node $DNS broker.mjs > $L/broker.log 2>&1 & echo broker=$! >> $L/pids)
(cd $RIG/../patched/apps/backend && NODE_OPTIONS="$DNS" setsid nohup node --experimental-require-module ./dist/apps/backend/src/main.js > $L/backend.log 2>&1 & echo backend=$! >> $L/pids)
(cd $RIG/../patched/apps/frontend && NODE_OPTIONS="$DNS" setsid nohup ../../node_modules/.bin/next start -p 8690 > $L/frontend.log 2>&1 & echo frontend=$! >> $L/pids)
(cd $RIG && setsid nohup node $DNS edge.mjs > $L/edge.log 2>&1 & echo edge=$! >> $L/pids)
(cd $RIG && setsid nohup node $DNS host.mjs smartvid 8602 > $L/host-smartvid.log 2>&1 & echo host1=$! >> $L/pids)
(cd $RIG && setsid nohup node $DNS host.mjs go 8603 > $L/host-go.log 2>&1 & echo host2=$! >> $L/pids)
for i in $(seq 1 90); do curl -s -o /dev/null http://127.0.0.1:8600/health && break; sleep 1; done
for i in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:8690/ && break; sleep 1; done
cat $L/pids
