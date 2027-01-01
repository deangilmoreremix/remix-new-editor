#!/bin/bash
# usage: run-tests.sh <upstream|patched> [specific roots...]  -> per-root vitest JSON reports in $R/out2/vitest-<tree>-<root>.json
R=${PARITY_ROOT:-/tmp/claude-0/s/590833020237/scratchpad/parity}; T=$1; shift
export PATH=/opt/node24/bin:$PATH
su postgres -c "psql -q -c 'DROP DATABASE IF EXISTS postmill_test' -c 'CREATE DATABASE postmill_test TEMPLATE postmill_base OWNER postmill'" || exit 1
cd $R/$T; set -a; . ./.env; set +a
export DATABASE_URL=$(echo "$DATABASE_URL" | sed 's#/postmill"\?$#/postmill_test#')
ROOTS=${@:-libraries/helpers libraries/providers libraries/nestjs-libraries apps/backend apps/commands apps/sdk}
for root in $ROOTS; do
  name=$(echo $root | tr '/' '_')
  npx vitest run --root $root --reporter=json --outputFile=$R/out2/vitest-$T-$name.json > $R/out2/vitest-$T-$name.log 2>&1
  echo "$root exit=$?" >> $R/out2/vitest-$T.status
done
