#!/bin/bash
# Resumable chunked render of the 15 studio reels: video-only chunks (700 frames) + one audio-only render per reel, joined by assemble-studios.sh.
cd /home/user/remix-new-editor/video/project
P=../out-studios/parts; mkdir -p $P
log=/tmp/claude-0/studios-render.log
R="npx remotion render src/index.ts"
# frame counts come from the composition list
FR=$(npx remotion compositions src/index.ts 2>/dev/null | grep "^Studio-" | awk '{print $1, $4}')
echo "$FR" | while read comp frames; do
  id=${comp#Studio-}; [ -s $P/$id.done ] && continue
  s=0; k=0
  while [ $s -lt $frames ]; do
    e=$((s+699)); [ $e -ge $frames ] && e=$((frames-1))
    f=$P/$id-$(printf %02d $k).mp4
    if [ ! -s $f ]; then echo "START $id chunk $k $s-$e $(date +%T)" >> $log; $R $comp $f --frames=$s-$e --muted --crf=24 --concurrency=3 > /tmp/claude-0/render-$id-$k.log 2>&1 || { echo "FAIL $id $k" >> $log; rm -f $f; }; fi
    s=$((e+1)); k=$((k+1))
  done
  if [ ! -s $P/$id.aac ]; then $R $comp $P/$id.aac --codec=aac > /tmp/claude-0/render-$id-audio.log 2>&1 || { echo "FAIL $id audio" >> $log; rm -f $P/$id.aac; }; fi
  [ -s $P/$id.aac ] && touch $P/$id.done; echo "END $id $(date +%T)" >> $log
done
echo ALLDONE >> $log
