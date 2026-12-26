#!/bin/bash
S=/tmp/claude-0/s/590833020237/scratchpad
export PATH=/opt/node24/bin:$PATH
for t in patched upstream; do
  d=$S/p3/base24; [ $t = upstream ] && d=$S/v2parity/upstream
  cd $d; set -a; . ./.env; set +a; export NODE_ENV=test FRONTEND_URL=http://localhost:4200
  s=$(date +%s)
  npx vitest run --root apps/frontend --reporter=json --outputFile=$S/p3/out/vitest-$t-apps_frontend.json --maxWorkers=3 > $S/p3/out/vitest-$t-apps_frontend.log 2>&1
  echo "$t frontend exit=$? seconds=$(( $(date +%s) - s ))" >> $S/p3/out/fe.status
done
