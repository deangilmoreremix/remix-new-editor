#!/bin/sh
# run from anywhere; renders public/landing-videos/loop-smartsales.{mp4,poster.webp}
set -e
here=$(cd "$(dirname "$0")" && pwd); out="$here/../../../public/landing-videos"; cd "$here/../.."
B=$(ls /opt/pw-browsers/chromium_headless_shell-*/chrome-*/chrome-headless-shell 2>/dev/null | head -1)
npx remotion render "$here/index.jsx" Loop "$out/loop-smartsales.mp4" --public-dir="$here/public" --scale=0.5 --muted --crf=23 ${B:+--browser-executable="$B"}
ffmpeg -v error -y -ss 7.4 -i "$out/loop-smartsales.mp4" -frames:v 1 -quality 82 "$out/loop-smartsales.poster.webp"
