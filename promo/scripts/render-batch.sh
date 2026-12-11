#!/bin/bash
# render the changed compositions (V3-localize, V5) both versions; sequential to stay inside memory limits
cd "$(dirname "$0")/.."
A="--timeout=180000 --concurrency=2 --offthreadvideo-cache-size-in-bytes=400000000"
npx remotion render V3-localize out/v3-localize.mp4 $A > out/rb1.log 2>&1
npx remotion render V3-localize out/v3-localize-nobgm.mp4 --props=props-nobgm3-localize.json $A > out/rb2.log 2>&1
npx remotion still V3-localize out/v3-localize-poster.png --frame=185 --timeout=120000 > out/rb2p.log 2>&1
npx remotion render V5Tour out/v5-tour.mp4 $A > out/r5a.log 2>&1
npx remotion render V5Tour out/v5-tour-nomusic.mp4 --props=props-nobgm5.json $A > out/r5b.log 2>&1
echo done > out/rb.done
