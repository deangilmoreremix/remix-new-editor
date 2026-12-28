#!/bin/sh
# Known soundtrack for the live-audio run (ffmpeg only). Usage: gen-live-audio.sh <outDir>
set -e
D=${1:?outDir}; mkdir -p "$D"; cd "$D"
# music: 4 s file, 1000 Hz (amp 0.5) for 0-2 s then 1500 Hz (amp 0.5) for 2-4 s, so every loop pass is recognisable
ffmpeg -y -loglevel error -f lavfi -i "aevalsrc='if(lt(t,2),0.5*sin(2*PI*1000*t),0.5*sin(2*PI*1500*t))':s=48000:d=4:c=mono" music.wav
# speech-like voiceover: 2 kHz sync pip 0-0.04 s, then a 400 Hz carrier amplitude-modulated at 4 Hz (syllable rate) 0.1-3.0 s, peak 0.5
ffmpeg -y -loglevel error -f lavfi -i "aevalsrc='if(lt(t,0.04),0.5*sin(2*PI*2000*t),if(between(t,0.1,3.0),0.5*(0.55+0.45*sin(2*PI*4*t))*sin(2*PI*400*t),0))':s=48000:d=3:c=mono" vo.wav
