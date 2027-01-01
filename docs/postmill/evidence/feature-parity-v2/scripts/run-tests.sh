#!/bin/bash
# usage: run-tests.sh <upstream|patched> [roots...]  -> per-root vitest JSON in $R/out/vitest-<tree>-<root>.json (+ .log), status in vitest-<tree>.status
# Local throwaway env only: tree .env (local DB/Redis), REDIS_URL moved to its own Redis db (5), DATABASE_URL to a scratch DB name.
R=${PARITY_ROOT:-/tmp/claude-0/s/590833020237/scratchpad/v2parity}; T=$1; shift
export PATH=/opt/node24/bin:$PATH
cd $R/$T; set -a; . ./.env; set +a
export REDIS_URL=redis://127.0.0.1:6390/5 FRONTEND_URL=http://localhost:4200 NODE_ENV=test
ROOTS=${@:-libraries/helpers libraries/providers libraries/nestjs-libraries apps/backend apps/commands apps/sdk}
for root in $ROOTS; do
  name=$(echo $root | tr '/' '_')
  s=$(date +%s)
  npx vitest run --root $root --reporter=json --outputFile=$R/out/vitest-$T-$name.json --maxWorkers=${VITEST_WORKERS:-2} > $R/out/vitest-$T-$name.log 2>&1
  echo "$root exit=$? seconds=$(( $(date +%s) - s ))" >> $R/out/vitest-$T.status
done
