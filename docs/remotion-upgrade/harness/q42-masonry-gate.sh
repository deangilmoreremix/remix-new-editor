#!/bin/bash
# slice final42 regression gate: the default masonry scene must stay <= 0.98 % (worst frame) at all six ratios. usage: PORT= CHROMIUM_PATH= bash q42-masonry-gate.sh
cd "$(dirname "$0")"; rc=0
for a in 16:9 9:16 1:1 4:5 4:3 21:9; do
  v=$(node q35-cmp.mjs rve-masonry-gallery $a 0 12,15,18,21,24,27,30,60 2>&1 | grep -o 'WORST f[0-9]* [0-9.]*' | awk '{print $3}')
  echo "$a $v"; awk -v v="$v" 'BEGIN{exit !(v>0.98)}' && { echo "  ABOVE 0.98"; rc=1; }
done; exit $rc
