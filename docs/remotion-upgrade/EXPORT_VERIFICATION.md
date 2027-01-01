# Export verification

**What was verified:** production `captureCompositionFrame` (renderStillOnWeb) output PNGs for 9 cases, compared with the live preview's DOM text rectangles scaled to export pixels, plus the bounding box of near-white pixels decoded from the PNG (`harness/parity.py`).

`evidence/preview-vs-export-parity.txt`: left/right edges agree within 1–5 px; top differs 6–16 px because the DOM rectangle is the line box while the pixel box is glyph ink; bottom agrees within ~4 px except where the lower line is gradient-filled (not pure white). Visual side-by-side: `evidence/*-after-export.png`.

**Scope of this first section only** (later sections below cover real MP4/WebM/GIF, audio sync, export settings, long exports): at this point audio sync, WebM, GIF, codec/bitrate/resolution options, cancel and batch were not yet verified. The current state is in the sections that follow and in the matrix (EXP-001..016).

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
- **Not verified at the time of this section** (later closed or restated in the slice sections at the end): long (>10 s) exports (now EXP-013), animated GIF (now EXP-010). Still open: Firefox and Safari, a GPU-backed Chrome, hardware H.264, exports with a real source video, animated WebP as an export format.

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
- **FPS and duration (superseded).** The exportui runs above were made when fps kept the frame count (24 fps = 6.25 s). Slice export2 changed this: changing fps now keeps the clip duration (`convertFrameRate`, EXP-011); see the next section.
- **Capability detection.** MP4 and WebM buttons are disabled with a plain message when `canRenderMediaOnWeb` says the codec cannot be encoded, naming the format that does work (unit tested with a refusing stub; this Chromium supports both so the disabled state was not seen in a real browser).
- **Animated GIF.** At the time of this slice the GIF was only the player's preview; slice export2 built GIF as a final export format (next section).
- **Library-animation second pass (superseded).** Scale and quality were ignored at that time; slice export2 forwards both (EXP-012, next section).
- Only Chromium was run at this stage; Firefox and WebKitGTK were run later (slice browsers, below); Safari was not.

## Slice export2: GIF, fps duration, library size, long exports, rim glow, lightLeak, Lottie (real Chromium 158, harness `harness/export2/`, evidence `evidence/export2/`)

Synthetic source footage only, Chromium only, production `exportPersonalizedVideo`, decoded with ffprobe/ffmpeg.

| Item (matrix row) | Result |
|---|---|
| Animated GIF (EXP-010) | `@remotion/web-renderer` 4.0.540 has no GIF container (mp4, webm, mkv, mov, wav, mp3, aac, ogg, flac), so GIF is built from `renderFramesOnWeb` (16-frame chunks) plus `gifenc`: 16:9 6 s -> 480x270 GIF89a, 75 frames, 6.000 s, 271,846 B; 9:16 at 24 fps 4 s -> 480x853, 50 frames, 4.000 s; white-box region luma 209 at 1.5 s and 0 at 3.5 s. Limits: 480 px wide, 12.5 fps (80 ms), max 400 frames (32 s), no audio, disabled for library-animation projects. Verified by harness and decode, NOT by clicking the real UI. |
| fps keeps duration (EXP-011) | 5 s clip: 24 fps 120 frames 5.000 s; 30 fps 150 frames 5.000 s; 60 fps 300 frames 5.000 s |
| Library animations honour size/quality (EXP-012) | HyperFrames lt-clean-bar 4 s: default 1920x1080 355,738 bps; 720p very low 1280x720 131,438 bps; 720p very high 1280x720 301,346 bps |
| 20 s exports (EXP-013, AUD-009, PERF-003) | 1080p 600 frames 20.0107 s container, 40-48 s wall, JS heap peak about 52 MB; 720p 60 fps 1200 frames, 63 s, heap 66 MB. Speech-like ffmpeg audio: A/V onset offsets 0 ms at all 4 onsets (off-edge -33 ms, identical to the source file). 4:3 -> 1440x1080 (720p 960x720); 21:9 -> 2520x1080 (720p 1680x720) |
| Rim glow (FX-007) | Cause: the box-shadow drawer reads only x, y, blur and ignores spread. Fix: two stacked spread-free shadows. Changed pixels vs neutral: preview 21,340 vs export 21,097; mean abs diff 0.54 vs 0.49 noise floor (still frames) |
| `lightLeak()` engine (FX-010) | parity preview vs export 0.41 (floor 0.49); real 3 s MP4 frame at 1.5 s differs from no-leak by 88.04 (effects) vs 88.01 (classic); render time 15.8 s vs 14.1 s vs 4.8 s with no leak |
| Lottie, 12 real files (LOT-003) | parity diff 0.23-0.51 (floor 0.26); broken in both preview and export: text with font "sans" and no embedded glyphs; refused for size: 1.73 MB and 1.96 MB. Untested features carry an amber warning (LOT-005) |

