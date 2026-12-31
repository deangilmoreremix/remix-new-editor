#!/bin/bash
# slice masonry2: dotted borders 1-5 px at six ratios, with and without the child probe (DOTRECTS = mismatching px inside the dotted boxes, per border width)
cd "$(dirname "$0")"; E=../evidence/masonry2; rm -f $E/f-dots2.txt
for a in 16:9 9:16 1:1 4:5 4:3 21:9; do for f in nochild probe; do
  echo "## $a $f" >> $E/f-dots2.txt
  flag=""; [ $f = nochild ] && flag=nochild
  node q33-cmp.mjs q33-masonry-dots $a 0 15,18,21,24,30,60 dotrects $flag 2>&1 | grep -E "DOTRECTS|WORST|ERR|rror" | sed -E 's/fallbacks=\[\] \| //; s/\| TEXT.*//' >> $E/f-dots2.txt
done; done
echo DONE >> $E/f-dots2.txt
