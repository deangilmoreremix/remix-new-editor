#!/bin/bash
# usage: q28-runall.sh <outfile>   (PORT, CHROMIUM_PATH exported) - full range for the 3 designs: every 3rd frame at 16:9 9:16 1:1, every 6th at 4:5 4:3 21:9
OUT=$1
for d in social-reel scene-gradient-text-sweep rve-masonry-gallery; do
  for a in 16:9 9:16 1:1; do node "$(dirname "$0")/q28-fullrange.mjs" $d $a 3 $OUT > /dev/null 2>&1; done
  for a in 4:5 4:3 21:9; do node "$(dirname "$0")/q28-fullrange.mjs" $d $a 6 $OUT > /dev/null 2>&1; done
done
echo DONE >> $OUT
