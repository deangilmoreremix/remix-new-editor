#!/bin/bash
# usage: zz-six.sh <id> <outfile> <frames> [flags...]
ID=$1; OUT=$2; FR=$3; shift 3
cd "$(dirname "$0")"
for a in 16:9 9:16 1:1 4:5 4:3 21:9; do
  node q33-cmp.mjs $ID $a 0 $FR "$@" 2>&1 | grep -E "WORST|ERR|rror" | cut -c1-400 >> $OUT
done
echo DONE >> $OUT
