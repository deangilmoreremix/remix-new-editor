# Export verification

**What was verified:** production `captureCompositionFrame` (renderStillOnWeb) output PNGs for 9 cases, compared with the live preview's DOM text rectangles scaled to export pixels, plus the bounding box of near-white pixels decoded from the PNG (`harness/parity.py`).

`evidence/preview-vs-export-parity.txt`: left/right edges agree within 1–5 px; top differs 6–16 px because the DOM rectangle is the line box while the pixel box is glyph ink; bottom agrees within ~4 px except where the lower line is gradient-filled (not pure white). Visual side-by-side: `evidence/*-after-export.png`.

**Not verified:** audio sync against real source audio, WebM/GIF/WebP, codec/bitrate/resolution options, cancel/cleanup, batch exports. No claim is made for them.

**Acceptance criterion used:** geometry (no run outside the frame; edges within 5 px of the preview) and visual inspection — not a similarity score, which would not catch a misaligned line.


## Real MP4 export (production `exportPersonalizedVideo`)
Run: `harness/exportvideo.mjs` (Chromium, `@remotion/web-renderer` `renderMediaOnWeb`), then decoded with ffprobe/ffmpeg.

| Case | Container/codec | Size | Frames | Render time | Full decode |
|---|---|---|---|---|---|
| vid-medium-169 | mp4, h264 + aac | 1920x1080, 30 fps | 150 (5.0 s) | 5.3 s | `ffmpeg -f null` OK |
| vid-long-916 (long name, reflowed) | mp4, h264 + aac | 1080x1920, 30 fps | 150 (5.0 s) | 8.7 s | `ffmpeg -f null` OK |

- Frames at 0.2 s, 2.5 s and 4.8 s were decoded. In the 9:16 frame (`evidence/vid-long-916-2.5.png`) the long business name wraps to six lines inside the frame (left edge 24 px, right edge 985 of 1080) and the reflowed headline sits below it with no overlap. The grey text behind it is the harness's "Select a video" placeholder (no source video was supplied) and is not an overlay layer.
- Files: `evidence/vid-medium-169.mp4`, `evidence/vid-long-916.mp4`.
- **Limits of this run:** no source video and no source audio, so the AAC track is silent and audio sync is NOT verified; single machine (headless Chromium, one run each, so timings are indicative only); the renderer printed a licence-key request to www.remotion.pro, which this sandbox blocks (the render still completed).


## Audio and captions in real MP4s (slice avcap)
Audio start/trim/volume/fades/mute/mix/loop/ducking and the library-animation second pass were measured on decoded PCM: `audio-verification.md`. Caption styles (32 presets) and position/offset/RTL/maxLines were compared preview vs export, including decoded MP4 frames: `slice-avcap.md`.
