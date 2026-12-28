#!/bin/sh
# Usage: PORT=<vite port> CHROMIUM_PATH=... sh run-typo-aspects.sh <outRoot>   (runs typo.mjs + typo-verify.py for every aspect ratio)
OUT=${1:?outRoot}
for A in 16:9 9:16 1:1 4:5 4:3 21:9; do
  D="$OUT/$(echo $A | tr ':' 'x')"; mkdir -p "$D"
  ASPECT=$A node typo.mjs "$D" > "$D/run.log" 2>&1
  python3 typo-verify.py "$D" > "$D/verify.txt" 2>&1
  echo "$A: $(tail -1 "$D/verify.txt")"
done
