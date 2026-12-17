#!/bin/bash
R=/tmp/claude-0/s/590833020237/scratchpad/sl
for f in $R/pids/*.pid; do [ -f $f ] || continue; p=$(cat $f); pkill -TERM -P $p 2>/dev/null; kill $p 2>/dev/null; rm -f $f; done
echo stopped
