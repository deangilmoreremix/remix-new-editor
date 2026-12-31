#!/usr/bin/env bash
# RIG ONLY: fresh DB + users, fake Telegram, built backend, built frontend, two simulated host pages.
cd /tmp/claude-0/s/590833020237/scratchpad/t3/rig
pkill -f next-server; for f in frontend host-smartvid host-go; do [ -f $f.pid ] && kill -9 $(cat $f.pid) 2>/dev/null; rm -f $f.pid; done
./reset.sh >/dev/null 2>&1
source env.sh
export PATH=/opt/node24/bin:$PATH
(cd $RIG_TREE/apps/frontend && set -a && . ../../.env && set +a && setsid nohup ../../node_modules/.bin/next start -p 4400 > /tmp/claude-0/s/590833020237/scratchpad/t3/rig/frontend.log 2>&1 & echo $! > /tmp/claude-0/s/590833020237/scratchpad/t3/rig/frontend.pid)
CID=$(python3 -c "import json;print(json.load(open('accounts.json'))['a']['providerId'].split(':')[1])")
for spec in "smartvid 4610" "go 4611"; do set -- $spec; (setsid nohup node hostsim.bundle.mjs $1 $2 $CID > host-$1.out 2>&1 & echo $! > host-$1.pid); done
rm -f host-*.log.jsonl
sleep 6
for u in http://localhost:4400/ http://localhost:3400/health http://localhost:4610/; do curl -s -o /dev/null -w "%{http_code} $u\n" $u; done
