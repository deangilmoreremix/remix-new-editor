#!/bin/bash
cd /home/user/remix-new-editor/video/project
log=/tmp/claude-0/studios-render.log; : >> $log
for id in video image cinema director storyboard edit character influencer avatar lipsync aivfx effects workbench templates videoagent; do
  [ -s ../out-studios/$id.mp4 ] && continue
  echo "START $id $(date +%T)" >> $log
  npx remotion render src/index.ts Studio-$id ../out-studios/$id.mp4 --crf=24 --concurrency=1 > /tmp/claude-0/render-$id.log 2>&1
  echo "END $id rc=$? $(date +%T)" >> $log
done
echo ALLDONE >> $log
