#!/bin/sh
# render.sh Reel|Loop <capture dir> <out.mp4>  — also writes <out>.poster.webp
set -eu
comp=$1; dir=$(cd "$2" && pwd); out=$(realpath -m "$3")
cd "$(dirname "$0")/.."
npx remotion render studio-kit/index.jsx "$comp" "$out" --props="$dir/spec.json" --public-dir="$dir" --concurrency=1 --crf=23 --muted --log=error
at=4; [ "$comp" = Loop ] && at=3
ffmpeg -y -loglevel error -ss $at -i "$out" -frames:v 1 -q:v 75 "${out%.mp4}.poster.webp"
ffprobe -v error -show_entries format=duration,size -of csv=p=0 "$out"
