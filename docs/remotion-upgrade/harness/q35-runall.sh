#!/bin/bash
# slice final35: variants x 6 ratios, before (final33 rule: old35) vs after, layer scale 0.8, frames 15,21,30 and settled 60. usage: q35-runall.sh <outfile> <variants> [noold]
OUT=$1
cd "$(dirname "$0")"
FR=15,21,30,60
for v in $2; do
  for a in 16:9 9:16 1:1 4:5 4:3 21:9; do
    [ "$3" = noold ] || node q35-cmp.mjs q35-masonry-$v $a 0.8 $FR old35 >> $OUT 2>&1
    node q35-cmp.mjs q35-masonry-$v $a 0.8 $FR >> $OUT 2>&1
  done
done
echo DONE >> $OUT
