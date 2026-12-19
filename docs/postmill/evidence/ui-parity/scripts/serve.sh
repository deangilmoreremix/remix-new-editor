#!/bin/bash
# usage: serve.sh <upstream|patched>  -> starts Next prod server on :4200 in its own session; pid in fe.pid
export PATH=/opt/node24/bin:$PATH NEXT_TELEMETRY_DISABLED=1
R=${PARITY_ROOT:-/tmp/claude-0/s/590833020237/scratchpad/parity}
cd $R/$1/apps/frontend
setsid nohup pnpm run start > $R/fe-$1.log 2>&1 &
echo $! > $R/fe.pid
