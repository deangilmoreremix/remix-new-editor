#!/bin/bash
# slice final39: 9:16 text-shadow designs, export vs preview with the text-shadow fix on (and off where on > 0.3). usage: q39-ts916.sh <out> "<ids>"
OUT=$1; cd "$(dirname "$0")"
for id in $2; do
  r=$(node q33-cmp.mjs $id 9:16 0 18,37,75,112 2>&1 | grep WORST | sed 's/ | TEXT.*//; s/fallbacks=\[[^]]*\] //')
  echo "ON  $r" >> $OUT
  w=$(echo "$r" | grep -o "WORST f[0-9]* [0-9.]*" | awk '{print $3}')
  if awk "BEGIN{exit !($w>0.3)}"; then
    r=$(node q33-cmp.mjs $id 9:16 0 18,37,75,112 tsfix=off 2>&1 | grep WORST | sed 's/ | TEXT.*//; s/fallbacks=\[[^]]*\] //')
    echo "OFF $r" >> $OUT
  fi
done
echo DONE >> $OUT
