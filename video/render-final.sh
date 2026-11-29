#!/bin/bash
cd /home/user/remix-new-editor/video/project
R="npx remotion render src/index.ts"; O=../out4
log=/tmp/claude-0/final-render.log; : > $log
for v in true false; do suf=""; [ $v = false ] && suf="-nobgm"
  echo "START hero$suf $(date +%T)" >> $log; $R HeroLoop $O/hero-loop$suf.mp4 --props="{\"bgm\":$v}" --crf=22 --concurrency=1 > /dev/null 2>&1
  echo "START social$suf $(date +%T)" >> $log; $R Social $O/social-9x16$suf.mp4 --props="{\"bgm\":$v}" --crf=23 --concurrency=1 > /dev/null 2>&1
done
for id in c01-video c02-apps c04-image c05-cinema-director c07-edit c08-character-influencer c09-avatar-lipsync c10-vfx-effects c11-workbench c12-templates c13-video-agent; do
  echo "START $id $(date +%T)" >> $log; $R $id $O/$id.mp4 --crf=26 --concurrency=1 > /dev/null 2>&1
done
for v in true false; do suf=""; [ $v = false ] && suf="-nobgm"
  echo "START reel$suf $(date +%T)" >> $log; $R FeatureReel $O/feature-reel$suf.mp4 --props="{\"bgm\":$v}" --crf=24 --concurrency=1 > /dev/null 2>&1
done
echo "ALLDONE $(date +%T)" >> $log
