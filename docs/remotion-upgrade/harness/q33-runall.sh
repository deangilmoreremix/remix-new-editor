#!/bin/bash
# slice final33: variants x 6 ratios, before (norich, no text snap) vs after, layer scale 0.8, frames 12..30 step 3 and settled 60. usage: q33-runall.sh <outfile>  (PORT, CHROMIUM_PATH exported)
OUT=$1
cd "$(dirname "$0")"
FR=12,15,18,21,24,27,30,60
for v in border shadow urlbg filter all; do
  for a in 16:9 9:16 1:1 4:5 4:3 21:9; do
    node q33-cmp.mjs q33-masonry-$v $a 0.8 $FR norich snap=off >> $OUT 2>&1
    node q33-cmp.mjs q33-masonry-$v $a 0.8 $FR >> $OUT 2>&1
  done
done
echo DONE >> $OUT
