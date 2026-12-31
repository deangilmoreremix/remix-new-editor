#!/usr/bin/env bash
# usage: start.sh fake|backend|stop
cd /tmp/claude-0/s/590833020237/scratchpad/t3/rig
source ./env.sh
case "$1" in
 fake) setsid nohup /home/user/OpenHiggsBolt/node_modules/.bin/tsx fake-mastodon.mts > fake.log 2>&1 & echo $! > fake.pid; sleep 2; cat fake.log;;
 backend) cd $RIG_TREE/apps/backend; setsid nohup node -r ./register-paths.cjs -r /tmp/claude-0/s/590833020237/scratchpad/t3/rig/preload.cjs dist/apps/backend/src/main.js > /tmp/claude-0/s/590833020237/scratchpad/t3/rig/server.log 2>&1 & echo $! > /tmp/claude-0/s/590833020237/scratchpad/t3/rig/backend.pid
   for i in $(seq 1 90); do curl -s -o /dev/null http://127.0.0.1:$PORT/health && break; sleep 1; done; curl -s -o /dev/null -w "health %{http_code}\n" http://127.0.0.1:$PORT/health;;
 stop) for f in backend fake; do [ -f $f.pid ] && { kill -9 $(cat $f.pid) 2>/dev/null; rm -f $f.pid; }; done;;
esac
