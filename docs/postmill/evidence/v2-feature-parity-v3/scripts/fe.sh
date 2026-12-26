#!/bin/bash
# usage: fe.sh start|stop <upstream|patched> [ENV=VAL ...]
R=/tmp/claude-0/s/590833020237/scratchpad/p3; export PATH=/opt/node24/bin:$PATH
act=$1; T=$2; shift 2
case $T in upstream) port=4100;; patched) port=4400;; esac
if [ "$act" = stop ]; then [ -f $R/run/fe-$T.pid ] && { P=$(cat $R/run/fe-$T.pid); kill -- -$P 2>/dev/null; sleep 1; kill $P 2>/dev/null; rm -f $R/run/fe-$T.pid; echo stopped $P; }; exit 0; fi
cd $R/$T/apps/frontend; set -a; . ../../.env; set +a
for kv in "$@"; do export "$kv"; done
setsid nohup ../../node_modules/.bin/next start -p $port > $R/out/fe-$T.log 2>&1 &
echo $! > $R/run/fe-$T.pid
for i in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:$port/auth/login && break; sleep 1; done
curl -s -o /dev/null -w "frontend $port %{http_code}\n" http://127.0.0.1:$port/auth/login
