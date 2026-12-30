HF=/root/.npm/_npx/702923228c2ce1e6/node_modules/.bin/hyperframes
for n in ${SECS:-01 02 03 04 05 06 07 08 09 10}; do (cd sec$n && $HF render --output ../sec$n.mp4 --quality high > ../sec$n.log 2>&1) && echo done $n || { echo FAIL $n; exit 1; }; done
/tmp/claude-0/s/884952915608/scratchpad/kk/v/bin/python final.py && echo FINAL && ffmpeg -v error -y -i ../renders/smartvid-oto4-vsl.mp4 -vf scale=1280:720 -c:v libx264 -crf 27 -preset medium -c:a aac -b:a 128k -movflags +faststart ../renders/smartvid-oto4-vsl-720p.mp4 && echo ALL
