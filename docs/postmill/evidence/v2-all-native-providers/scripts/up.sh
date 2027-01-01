#!/usr/bin/env bash
# usage: up.sh reset|fake|backend|frontend|stop|all
cd <scratch>/pm2/rig
source ./env.sh
R=<scratch>/pm2/rig
stop() { for f in backend fake frontend; do [ -f $R/$f.pid ] && { kill -- -$(cat $R/$f.pid) 2>/dev/null; kill $(cat $R/$f.pid) 2>/dev/null; rm -f $R/$f.pid; }; done; }
case "$1" in
 reset) stop; sleep 1; redis-cli -p 6390 -n 6 flushdb >/dev/null; su postgres -c "psql -q -c 'DROP DATABASE IF EXISTS pm_pm2_run' -c 'CREATE DATABASE pm_pm2_run TEMPLATE pm_patched_base'"; node seed.cjs;;
 fake) setsid nohup node fake-all.cjs > fake.log 2>&1 & echo $! > $R/fake.pid; sleep 1; cat fake.log;;
 backend) cd $RIG_TREE/apps/backend; setsid nohup node -r ./register-paths.cjs -r $R/preload.cjs dist/apps/backend/src/main.js > $R/server.log 2>&1 & echo $! > $R/backend.pid
   for i in $(seq 1 90); do curl -s -o /dev/null http://127.0.0.1:$PORT/health && break; sleep 1; done; curl -s -o /dev/null -w "health %{http_code}\n" http://127.0.0.1:$PORT/health;;
 frontend) cd $RIG_TREE/apps/frontend; setsid nohup ../../node_modules/.bin/next start -p 4210 > $R/frontend.log 2>&1 & echo $! > $R/frontend.pid; sleep 6; curl -s -o /dev/null -w "frontend %{http_code}\n" http://localhost:4210/;;
 stop) stop;;
 all) $0 reset >/dev/null 2>&1; $0 fake; $0 backend;;
esac
