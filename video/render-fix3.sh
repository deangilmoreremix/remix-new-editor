#!/bin/bash
cd /home/user/remix-new-editor/video/project
R="npx remotion render src/index.ts"; O=../out4; log=/tmp/claude-0/fix3.log; : > $log
for id in c02-apps c05-cinema-director; do echo "START $id $(date +%T)" >> $log; $R $id $O/$id.mp4 --crf=26 --concurrency=1 > /dev/null 2>&1; done
for v in true false; do suf=""; [ $v = false ] && suf="-nobgm"
  echo "START hero$suf $(date +%T)" >> $log; $R HeroLoop $O/hero-loop$suf.mp4 --props="{\"bgm\":$v}" --crf=22 --concurrency=1 > /dev/null 2>&1
done
for v in true false; do suf=""; [ $v = false ] && suf="-nobgm"
  echo "START reel$suf $(date +%T)" >> $log; $R FeatureReel $O/feature-reel$suf.mp4 --props="{\"bgm\":$v}" --crf=24 --concurrency=1 > /dev/null 2>&1
done
echo "ALLDONE $(date +%T)" >> $log
