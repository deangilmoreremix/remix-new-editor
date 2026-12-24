#!/usr/bin/env bash
# RIG ONLY: fresh DB + users, fake server, built backend, built frontend, simulated host pages (real approval dialog and signer).
cd <scratch>/pm2/rig
R=$PWD
./up.sh stop >/dev/null 2>&1; pkill -f "hostsim.bundle.mjs" 2>/dev/null; sleep 1
export RIG_BROWSER=1; source ./env.sh
export SMARTVIDEO_APPROVAL_PUBLIC_KEYS="$(cat approval-public-keys-browser.json)"
redis-cli -p 6390 -n 6 flushdb >/dev/null
su postgres -c "psql -q -c 'DROP DATABASE IF EXISTS pm_pm2_run' -c 'CREATE DATABASE pm_pm2_run TEMPLATE pm_patched_base'"
node seed.cjs
./up.sh fake >/dev/null
./up.sh backend
./up.sh frontend
CID=$(python3 -c "import json;print(json.load(open('accounts.json'))['a']['providerId'].split(':')[1])")
for spec in "smartvid 4610" "go 4611"; do set -- $spec; (setsid nohup node hostsim.bundle.mjs $1 $2 $CID > host-$1.out 2>&1 & echo $! > host-$1.pid); done
sleep 3
for u in http://localhost:4210/ http://localhost:3210/health http://localhost:4610/; do curl -s -o /dev/null -w "%{http_code} $u\n" $u; done
