#!/bin/bash
# usage: run-live.sh <upstream|patched> <label> [ENV=VAL ...]   (PARITY_ROOT, SCRIPTS env override). Starts the built backend on :3000 against a fresh copy of the local DB, probes, stops ONLY that backend.
set -u
R=${PARITY_ROOT:-/tmp/claude-0/s/590833020237/scratchpad/parity}; S=$(cd "$(dirname "$0")" && pwd); T=$1; L=$2; shift 2
export PATH=/opt/node24/bin:$PATH
su postgres -c "psql -q -c 'DROP DATABASE IF EXISTS postmill_run' -c 'CREATE DATABASE postmill_run TEMPLATE postmill_base OWNER postmill'" || exit 1
redis-cli -p 6390 flushall >/dev/null
# local test API key (sha256 of a fixed throwaway string) for the MCP probe; local DB copy only
KEYHASH=$(printf '%s' 'pm_local_parity_key_0123456789abcdef0123' | sha256sum | cut -d' ' -f1)
su postgres -c "psql -q -d postmill_run -c \"insert into \\\"ApiKey\\\"(id,\\\"organizationId\\\",\\\"userId\\\",name,\\\"hashedKey\\\",prefix,\\\"updatedAt\\\") select gen_random_uuid()::text, uo.\\\"organizationId\\\", uo.\\\"userId\\\", 'parity', '$KEYHASH', 'pm_local', now() from \\\"UserOrganization\\\" uo where uo.\\\"userId\\\"='3135cc02-6cd6-43d0-a1d8-f2e20a8537bc' limit 1\"" || echo "apikey insert failed"
cd $R/$T/apps/backend; set -a; . $R/$T/.env; set +a
export DATABASE_URL=$(echo "$DATABASE_URL" | sed 's#/postmill"\?$#/postmill_run#')
export API_LIMIT=1000000
for kv in "$@"; do export "$kv"; done
setsid nohup node --experimental-require-module dist/apps/backend/src/main.js > $R/out2/backend-$L.log 2>&1 &
BP=$!; echo $BP > $R/out2/backend-$L.pid
for i in $(seq 1 90); do curl -s -o /dev/null http://127.0.0.1:3000/health && break; sleep 1; done
curl -s -o /dev/null -w "health %{http_code}\n" http://127.0.0.1:3000/health
cd $S; node mcp-probe.cjs $L $R/out2 || echo mcp-probe-failed
node probe.cjs $R/$T $R/out2/union-routes.json $L $R/out2
# DB row counts after probing (side effects of the mutating subset)
su postgres -c "psql -d postmill_run -At -F, -c \"select table_name, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', table_schema, table_name), false, true, '')))[1]::text from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1\"" > $R/out2/rowcounts-$L.csv
kill -- -$BP 2>/dev/null; sleep 2; kill $BP 2>/dev/null; echo stopped $BP
