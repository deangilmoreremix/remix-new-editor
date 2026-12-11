#!/bin/bash
cd "$(dirname "$0")/.."
A="--timeout=180000 --concurrency=2 --offthreadvideo-cache-size-in-bytes=400000000"
npx remotion render V5Tour out/v5-tour.mp4 $A > out/render-v5-tour.log 2>&1
npx remotion render V5Tour out/v5-tour-nomusic.mp4 --props=props-nb/nobgm.json $A > out/render-v5-tour-nomusic.log 2>&1
npx remotion still V5Tour out/v5-tour-poster.png --frame=1900 --timeout=120000 > /dev/null 2>&1
echo done > out/render-v5.done
