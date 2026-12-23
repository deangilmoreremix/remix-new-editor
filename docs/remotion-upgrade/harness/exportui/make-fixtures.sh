#!/bin/sh
# The journey photos are git-ignored (*.jpg); regenerate them (and the quality clips) with ffmpeg.
cd "$(dirname "$0")/.."
mkdir -p journey/fixtures
ffmpeg -v error -y -f lavfi -i testsrc2=s=800x600:d=1 -frames:v 1 journey/fixtures/photo1.jpg
ffmpeg -v error -y -f lavfi -i mandelbrot=s=800x600 -frames:v 1 journey/fixtures/photo2.jpg
ffmpeg -v error -y -f lavfi -i smptebars=s=600x600 -frames:v 1 journey/fixtures/product.jpg
ffmpeg -v error -y -f lavfi -i "color=c=0x0b0d12:s=1280x720:r=30:d=1,noise=alls=6:allf=t" -c:v libx264 -pix_fmt yuv420p -crf 34 fixtures/quality-dark.mp4
ffmpeg -v error -y -f lavfi -i "testsrc2=s=1280x720:r=30:d=1" -c:v libx264 -pix_fmt yuv420p -crf 30 fixtures/quality-busy.mp4