Not verified: GIF through the UI, Firefox/Safari, real footage of people, process memory (JS heap only), radial gradients / gradient strokes / matte modes 2-4 / effects / 3D / images / dotLottie in Lottie.

## Slice vlayers and ui3: cuts, picture-in-picture, animated WebP (MP4 decoded)

- Cuts [6-8], [1-3], [9-11 at 2x] of a 12 s source: exported 5.013 s; audio tone windows measured 900 / 1000 / 400 / 500 Hz (expected the same); source clicks at output 0.01, 1.02, 2.02, 3.02, 4.5 s (expected 0, 1, 2, 3, 4.5) (MED-011).
- Picture-in-picture: pixel difference box vs a no-PiP export at 1.5 s is exactly x 1152..1728, y 648..972 (576x324); zero changed pixels before (0.5 s) and after (3.5 s); trimmed clip red 84 / 107 vs source 88 / 109 (untrimmed would be 19 / 39); unmuted export carries the PiP's 700 Hz tone, muted does not (MED-010).
- Animated WebP (red 1.5 s, blue 0.5 s, green 1.0 s): `ExactAnimatedImage` 1 of 49 samples wrong (the reveal fade-in), Remotion `AnimatedImage` 22 of 49 wrong (MED-012). Not run: unequal-duration GIF through the new component, files above 400 frames / 160 M pixels (fall back to Remotion's component).
- A PiP layer from a local file (blob): not exported at this stage; verified later in slice text4 (section below) (MED-017).

## Export-only compatibility (slices designs2, designs3; stills, not MP4)

Real preview screenshot vs real `captureCompositionFrame` still for all 146 designs, 12 frames over the whole clip: above 5%: 0; above 2%: 7; above 1%: 16 (CAT-006); after slice designs4 13 of those 16 are at or below 1% and 3 remain (shatter-reveal 1.09, scene-shatter-reveal 1.27, rve-rotating-carousel 1.16; CAT-010), and the audit is 1752 pass / 0 fail / 0 blocked (CAT-009). `ExportOpacityGroups` (EXP-015) fixes text inside faded elements; promo-cta and lower-third are opted out because they got worse. Flip transitions are drawn as 48 strips (card-flip-transition max 0.68%, flip-page-transition 0.49%, rve-card-flip 0.40%, rve-blinds-transition 2.62%), an approximation.

## Library animations through the production export (slice ui3, `harness/libanim.mjs`)

3 s 1080p exports through `exportPersonalizedVideo` + `addLibraryAnimationsToVideo`, MP4 decoded, frames at 0.8 / 1.6 / 2.4 s vs a baseline export (pass = more than 2,000 changed pixels in one frame): all 147 enabled HyperFrames items: 145 PASS, 1 WEAK (starfield, 576 px), 1 FAIL (camcorder-hud: zero-size OffscreenCanvas in drawImage). Examples at 1.6 s: lt-clean-bar 51,518 px; news-ticker 365,115; yt-lower-third 85,908; snow 9,664. Nine pinned asset files were missing from `public/hyperframes/blocks/assets/` and were vendored (sha256 matched the catalog). RemotionUI (217), template (138) and `mg:` catalogs were only sampled (3 items) or not rendered. Each export attempted the blocked `POST https://www.remotion.pro/api/track/register-usage-point`.

## Slice browsers: MP4 export in Firefox and WebKitGTK (not Safari), audio after the loop fix

Same 5 s, 1080p, 30 fps, 150-frame project, production `exportPersonalizedVideo`, one 16:9 project, software GL (`BROWSER_COMPATIBILITY_MATRIX.md`, `evidence/browsers/`):

| Engine | Result |
|---|---|
| Chromium 158 | 8.5 s, 313 KB, 150 frames, 5.013 s, full decode, 0 warnings |
| Firefox 162.0.1 (headed, Xvfb) | **61.8 s**, 264 KB, 150 frames, 5.013 s, full decode, 0 warnings; limited-range colours (about 25/255 off in saturated areas); audio curve identical to Chromium (max error 0.021, correlation 0.9991) |
| WebKitGTK 2.52.6 (NOT Safari), with `AllowWebGLInWorkers` | 29.0 s, 370 KB, 150 frames, 5.05 s, full decode but 84 non-monotonic-dts warnings on the AAC stream; audio 48 ms late (max error 0.022, correlation 0.9990) |
| WebKitGTK as shipped, Firefox `-headless` | no WebGL on OffscreenCanvas: export refused with one sentence naming the browser (EXP-007); nothing rendered |

Audio: `<Audio loop>` restarted the fade-in, volume points and ducking at every loop pass (correlation with the gain curve 0.18 live / 0.12 export, max error 0.39 of 0.40); fixed with `loopVolumeCurveBehavior="extend"`. After the fix the export has correlation 0.9991, max error 0.021; the live Player (recorded from a PulseAudio null sink with a real click on Play, then analysed numerically; nobody listened) has correlation 0.980, max error 0.167, with gain ramps about 0.1 s late (cause not investigated) (AUD-002, AUD-007). Not run in Firefox/WebKit: 9:16, 1:1, WebM, GIF, ImageDecoder fallback, typography suites.

## Slice text4: picture-in-picture from a local file (MP4 decoded)

A live blob URL and a revoked one (re-made from the kept File for that export only) both export: changed-pixel box x 1152..1728, y 648..972 (the expected 576x324 window), nothing before the start or after the end, trim from second 4 matches the source, unmuted 700 Hz tone, muted 0; no File-backed blob URL left after export; an unknown dead blob is refused in 7 ms with a message naming the clip. 11 of 11 checks (`evidence/text4/pip/vlayers-blob-report.json`, MED-017). Outline on word-entrance, stagger, RTL, justified and CTA text is now a true SVG stroke, 64 of 64 checks of live Player vs export frame (`evidence/text4/stroke/verify.txt`, TYP-014).

## Slice libanim: every library id through the production export

665 ids (232 mg, 168 rui, 118 tpl, 147 HyperFrames), 3 s 1080p each, frames decoded at 0.8 / 1.6 / 2.4 s and compared with the production preview layer: 558 PASS, 100 WEAK, 7 FAIL (`LIBRARY_ANIMATION_VERIFICATION.md`). camcorder-hud and starfield now PASS. Fail ids: 6 mg (including mg:17a91a44 blank and mg:c8675840 tainted canvas) and rui:cursor-path. Weak and fail ids are marked in the Library panel.

## Still not verified (all export sections)

Safari on macOS and iOS (Firefox 162.0.1 and WebKitGTK 2.52.6 ran one 16:9 MP4 project only; no 9:16/1:1, WebM or GIF there), a real GPU (all engines used software GL), hardware H.264, real source footage of people / a real voice, animated WebP as an export format, GIF through the UI, the 107 weak or failing library ids, and listening to audible playback (live ramps about 0.1 s late, cause not investigated).



## End-card logo delay in a real full MP4 (slice final11)
Method: `harness/mp4endcard.mjs` (real Chromium 158, production `exportPersonalizedVideo`, so the whole `renderMediaOnWeb` MP4 path, not stills). Project: 16:9, 150 frames at 30 fps, end card from frame 105, 3 images, a 5 s 440 Hz tone as project audio; two files, `endCardLogoDelay` absent (0) and 2. Files: `evidence/final11/endcard-delay0.mp4`, `endcard-delay2.mp4`. Frames 104 to 121 were decoded with `ffmpeg` (`select=between(n,104,121)`, scaled to 960 wide) and compared with (a) the live Remotion Player screenshot at each frame and (b) a `captureCompositionFrame` still at the same frame. Montage (rows: mp4 delay 0, mp4 delay 2, preview delay 0, preview delay 2; columns frames 107, 109, 111): `evidence/final11/endcard-mp4-vs-preview-f107-109-111.jpg`.

| Check | delay 0 | delay 2 |
| --- | --- | --- |
| ffprobe video | h264, 150 frames, 5.000 s | h264, 150 frames, 5.000 s |
| ffprobe audio | aac, 5.013 s | aac, 5.013 s |
| `ffmpeg -f null` full decode | ok | ok |
| audio volumedetect | mean -21.1 dB, max -17.6 dB | mean -21.1 dB, max -17.6 dB |
| render time | 9.4 s | 8.4 s |

So the delay changes neither video length, frame count, nor audio length or level.

Logo ghost, measured as the end-card logo's red-minus-green level over its fill pixels (0 = absent, about 195 = settled; 109 is the analytic ghost frame):

| Frame | preview d0 | still d0 | mp4 d0 | preview d2 | still d2 | mp4 d2 |
| --- | --- | --- | --- | --- | --- | --- |
| 107 | 3.5 | 1.0 | 1.3 | -15.8 | -15.8 | -15.9 |
| 108 | 30.2 | 26.7 | 27.1 | -11.9 | -12.3 | -11.9 |
| 109 | 68.7 | 64.0 | 64.0 | 9.4 | 8.5 | 8.3 |
| 110 | 113.7 | 108.0 | 107.0 | 45.4 | 42.6 | 41.8 |
| 111 | 137.6 | 132.8 | 132.6 | 90.3 | 86.8 | 87.0 |
| 112 | 153.2 | 148.8 | 146.4 | 137.8 | 134.9 | 134.7 |

At the ghost frame 109 the logo is at about 0.33 of full level without the delay (where it overlaps the fading business name, see the montage) and about 0.04 with it, in the preview and in the MP4 alike. Over all 18 frames the MP4 stays within 0.1 to 6.7 levels of the preview for the logo (largest at settled frames, 195.9 preview vs 190.7 MP4, H.264 colour), and the delayed logo enters two frames later in both. Whole-frame mean absolute difference, MP4 frame vs still of the same frame: 0.81 to 1.44 for frames 104 to 111, 1.8 to 2.6 afterwards (H.264 quantisation of the settled background; the preview vs still difference is 0.3 to 1.2). The MP4 frame n matches the still of frame n (0.8 to 2.6) and not n+1 or n-1 (above 2.3 up to 27), so there is no frame offset in the file.

Limits: image-source project (no source video), one machine and one run per file, no listening test (levels only), 16:9 and 30 fps only.

## Round 9: frame rates, aspect ratios, real source video, sync, cancel, WebM and GIF (slice final16)
Method: `harness/mp4matrix.mjs` (stages `fps`, `aspect`, `source`, `cancel`, `formats`), real Chromium 158, every file made by production `exportPersonalizedVideo` (`renderMediaOnWeb`; GIF through `gifExport`), decoded with `ffmpeg`/`ffprobe`, analysed with `harness/ecanalyze.py`, `aspectanalyze.py`, `srcanalyze.py` (numpy only). Media: `harness/gen-round9-media.sh` (ffmpeg lavfi: an 8 s 1280x720 clip with a one-frame white flash and a 10 ms 1 kHz click at every 0.5 s, a 250 Hz vibrato "speech-like" carrier, plus 523 Hz music and 1320 Hz voiceover tones). Numbers and JSON: `evidence/round9/`. No product code needed changing: no defect was found, so there are no new unit tests.

### (a) End-card logo delay at 24, 25, 30 and 60 fps (5 s image-source projects, tone audio, 3 images)
Logo opacity decoded from the MP4 (red-minus-green over the logo's fill pixels, normalised 0..1) vs the analytic `card(f) x entrance(0, f - delay)`; ghost = card piece and what lies beneath both at least 30% visible.

| fps | frames | card start | analytic ghost frames, delay 0 | decoded peak joint, delay 0 / 2 | analytic peak, delay 0 / 2 | mean / max abs opacity error (d0) | decoded delay-2 curve vs delay-0 best shift (analytic best shift) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 24 | 120 | 75 | 3, 4 | 0.394 / 0.296 | 0.394 / 0.296 | 0.018 / 0.111 | 1 (1) |
| 25 | 125 | 80 | 3, 4 | 0.394 / 0.296 | 0.394 / 0.296 | 0.017 / 0.099 | 1 (1) |
| 30 | 150 | 105 | 4 | 0.355 / 0.240 | 0.394 / 0.296 | 0.024 / 0.117 | 1 (1) |
| 60 | 300 | 240 | none (peak 0.296, `endCardLogoDelayFor` = 0) | 0.216 / 0.152 | 0.296 / 0.216 | 0.049 / 0.164 | 2 (2) |

At 24 and 25 fps the window has two ghost frames (3 and 4), at 30 one (4), at 60 none; with the 2-frame delay none reaches 30% at any rate. The decoded 24 and 25 fps peaks equal the analytic 0.394 to three decimals; at 30 and 60 fps the decoded peak is lower (0.355, 0.216) because H.264 and the changing backdrop under the logo bias the measure down by up to 0.16 early in the fade (the logo's first visible frame is analytic 2 / measured 2 at 24, 25 fps and 3 vs 2 at 30). The decoded ghost frame lists are therefore a subset of the analytic ones (24, 25 fps: decoded {4} of {3, 4}; 30 fps: {4} = {4}); none is outside them. All eight files: video frames = fps x 5 (120, 125, 150, 300), audio 5.013 s, 0 decode errors. Limit: opacity is measured, not read from DOM, so it carries the bias above; the delay of 2 at 60 fps (not proposed by the layout check) was exported only to confirm it is harmless.

### (b) Aspect ratios and resolutions (3 s, 30 fps, end card, tone audio; `__exportVideoAt`)
| Ratio | 720p file | 1080p file | MAD vs production still, frames 20 / 80 (720p, 1080p) | Decode |
| --- | --- | --- | --- | --- |
| 9:16 | 720x1280, 90 frames, 343 KB | 1080x1920, 90 frames, 602 KB | 1.76 / 1.69, 1.33 / 1.39 | ok |
| 1:1 | 720x720, 225 KB | 1080x1080, 367 KB | 1.86 / 1.65, 1.14 / 1.41 | ok |
| 4:5 | 720x900, 262 KB | 1080x1350, 443 KB | 1.92 / 1.83, 1.24 / 1.40 | ok |
All six: video 3.000 s, audio 3.008 s (the 5 s tone is cut to the video length), 30 fps, 0 decode errors. Shorter side is exactly 720 or 1080 (scale 0.667 or 1). MAD is the mean absolute 8-bit difference between the decoded frame and a `captureCompositionFrame` still of the same frame (still resized by Lanczos to the MP4 size): H.264 quantisation, not layout, differs.

### (c) Real source video: sync, audio mix, ramps (8 s clip, 1080p, music 0.6 with fades and volume points, voiceover 0.8 at 3.0 to 5.5 s, ducking 0.3, video fade-in 0.5 s and fade-out 1 s)
- Audio/video sync, click cross-correlation (850 to 1150 Hz envelope vs the ideal 10 ms click train, sub-sample peak) against the decoded flash frames (16 flashes found in every file): audio click offset +0.01 ms (30 fps), +0.03 ms (24 fps), -0.04 ms (60 fps); video flash frame offset 0.0 ms in every file; skew 0.00 frame (limit +-1 frame = 33.3, 41.7, 16.7 ms). The source file itself measures 0.07 ms, so the analysis floor is under 0.1 ms.
- Trim and speed (30 fps, 6 s output): trim 2 s: audio offset -0.05 ms, 12 of 12 flashes at 0 ms; rate 1.25: -1.14 ms, 15 of 15; rate 0.75 with trim 1 s: +6.01 ms (0.18 frame), 9 of 9. Correlation falls to 0.87, 0.59, 0.52 because the clicks are resampled by the speed change.
- Audio length: 8.000 s for 8.000 s of video; 6.016 s for 6.000 s (AAC frame padding of 16 ms); decode ok.
- Mix vs `audioMix.ts` (`trackGainAt`, `duckGainAt`, `videoGainAt` evaluated per frame in the page, 100 ms Hann windows at the tone frequency, 1 kHz clicks notched out): music track max gain error 0.014 to 0.016, mean 0.002 to 0.003, level 0.996 to 0.997 of expected, correlation 0.9998, best time shift 0 ms (30, 24, 60 fps); voiceover max error 0.007 to 0.016, level 1.000 to 1.001, correlation 0.9999 to 1.0; the video's own sound (click amplitude against the source's, at 15 click times) max error 0.05 to 0.063 (the last click, inside the 1 s fade-out, is 0.5 expected and 0.5 measured). Ducking, fades and the music volume points are therefore in the file where the gain functions put them (ramp positions within one 10 ms step). With trim and speed the music error is 0.014 to 0.05, voiceover 0.011 to 0.039.
- Live Player vs the same gain curves (`harness/browsers/live-audio.mjs`: real click on Play, PulseAudio null sink recorded with parec, then analysed numerically; nobody listened). Plain `Player`: music rmse 0.0067 (max 0.039), correlation with the gain curve 0.9987, best clock shift +0.01 s, duck ramp midpoints 2.95 and 6.25 s (export identical: 2.95 and 6.25; expected 2.85 and 6.3), voiceover pip at -6 ms in the export. Production `PersonalizationPlayer` (`?product=1`, which uses `audioClockLeadFrames`): music rmse 0.0166 (max 0.125), correlation 0.9918, best shift +0.01 s; its fade-in starts audible about 0.2 s earlier than the export's (10% point at 0.05 s vs 0.25 s) and the first duck ramp midpoint is 3.05 s vs 2.95 s, so the live ramps are within about 0.1 s of the export but not identical. The export's own curve fit rmse is 0.0012 and 0.0056 for the same two runs. The earlier "ramps 0.1 s late" finding (slice browsers) is no longer present: the best shift is 10 ms.

### (d) Cancellation (1080p, 8 s source video, 240 frames, with the warm-up export first so one-time allocations are not counted)
Cancelled by `AbortSignal` at 40% progress, by `cancelActiveExport()` at 40%, by `AbortSignal` 1.5 s after the start (3% progress) and by `AbortSignal` at 90%: all four return `reason: 'cancelled'` ("Render cancelled."), `isExportActive()` is false 29 ms, 36 ms, immediately and 30 ms after the cancel; a full 720p export started the moment the cancelled call returned ran each time (ok, 11.1 to 12.8 s, 1.66 MB) and was never refused as busy; a final 1080p export after all of them decoded cleanly. Resources: JS heap 32 MB at start, 49 MB after the warm export, 47 to 50 MB after every cancel (forced GC), 44 MB at the end; browser process-tree RSS 869 MB at start, 1462 MB after the warm export, 1432 to 1506 MB after the cancels, 1515 MB at the end (no growth across 4 cancels + 4 further exports); CDP targets stay at 1 page (no worker, service worker or iframe target ever listed); DOM nodes 11 and 0 video/audio/canvas/iframe elements before and after. Memory does not fall back to the start value (the renderer's loaded modules and the page's caches stay), it stays level.

### (e) WebM and GIF (3 s, 16:9, end card, tone audio)
| Option | Result |
| --- | --- |
| `videoCodec: vp9`, 720p | webm, 1280x720, vp9 + opus, 90 frames, 3.02 s, 327 KB, decode ok, audio mean -21.2 dB (MP4: -21.1 dB), render 6.2 s |
| `videoCodec: vp8`, 720p | webm, vp8 + opus, 90 frames, 540 KB, decode ok, 26.2 s (software VP8 encode) |
| `gif: true` | 480x270, 38 frames at 12.5 fps (80 ms delay), 3.04 s (video 3.00 s), loop forever, 295 KB, 2.5 s; no audio, the result carries the warning "A GIF has no sound, so the audio was left out." |
| MP4 baseline, 720p | h264 + aac, 90 frames, 3.000 s / 3.008 s, 294 KB |
The GIF is 1.3% longer than the video because the GIF's delay unit is 10 ms and 12.5 fps is 8 ticks (documented limit of `gifExport`). `evidence/round9/vp9-f80.png` and `gif-f30.png` are decoded frames.

### Still not verified after Round 9
Safari, Firefox and WebKit for any of the above; a real GPU / hardware encoder; listening to the audio (everything is numeric); source clips with real human speech (the "speech-like" signal is a synthetic carrier); a source clip whose own frame rate differs from 30 fps (the 30 fps clip was exported at 24, 30 and 60 fps project rates, and only the 24, 25, 30 and 60 fps end-card cases use image sources); sources whose own audio is mono vs stereo; long projects (over 30 s), where memory growth would matter; cancelling during the library-animation second pass; a cancel followed by closing the tab.

## Codecs, containers, exact bitrate (slice codecs)

See `slice-codecs.md` and `evidence/codecs/` (capability matrix, export matrix decoded with ffprobe/ffmpeg, bitrate fidelity, alpha check over magenta, batch matrix).
