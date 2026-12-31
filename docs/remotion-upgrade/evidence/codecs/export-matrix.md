# Export matrix: real Chromium exports decoded with ffprobe/ffmpeg

Chromium: Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/158.0.0.0 Safari/537.36. Exports driven by saved export prefs through normalizeExportPrefs, resolveExportOptions and exportPersonalizedVideo (harness/prefsmatrix.mjs). Video bitrate is computed from the demuxed packets; the project is mostly static, so the encoder undershoots any requested rate here (see noise-bitrate.md for bitrate fidelity on busy footage).

| file | container | codec_name | pix_fmt | size | duration | video bitrate (packets) | requested | full decode |
|---|---|---|---|---|---|---|---|---|
| auto-av1.mp4 | mov | av1 | yuv420p | 1920x1080 | 5.01s | 101 kbps | - | clean |
| auto-default.mp4 | mov | h264 | yuvj420p | 1920x1080 | 5.01s | 205 kbps | - | clean |
| mkv-default.mkv | matroska | h264 | yuvj420p | 1920x1080 | 5.03s | 205 kbps | - | clean |
| mkv-transparent.mkv | matroska | vp9 | yuv420p | 1920x1080 | 5.03s | 0 kbps | - | clean |
| mkv-vp9.mkv | matroska | vp9 | yuv420p | 1920x1080 | 5.03s | 296 kbps | - | clean |
| mov-av1-720p-2500k.mov | mov | av1 | yuv420p | 1280x720 | 5.01s | 65 kbps | 2500 kbps | clean |
| mov-default.mov | mov | h264 | yuvj420p | 1920x1080 | 5.01s | 204 kbps | - | clean |
| mp4-h264.mp4 | mov | h264 | yuvj420p | 1920x1080 | 5.01s | 205 kbps | - | clean |
| mp4-transparent.mp4 | mov | h264 | yuvj420p | 1920x1080 | 5.01s | 205 kbps | - | clean |
| webm-av1.webm | matroska | av1 | yuv420p | 1920x1080 | 5.02s | 101 kbps | - | clean |
| webm-h264-stored.mp4 | mov | h264 | yuvj420p | 1920x1080 | 5.01s | 206 kbps | - | clean |
| webm-transparent.webm | matroska | vp9 | yuv420p | 1920x1080 | 5.02s | 0 kbps | - | clean |
| webm-vp8.webm | matroska | vp8 | yuv420p | 1920x1080 | 5.02s | 878 kbps | - | clean |
