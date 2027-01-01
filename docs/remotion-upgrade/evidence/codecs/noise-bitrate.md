# Bitrate fidelity on busy footage (1920x1080, testsrc2 + noise, 5 s, ffmpeg-made source)

Exports through exportPersonalizedVideo with a numeric videoBitrate (bits per second); harness/codecmatrix.mjs. Bitrate below is the whole-file container bitrate.

| file | codec_name | pix_fmt | requested | measured file bitrate |
|---|---|---|---|---|
| noise-av1-1000k.mp4 | av1 | yuv420p | 1000 kbps | 957 kbps |
| noise-av1-3000k.mp4 | av1 | yuv420p | 3000 kbps | 2759 kbps |
| noise-av1-9000k.mp4 | av1 | yuv420p | 9000 kbps | 7868 kbps |
| noise-h264-1000k.mp4 | h264 | yuvj420p | 1000 kbps | 1209 kbps |
| noise-h264-3000k.mp4 | h264 | yuvj420p | 3000 kbps | 3039 kbps |
| noise-h264-9000k.mp4 | h264 | yuvj420p | 9000 kbps | 9023 kbps |
| noise-vp9-1000k.webm | vp9 | yuv420p | 1000 kbps | 918 kbps |
| noise-vp9-3000k.webm | vp9 | yuv420p | 3000 kbps | 2236 kbps |
| noise-vp9-9000k.webm | vp9 | yuv420p | 9000 kbps | 6766 kbps |
