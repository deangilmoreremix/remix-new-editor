#!/usr/bin/env bash
# Builds the clip used by the recognition checks (640x360, H.264, ~18 s, silent). Seven scenes of 2 to 3 s (each window chosen so the source has no cut inside it), hard cuts, all from footage already in
# public/media/promptfeed: a shampoo bottle, a gym, cooking on a campfire, a convenience store, a ring box, an espresso machine, and a text card whose headline is
# large near the top and whose caption is small at the bottom (the two kinds of on-screen text the analyzer must tell apart).
# usage: scripts/video-analyzer/make-recognition-clip.sh [output.mp4]
set -euo pipefail
OUT="${1:-recognition.mp4}"
HERE="$(cd "$(dirname "$0")/../.." && pwd)"
V="$HERE/public/media/promptfeed/videos"
FONT=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf
seg() { echo "-ss $2 -t $3 -i $V/$1"; }
fit="scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2,fps=30,setsar=1"
ffmpeg -y -loglevel error \
  $(seg 2082_tresemm-luxury-haircare-commercial.mp4 5.9 3) \
  $(seg 1523_handheld-16mm-gym-vlog-pov-of-chase-in-an-evening-gym.mp4 8.5 1.8) \
  $(seg 2777_pov-river-to-campfire-trout-cooking-sequence-30s-video.mp4 20.3 2.8) \
  $(seg 2690_cinematic-korean-convenience-store-snack-challenge-vlog.mp4 5.4 2.5) \
  $(seg 1521_luxury-diamond-ring-commercial-storyboard.mp4 4.75 2.1) \
  $(seg 1949_handheld-coffee-vlog-with-mini-dv-aesthetic.mp4 6.1 3) \
  -f lavfi -t 3 -i "color=c=white:size=640x360:rate=30" \
  -filter_complex "[0:v]$fit[a];[1:v]$fit[b];[2:v]$fit[c];[3:v]$fit[d];[4:v]$fit[e];[5:v]$fit[f];\
[6:v]drawtext=fontfile=$FONT:text='Big News This Week':fontcolor=black:fontsize=46:x=(w-text_w)/2:y=70,drawtext=fontfile=$FONT:text='Details come in the next scene':fontcolor=black:fontsize=22:x=(w-text_w)/2:y=300,setsar=1[g];\
[a][b][c][d][e][f][g]concat=n=7:v=1:a=0[v]" \
  -map "[v]" -c:v libx264 -pix_fmt yuv420p -preset veryfast -crf 26 "$OUT"
