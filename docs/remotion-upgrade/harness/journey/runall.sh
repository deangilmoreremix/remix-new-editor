#!/bin/bash
cd "$(dirname "$0")"
export CASE=short
for pair in "9:16 916-short 1:1 11-short" "4:5 45-short 4:3 43-short"; do
  set -- $pair
  ./run1.sh $1 headline - $2 &
  ./run1.sh $3 headline - $4 &
  wait
done
./run1.sh 21:9 headline - 219-short
./run1.sh 16:9 headline - 169-short-export
echo ALLDONE >> ../../evidence/stage2/runs.txt
