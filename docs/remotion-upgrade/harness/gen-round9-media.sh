#!/bin/sh
# Round 9 media (ffmpeg lavfi only). Usage: gen-round9-media.sh <dir>; also needs tone5.wav (5 s 440 Hz) in <dir> for the image-source cases.
# src.mp4: 8 s 1280x720 30 fps; a one-frame full white flash and a 10 ms 1 kHz click, both at t = k*0.5 s (A/V sync marks); between clicks a
# "speech-like" 250 Hz carrier (+-33 Hz vibrato, 4.3 Hz syllable envelope). music.m4a 523 Hz, vo.m4a 1320 Hz (steady tones, so every gain ramp is measurable).
set -e; D=${1:?dir}; mkdir -p "$D"; cd "$D"
ffmpeg -y -loglevel error -f lavfi -i "testsrc2=s=1280x720:r=30:d=8" -f lavfi -i "aevalsrc='0.25*sin(2*PI*250*t-(100/3)*cos(6*PI*t))*(0.55+0.45*sin(2*PI*4.3*t))+if(lt(mod(t,0.5),0.01),0.8*sin(2*PI*1000*t),0)':s=48000:d=8" -vf "drawbox=x=0:y=0:w=iw:h=ih:color=white@1:t=fill:enable='lt(mod(t,0.5),0.0334)'" -c:v libx264 -pix_fmt yuv420p -g 30 -c:a aac -b:a 160k -shortest src.mp4
ffmpeg -y -loglevel error -f lavfi -i "sine=f=523:r=48000:d=8" -ac 1 -c:a aac music.m4a
ffmpeg -y -loglevel error -f lavfi -i "sine=f=1320:r=48000:d=3" -c:a aac vo.m4a
