#!/bin/bash
# Join the video chunks of each finished reel; ship a silent landing version and a music version (limiter, faststart).
cd /home/user/remix-new-editor/video/out-studios; P=parts; mkdir -p final
for d in $P/*.done; do
  id=$(basename $d .done); [ -s final/$id.mp4 ] && continue
  ls $P/$id-[0-9][0-9].mp4 | sed "s|^|file '$PWD/|; s|\$|'|" > /tmp/claude-0/concat-$id.txt
  ffmpeg -v error -y -f concat -safe 0 -i /tmp/claude-0/concat-$id.txt -c copy -an -movflags +faststart final/$id-silent.mp4 &&
  ffmpeg -v error -y -i final/$id-silent.mp4 -i $P/$id.aac -c:v copy -c:a aac -b:a 128k -af "alimiter=limit=0.89:attack=5:release=60" -shortest -movflags +faststart final/$id.mp4 && echo "assembled $id"
done
