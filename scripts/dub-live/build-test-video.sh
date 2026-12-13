#!/bin/sh
# Builds the test video used for the dubbing evidence: three real English sentences spoken by Piper (narr-1..3.wav, generated in Chromium by the app's own
# Piper path), 1 s of lead-in, 1.4 s gaps, 2 s tail, a quiet three-note music bed under all of it, and a test picture. Result: source-en.mp4 (H.264 + AAC, 14.2 s).
set -e
ffmpeg -loglevel error -y -f lavfi -i anullsrc=r=22050:cl=mono -t 1.0 lead.wav
ffmpeg -loglevel error -y -f lavfi -i anullsrc=r=22050:cl=mono -t 1.4 gap.wav
ffmpeg -loglevel error -y -f lavfi -i anullsrc=r=22050:cl=mono -t 2.0 tail.wav
printf "file 'lead.wav'\nfile 'narr-1.wav'\nfile 'gap.wav'\nfile 'narr-2.wav'\nfile 'gap.wav'\nfile 'narr-3.wav'\nfile 'tail.wav'\n" > list.txt
ffmpeg -loglevel error -y -f concat -i list.txt -ar 44100 -ac 1 narration.wav
D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 narration.wav)
ffmpeg -loglevel error -y -f lavfi -i "sine=f=220:d=$D" -f lavfi -i "sine=f=277.18:d=$D" -f lavfi -i "sine=f=329.63:d=$D" -filter_complex "[0][1][2]amix=inputs=3:normalize=0,volume=0.08,tremolo=f=0.5:d=0.3,aformat=channel_layouts=stereo[m]" -map "[m]" -ar 44100 music.wav
ffmpeg -loglevel error -y -i narration.wav -i music.wav -filter_complex "[0]volume=1.6,pan=stereo|c0=c0|c1=c0[v];[v][1]amix=inputs=2:normalize=0[a]" -map "[a]" -ar 44100 mixed.wav
ffmpeg -loglevel error -y -f lavfi -i "testsrc2=s=1280x720:r=30:d=$D" -i mixed.wav -c:v libx264 -pix_fmt yuv420p -preset fast -c:a aac -b:a 128k -shortest -movflags +faststart source-en.mp4
