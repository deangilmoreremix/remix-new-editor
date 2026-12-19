#!/bin/bash
R=${PARITY_ROOT:-/tmp/claude-0/s/590833020237/scratchpad/parity}
P=$(cat $R/fe.pid 2>/dev/null)
[ -n "$P" ] && kill -- -$P 2>/dev/null
sleep 1; pgrep -f "next start|next-server" | xargs -r ps -o pid,cmd -p | cut -c1-120
