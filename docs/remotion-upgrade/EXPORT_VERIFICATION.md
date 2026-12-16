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

## Phase 20 additions: measured export matrix (real Chromium 158, `harness/batch-run.mjs export|stills|caps|cancel`, files in `evidence/export/`)
Every file below was produced by the production `exportPersonalizedVideo` / `captureCompositionFrame` and checked with `ffprobe` (streams) and `ffmpeg -v error -i FILE -f null -` (full decode; "ok" = no errors). Clips are 2 s; the project is a simple image-source composition with headline text.

| Case | Container / codec | Size | FPS / frames | Audio | Decode |
|---|---|---|---|---|---|
| 1080p default, tone audio | MP4 H.264 | 1920x1080 | 30 / 60 | AAC 48 kHz, 440 Hz tone, mean -11.8 dB from t=0 to 2.0 s, silent after | ok |
| 720p (`scale` 2/3) | MP4 H.264 | 1280x720 | 30 / 60 | AAC | ok |
| 720p, 24 fps | MP4 H.264 | 1280x720 | 24 / 48 | AAC | ok |
| 720p, 60 fps | MP4 H.264 | 1280x720 | 60 / 120 | AAC | ok |
| 9:16 1080p / 720p | MP4 H.264 | 1080x1920 / 720x1280 | 30 / 60 | AAC | ok |
| 1:1 720p, 4:5 720p | MP4 H.264 | 720x720, 720x900 | 30 / 60 | AAC | ok |
| WebM VP9 1080p | WebM | 1920x1080 | 30 | Opus | ok |
| WebM VP9 720p + tone audio | WebM | 1280x720 | 30 | Opus, tone present | ok |
| WebM VP8 1080p | WebM | 1920x1080 | 30 | Opus | ok |
| Still 1080p / 720p | PNG | 1920x1080 / 1280x720 | - | - | ok |
| Still converted to JPEG | JPEG (mjpeg) | same | - | - | ok |

