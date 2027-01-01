#!/bin/bash
# slice masonry2: the final measurements (six ratios, worst frame), run from the harness dir with PORT / CHROMIUM_PATH set
cd "$(dirname "$0")"; E=../evidence/masonry2; FR=15,18,21,24,30,60
BIG=${BIG:-/tmp/claude-0/s/642985684886/scratchpad/big.jpg}
run() { out=$1; shift; node q33-cmp.mjs "$@" 2>&1 | grep -E "WORST|ERR|rror" | cut -c1-330 >> $out; }
six() { out=$1; id=$2; shift 2; rm -f $out; for a in 16:9 9:16 1:1 4:5 4:3 21:9; do run $out $id $a 0 $FR "$@"; done; }
six $E/f-urlbg.txt q33-masonry-urlbg
six $E/f-urlbg-photo.txt q33-masonry-urlbg photo
six $E/f-urlbg-bigphoto.txt q33-masonry-urlbg photo=$BIG
six $E/f-urlbg-nopic.txt q33-masonry-urlbg nopic
six $E/f-dots.txt q33-masonry-dots
six $E/f-tile.txt q33-masonry-tile
rm -f $E/f-tile-ov08.txt; for a in 16:9 9:16 1:1 4:5 4:3 21:9; do run $E/f-tile-ov08.txt q33-masonry-tile $a 0.8 12,21,30,60; done
rm -f $E/f-scale.txt; for xs in 2 0.5; do for a in 16:9 9:16 1:1 4:5 4:3 21:9; do run $E/f-scale.txt q33-masonry-urlbg $a 0 21,60 xscale=$xs; done; done
for xs in 2 0.5; do for a in 16:9 1:1; do run $E/f-scale.txt q33-masonry-dots $a 0 21,60 xscale=$xs; done; done
echo DONE >> $E/f-scale.txt
