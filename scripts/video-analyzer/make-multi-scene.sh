#!/usr/bin/env bash
# Builds the multi-scene test clip used by the video analyzer checks (640x360, H.264 + AAC, ~14 s):
#   scene 1 (0-6 s)   the real presenter footage and its speech
#   scene 2 (6-10 s)  a moving test pattern, silent
#   scene 3 (10-14 s) a plain text card ("Grand Opening Sale" / "Visit acme.example"), silent
# usage: scripts/video-analyzer/make-multi-scene.sh [output.mp4]
set -euo pipefail
OUT="${1:-multi-scene.mp4}"
HERE="$(cd "$(dirname "$0")/../.." && pwd)"
FONT=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf
ffmpeg -y -loglevel error \
  -ss 0 -t 6 -i "$HERE/public/media/outreach-sample/presenter.mp4" \
  -f lavfi -t 4 -i "testsrc2=size=640x360:rate=30" \
  -f lavfi -t 4 -i "color=c=white:size=640x360:rate=30" \
  -f lavfi -t 8 -i "anullsrc=r=44100:cl=mono" \
  -filter_complex "[0:v]scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2,fps=30,setsar=1[v0];\
[1:v]setsar=1[v1];\
[2:v]drawtext=fontfile=$FONT:text='Grand Opening Sale':fontcolor=black:fontsize=54:x=(w-text_w)/2:y=120,drawtext=fontfile=$FONT:text='Visit acme.example':fontcolor=black:fontsize=40:x=(w-text_w)/2:y=220,setsar=1[v2];\
[v0][v1][v2]concat=n=3:v=1:a=0[v];\
[0:a]aresample=44100,aformat=channel_layouts=mono[a0];[3:a]aformat=channel_layouts=mono[a1];[a0][a1]concat=n=2:v=0:a=1[a]" \
  -map "[v]" -map "[a]" -c:v libx264 -pix_fmt yuv420p -preset veryfast -crf 26 -c:a aac -b:a 96k "$OUT"
