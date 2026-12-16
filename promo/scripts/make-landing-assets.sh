#!/bin/bash
# Landing-page versions of the promo videos: true-silent (no audio stream), H.264 High yuv420p limited range BT.709, constant 30 fps, +faststart, poster .webp.
# Names: p-hero-v1 (V1), p-engine-<id> (V3). Output: ../public/landing-videos/. Run from promo/ after rendering.
set -e
cd "$(dirname "$0")/.."
OUT=../public/landing-videos
enc() { # in out
  ffmpeg -y -v error -i "$1" -an -vf "scale=in_range=auto:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p" -r 30 -fps_mode cfr \
    -c:v libx264 -preset slow -crf 24 -profile:v high -pix_fmt yuv420p -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart "$2"
}
poster() { # in out time
  ffmpeg -y -v error -ss "$3" -i "$1" -frames:v 1 -vf scale=1280:-1 -quality 82 "$2"
}
enc out/v1-hero-nobgm.mp4 $OUT/p-hero-v1.mp4
poster $OUT/p-hero-v1.mp4 $OUT/p-hero-v1.poster.webp 21
for e in create enhance produce localize automate scale; do
  enc out/v3-$e-nobgm.mp4 $OUT/p-engine-$e.mp4
  poster $OUT/p-engine-$e.mp4 $OUT/p-engine-$e.poster.webp 6.1
done
ls -la $OUT | grep " p-" | awk '{print $5, $9}'
for f in $OUT/p-*.mp4; do echo $f $(ffprobe -v error -show_entries stream=codec_type,codec_name,pix_fmt,color_range -of csv=p=0 $f | tr '\n' ' '); done
