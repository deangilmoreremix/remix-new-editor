#!/bin/sh
# Test sources for the audio verification (ffmpeg only). Usage: gen-test-audio.sh <outDir>
set -e
D=${1:?outDir}; mkdir -p "$D"; cd "$D"
# music: silence, a 10 ms 1 kHz click at 1.000 s, then a constant 1 kHz tone (amp 0.5) from 2.0 s; 8 s
ffmpeg -y -loglevel error -f lavfi -i "aevalsrc='if(between(t,1,1.01),0.8*sin(2*PI*1000*t),if(gte(t,2),0.5*sin(2*PI*1000*t),0))':s=48000:d=8:c=mono" music.wav
# voiceover: 400 Hz tone (amp 0.5) from 1.5 s to 3.0 s; 6 s
ffmpeg -y -loglevel error -f lavfi -i "aevalsrc='if(between(t,1.5,3.0),0.5*sin(2*PI*400*t),0)':s=48000:d=6:c=mono" vo.wav
ffmpeg -y -loglevel error -f lavfi -i "aevalsrc='0.5*sin(2*PI*1000*t)':s=48000:d=8:c=mono" tone.wav
ffmpeg -y -loglevel error -f lavfi -i "aevalsrc='if(lt(t,0.01),0.8*sin(2*PI*1000*t),0)':s=48000:d=1.5:c=mono" loop.wav
# source video with its own sound: 600 Hz tone (amp 0.5) plus a 10 ms 3 kHz click at 0.500 s; 6 s
ffmpeg -y -loglevel error -f lavfi -i testsrc2=size=640x360:rate=30:duration=6 -f lavfi -i "aevalsrc='0.5*sin(2*PI*600*t)+if(between(t,0.5,0.51),0.4*sin(2*PI*3000*t),0)':s=48000:d=6:c=mono" -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest video.mp4
