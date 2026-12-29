#!/bin/bash
# slice final33: (a) default rve-masonry-gallery at its own full size (no scaled stage), whole run every 6th frame, before (norich snap=off) vs after;
# (b) the real adapter as an on-screen layer at 0.8, frames 12..30 step 3 + settled, before vs after.
OUT=$1
cd "$(dirname "$0")"
for a in 16:9 9:16 1:1 4:5 4:3 21:9; do
  node q33-cmp.mjs rve-masonry-gallery $a 0 0-110:6 norich snap=off >> $OUT-default.txt 2>&1
  node q33-cmp.mjs rve-masonry-gallery $a 0 0-110:6 >> $OUT-default.txt 2>&1
done
for a in 16:9 9:16 1:1 4:5 4:3 21:9; do
  node q33-cmp.mjs rve-masonry-gallery $a 0.8 12,15,18,21,24,27,30,60 norich snap=off >> $OUT-real0.8.txt 2>&1
  node q33-cmp.mjs rve-masonry-gallery $a 0.8 12,15,18,21,24,27,30,60 >> $OUT-real0.8.txt 2>&1
done
echo DONE >> $OUT-real0.8.txt
