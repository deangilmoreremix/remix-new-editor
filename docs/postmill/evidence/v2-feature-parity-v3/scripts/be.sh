#!/bin/bash
# usage: be.sh start|stop <upstream|patched> [DBNAME] [ENV=VAL ...]   -- starts ONLY that backend (port from the tree .env), pid in run/<tree>.be.pid
R=/tmp/claude-0/s/590833020237/scratchpad/p3; export PATH=/opt/node24/bin:$PATH
act=$1; T=$2; shift 2
if [ "$act" = stop ]; then [ -f $R/run/$T.be.pid ] && { P=$(cat $R/run/$T.be.pid); kill -- -$P 2>/dev/null; sleep 2; kill $P 2>/dev/null; rm -f $R/run/$T.be.pid; echo stopped $P; }; exit 0; fi
DB=$1; shift
cd $R/$T/apps/backend; set -a; . $R/$T/.env; set +a
if [ -n "$DB" ] && [ "$DB" != - ]; then export DATABASE_URL=$(echo "$DATABASE_URL" | sed -E "s#(:5432/)[a-z0-9_]+#\1$DB#"); fi
export API_LIMIT=1000000
for kv in "$@"; do export "$kv"; done
setsid nohup node --experimental-require-module dist/apps/backend/src/main.js > $R/out/backend-$T.log 2>&1 &
echo $! > $R/run/$T.be.pid
for i in $(seq 1 90); do curl -s -o /dev/null http://127.0.0.1:$PORT/health && break; sleep 1; done
curl -s -o /dev/null -w "health %{http_code} port $PORT\n" http://127.0.0.1:$PORT/health
