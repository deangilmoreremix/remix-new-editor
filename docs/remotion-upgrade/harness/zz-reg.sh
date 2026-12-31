#!/bin/bash
OUT=$1; cd "$(dirname "$0")"
for a in 16:9 1:1 4:3; do node q33-cmp.mjs rve-masonry-gallery $a 0 12-60:6 2>&1 | grep -E "WORST|ERR" | cut -c1-260 >> $OUT; done
for v in plain border shadow filter all dash clip tile cardbs cardclip; do for a in 1:1 16:9; do node q33-cmp.mjs q33-masonry-$v $a 0 21,30,60 2>&1 | grep -E "WORST|ERR" | cut -c1-260 >> $OUT; done; done
echo DONE >> $OUT
