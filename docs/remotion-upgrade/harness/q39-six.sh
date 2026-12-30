#!/bin/bash
# slice final39: masonry url() background, six ratios, layer scale 0.8, before (old) vs after (blink), checker and real photo. usage: q39-six.sh <outfile>
OUT=$1; cd "$(dirname "$0")"
for ph in "" photo; do for a in 16:9 9:16 1:1 4:5 4:3 21:9; do for m in old blink; do
  node q33-cmp.mjs q33-masonry-urlbg $a 0.8 12,15,18,21,24,27,30,60 bgtile=$m $ph 2>&1 | grep -v proxy | grep "WORST" | sed "s/^/${ph:-checker} /" >> $OUT
done; done; done
echo DONE >> $OUT
