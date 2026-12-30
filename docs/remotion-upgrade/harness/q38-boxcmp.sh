#!/bin/bash
# slice final38: local card box snapping (box=card, new) vs stage (earlier rule): worst frame per id x ratio. usage: q38-boxcmp.sh <outfile>
OUT=$1
cd "$(dirname "$0")"
for spec in "rve-masonry-gallery 0" "q33-masonry-plain 0.8" "q33-masonry-border 0.8" "q33-masonry-all 0.8" "q33-masonry-shadow 0.8" "q33-masonry-filter 0.8"; do
  set -- $spec
  for a in 16:9 9:16 1:1 4:5 4:3 21:9; do
    for b in stage card; do
      node q33-cmp.mjs $1 $a $2 12,21,30,60 box=$b >> $OUT 2>&1
    done
  done
done
echo DONE >> $OUT
