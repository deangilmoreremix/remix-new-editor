#!/usr/bin/env bash
# RIG ONLY: fresh throwaway users + hosts bound to the new signed-in id + clean double log/Redis
cd /tmp/pub02/rig; source env.sh
export DATABASE_URL="$(grep '^export DATABASE_URL=' /tmp/pm-e2e/run/env.sh | sed 's/^export DATABASE_URL=//; s/"//g')"
/opt/node24/bin/node seed.cjs >/dev/null
kill $(cat host-smartvid.pid) $(cat host-go.pid) 2>/dev/null; sleep 1
CID=$(python3 -c "import json;print(json.load(open('accounts.json'))['sv1']['providerId'].split(':')[1])")
(nohup /opt/node24/bin/node hostsim.bundle.mjs smartvid 4610 $CID > host-smartvid.out 2>&1 & echo $! > host-smartvid.pid)
(nohup /opt/node24/bin/node hostsim.bundle.mjs go 4611 $CID > host-go.out 2>&1 & echo $! > host-go.pid)
rm -f bsky-double.log.jsonl host-smartvid.log.jsonl host-go.log.jsonl; redis-cli -p 5681 flushall >/dev/null; sleep 1; echo fresh $CID
