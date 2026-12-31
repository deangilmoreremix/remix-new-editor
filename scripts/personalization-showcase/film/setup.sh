#!/bin/sh
# Gets the shot recipes, sounds and layout data from the open-source video-shotcraft library (Apache-2.0). They are not kept in this repo.
set -e
cd "$(dirname "$0")"
LIB="${SHOTCRAFT:-/tmp/video-shotcraft}"
[ -d "$LIB" ] || git clone --depth 1 https://github.com/Vincentwei1021/video-shotcraft "$LIB"
mkdir -p public/audio public/textures src/lib
rm -rf src/cards_orig public/textures/live
cp -R "$LIB/demos" src/cards_orig
cp -R "$LIB/demos/_textures" public/textures/live
cp -R "$LIB/assets/audio/." public/audio/
cp -R "$LIB/assets/lib/." src/lib/
npm install