- **Render times** (single run each, 2 s clip): H.264 1080p 2.7 s, H.264 720p 2.1-2.5 s, 24 fps 1.8 s, 60 fps 3.5 s, VP9 2.6 s, **VP8 11.1 s** (software encode, 4x slower than VP9 here).
- **Resolution option.** The product had no 720p/1080p choice: output size was always the project size (1080-based). This slice adds an optional `scale` to `exportPersonalizedVideo` (+ `exportScaleForResolution(settings, '720p'|'1080p')`), default 1, passed through to `canRenderMediaOnWeb` and `renderMediaOnWeb` (unit-tested: `webExport.scale.test.ts`). It is an API option only: **no UI control** exposes it yet, so no customer can pick 720p today. A project that uses Timeline-library animations ignores the option (their second pass is full size). A first attempt with `scale` 0.6667 gave 1281x721 WebM/PNG files (odd sizes); the exact fraction 2/3 gives 1280x720, which is what `exportScaleForResolution` returns.
- **JPEG.** The product exports PNG stills only (`captureCompositionFrame` -> PNG). A JPEG file in the table was made by converting the PNG on a canvas in the harness; JPEG is NOT a product export option. Not done.
- **Audio.** A real 3 s 440 Hz tone was supplied as the project audio: it is present in both MP4/AAC and WebM/Opus at about -11.8 dB, starts at t=0 and ends with the 2 s clip (-51 dB after). Sync against a *source video's own* audio track, or a lip-synced voice, was NOT verified; a tone has no onset to compare with picture.
- **Cancel mid-render** (batch of 4 x 8 s, cancelled 1.5 s in): slot released after 32 ms, all jobs cancelled, no partial file stored, next render ok. No leaked renderer state was observed; browser-internal GPU/encoder memory was not measured.
- **Capability detection** (`evidence/export/capabilities.json`): Chromium 158 here reports encodable video for MP4 = h264, vp8, vp9, av1; WebM = vp8, vp9, av1; audio MP4 = aac, opus, mp3, pcm, flac; WebM = opus. The export itself only asks for h264 / vp9 / vp8 and aac / opus / vorbis. Messages measured by simulating missing encoders in the same browser (init script deleting `VideoEncoder`): no video encoder -> `unsupported-browser`, "This browser cannot encode video right now. Browsers without WebCodecs video encoding - or with H.264 encoding disabled - cannot produce the file in-page. Supported alternatives: render in a recent Chrome, Edge or Safari build for MP4/H.264, or in Firefox for WebM/VP9." (66 ms, nothing rendered); no `AudioEncoder` -> still produced MP4 with AAC (the renderer's own AAC encoder is used); asking for Vorbis in WebM -> succeeded with the warning `Audio codec "vorbis" is not available in this browser for WebM (VP8); using "opus" instead.`
- **Aspect ratios.** The composition supports exactly four shapes: 16:9, 9:16, 1:1, 4:5 (`PREVIEW_ASPECT_RATIOS`). **21:9 and 4:3 are NOT supported** (no geometry, presets, placement or export path), so they were not verified and were not added: adding a shape touches the shared type union, every layout table and the editor UI. All four supported shapes export and decode (rows above; the template audit covers all four for every design).
- **Safe-area presets.** Platform guides already existed for TikTok, Instagram Reels, YouTube Shorts, Instagram/Facebook square, 4:5, LinkedIn square and YouTube/website 16:9. Added in `intelligence/safeZones.ts`: Instagram/Facebook Stories, Facebook Reels, Snapchat Spotlight, Pinterest Idea Pins (9:16), LinkedIn 16:9 and X video (16:9). All values are estimates (flagged `estimate: true`, shown as "(estimate)") from commonly published creator guidance, not platform-verified. Unit test: `intelligence/__tests__/safeZonesPresets.test.ts`.
- **Still not verified:** Firefox and Safari (not available here), a GPU-backed Chrome, hardware H.264, long (>10 s) exports, exports with a real source video, WebM/GIF/WebP as animated outputs (GIF/WebP are not export formats of this product).

## Export settings UI (slice `exportui`, real Chromium, evidence in `evidence/exportui/`)

Export settings panel (`guided/ExportSettingsPanel.tsx`, preferences in `exportPrefs.ts`, stored locally under `smartvideo.exportPrefs.v1`) is shown in Simple Mode step 4 and in the Advanced "Render and download (no AI)" panel. The choices are applied by `resolveExportOptions` to the single render (`exportPersonalizedVideo`), to "export all shapes" and to the extra-formats export. Each row below was produced by clicking the UI in `harness/exportui/adv-render.mjs`, downloading the file the product saved, and decoding it with ffprobe and `ffmpeg -f null`.

| UI choice | File | ffprobe | Size | Decode | AI requests |
| --- | --- | --- | --- | --- | --- |
| defaults (source, 30 fps, auto) | `media/advanced-1080p-30fps-default.mp4` | h264 1920x1080, 30 fps, 150 frames, AAC | 1,820,910 B | ok | 0 |
| 720p, 24 fps, MP4, quality low | `media/advanced-720p-24fps-mp4-low.mp4` | h264 1280x720, 24 fps, 150 frames (6.25 s), AAC | 697,775 B | ok | 0 |
| 720p, 30 fps, MP4, very-low | `media/advanced-720p-very-low.mp4` | h264 1280x720, 30 fps, 150 frames | 474,073 B | ok | 0 |
| 720p, 30 fps, MP4, very-high | `media/advanced-720p-very-high.mp4` | h264 1280x720, 30 fps, 150 frames | 2,765,660 B | ok | 0 |
| 720p, 60 fps, WebM | `media/advanced-720p-60fps.webm` | vp9 1280x720, 60 fps, 150 frames = 2.50 s, Opus | 313,450 B | ok | 0 |
| Cancel at 10% | no file, no download event, no "Ready" view, render button enabled again | - | - | - | 0 |
| PNG still (frame 24) | `media/still.full-960.png` (downscaled copy; the 1920x1080 original decoded) | png 1920x1080 | 558,812 B | ok | - |
| JPEG still | `media/still.full.jpg` | mjpeg 1920x1080 | 123,996 B | ok | - |
| Thumbnail (scale 0.25) | `media/still.thumb.png` | png 480x270 | 60,264 B | ok | - |

- **Quality preset is a real control.** Same clip, same 720p/30 fps: very-low 474 KB, very-high 2.77 MB (5.8x). Mapped to `videoBitrate` of `renderMediaOnWeb`, also passed to `canRenderMediaOnWeb`.
- **FPS keeps the frame count.** The pre-existing "Smoothness" setting changes `fps` of the project, not its frame count, so 24 fps gives 150 frames = 6.25 s and 60 fps gives 150 frames = 2.5 s; the panel says so. Real resampling of the length was not added.
- **Capability detection.** MP4 and WebM buttons are disabled with a plain message when `canRenderMediaOnWeb` says the codec cannot be encoded, naming the format that does work (unit tested with a refusing stub; this Chromium supports both so the disabled state was not seen in a real browser).
- **Animated GIF.** The player already has a GIF preview (3 s, 10 fps, max 480 px, `lib/playback/gifPreview.js`, gifenc); it is documented in the panel, not made a final export. Not verified here.
- **Not applied to the library-animation second pass:** scale is ignored (full size) when library animations are on, and `videoBitrate` is not forwarded to that pass. The panel says the animations render at full size.
- Only Chromium was run; Firefox and Safari were not.
