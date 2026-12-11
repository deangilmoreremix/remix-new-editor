#!/bin/bash
# render every deliverable, both versions; sequential (memory). Output in out/
cd "$(dirname "$0")/.."
A="--timeout=180000 --concurrency=2 --offthreadvideo-cache-size-in-bytes=400000000"
r() { npx remotion render "$@" $A > "out/render-$(basename $2 .mp4).log" 2>&1; }
for e in create enhance produce localize automate scale; do
  r V3-$e out/v3-$e.mp4
  r V3-$e out/v3-$e-nobgm.mp4 --props=props-nb/v3-$e.json
  npx remotion still V3-$e out/v3-$e-poster.png --frame=185 --timeout=120000 > /dev/null 2>&1
done
r V4Social out/v4-social.mp4
r V4Social out/v4-social-nobgm.mp4 --props=props-nb/nobgm.json
npx remotion still V4Social out/v4-social-poster.png --frame=470 --timeout=120000 > /dev/null 2>&1
r V1Hero out/v1-hero.mp4
r V1Hero out/v1-hero-nobgm.mp4 --props=props-nb/nobgm.json
r V2Feature out/v2-feature.mp4
r V2Feature out/v2-feature-nobgm.mp4 --props=props-nb/nobgm.json
r V5Tour out/v5-tour.mp4
r V5Tour out/v5-tour-nomusic.mp4 --props=props-nb/nobgm.json
npx remotion still V5Tour out/v5-tour-poster.png --frame=1900 --timeout=120000 > /dev/null 2>&1
echo done > out/render-all.done
