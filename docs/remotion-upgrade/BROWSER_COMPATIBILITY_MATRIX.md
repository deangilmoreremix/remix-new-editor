# Browser compatibility

Three engines were run for real in this container (Ubuntu 24.04, 4 vCPU, no GPU), all against the same Vite harness (`harness/vite.config.mjs`, the production `PersonalizationComposition`, the production `exportPersonalizedVideo`, `@remotion/web-renderer` 4.0.540):

| Engine | Version | How it was run |
|---|---|---|
| Chromium | 158.0.8127.88 (Playwright build, `/opt/pw-browsers/chromium`) | headless, Playwright (`harness/browsers/run-browser.mjs chromium`) |
| Firefox | 162.0.1, a real `.deb` from the Mozilla Team PPA (the Ubuntu `firefox` package is a snap and was not used). The PPA key `0AB215679C571D1C8325275B9BDB3D89CE49EC21` was fetched from keyserver.ubuntu.com and checked against the PPA's signed `InRelease` with `gpgv` ("Good signature from Launchpad PPA for Mozilla Team"); the apt source uses `signed-by=`, nothing was installed with `[trusted=yes]` | WebDriver (geckodriver from the PPA package `firefox-geckodriver`), headed inside Xvfb so Mesa llvmpipe gives WebGL (see "Firefox headless" below) |
| **WebKitGTK 2.52.6** (MiniBrowser from Ubuntu `webkit2gtk-driver` / `libwebkit2gtk-4.1-0`) | 2.52.6 | WebKitWebDriver under Xvfb. **This is the WebKit engine as built for GTK on Linux. It is NOT Safari on macOS or iOS.** Its user agent says `Version/60.5 Safari/605.1.15` (a synthetic value). Anything below called "WebKit" is a result for WebKitGTK; no claim is made that Safari behaves the same. |

Driver: `harness/browsers/driver.mjs` (needs `selenium-webdriver`, installed in a scratch directory, not added to the repo), `run-browser.mjs` (per-feature run, writes `report.json`), probe page `harness/browsers.html` + `browsers.tsx`. Evidence: `evidence/browsers/<browser>/` (`report.json`, `probe.json`, `layoutcmp.json`, `still.png`, `lottie-*.png`, `player-preview.png`, `export.mp4`).

## Results per browser and feature (same 5 s, 1080p, 30 fps, 150-frame project in all three)

| Capability | Chromium 158 | Firefox 162.0.1 (headed, Xvfb, software GL) | WebKitGTK 2.52.6 default | WebKitGTK 2.52.6 with `--features=+AllowWebGLInWorkers` |
|---|---|---|---|---|
| Remotion `Player` preview of the production composition (text and images drawn) | works | works (text + 2 images in the stage, screenshot saved) | works | works |
| Text layout: `layoutText` widest-line width vs Chromium, 21 strings (Latin, CJK, Thai, Arabic, Hebrew, mixed RTL, emoji), system Inter + fallbacks | baseline | max difference **13.6 px** (zh, ja, 635 vs 648.6: a CJK fallback font difference); every Latin/other string within 0.4 px; line breaks identical in 21 of 21 | max difference **22.0 px** (Arabic 703.1 vs 681.1); ko 10.4, mixed-rtl 10.0, he 7.5, url 5.5, Latin 0.5 to 2.5 px; line breaks identical in 21 of 21 | same numbers as default (layout does not depend on the flag) |
| `Intl.Segmenter`, `OffscreenCanvas`, `FontFace`, `AudioContext`, `CompressionStream`, Worker | present | present | present | present |
| `ImageDecoder` (animated WebP/GIF in `ExactAnimatedImage`) | yes | yes | **no** (the product falls back to Remotion `AnimatedImage`; that fallback was not run here) | no |
| WebCodecs `VideoEncoder` config support h264 / h264-high / vp8 / vp9 / av1 | all true | all true | all true | all true |
| WebCodecs `AudioEncoder` aac / opus | false / true | false / true (the renderer's own encoder still produces AAC) | true / true | true / true |
| `VideoDecoder` h264 / vp9 | true / true | true / true | true / true | true / true |
| `MediaRecorder.isTypeSupported` mp4-avc1 / webm-vp9 / vp8 / av1 | true / true / true / true | false / false / true / false | true / false / false / false | same |
| `getEncodableVideoCodecs` mp4 / webm | h264 vp8 vp9 av1 / vp8 vp9 av1 | h264 vp8 vp9 av1 / vp8 vp9 av1 | h264 h265 vp8 vp9 av1 / vp8 vp9 av1 | same |
| `getEncodableAudioCodecs` mp4 / webm | aac opus mp3 pcm flac / opus | aac opus mp3 vorbis pcm flac / opus vorbis | aac opus mp3 vorbis pcm flac / opus vorbis | same |
| `canRenderMediaOnWeb` (mp4 h264 + aac, mp4 muted, webm vp9 + opus, webm vp8 + opus) | canRender true (4 of 4) | **true (4 of 4)**; **false (4 of 4, issue `webgl-unsupported`) when Firefox runs `-headless` without GL** | **false (4 of 4, issue `webgl-unsupported`)**: `OffscreenCanvas.getContext('webgl'/'webgl2')` returns null although a page `<canvas>` has WebGL (renderer string "Apple GPU") | **true** |
| Real MP4 export (`exportPersonalizedVideo`, H.264 + AAC), decoded with ffprobe/ffmpeg | works: 8.5 s, 313 KB, 1920x1080, 150 frames, 5.013 s, full decode, 0 warnings | works: **61.8 s**, 264 KB, 1920x1080, 150 frames, 5.013 s, full decode, 0 warnings | **blocked** with a clear message (below), nothing rendered | works: 29.0 s, 370 KB, 1920x1080, 150 frames, 5.05 s, full decode but **84 ffmpeg warnings** ("non monotonically increasing dts" on the AAC stream: WebKitGTK's AudioEncoder yields repeated timestamps) |
| Still PNG export (`captureCompositionFrame`), 1920x1080, mean abs RGB difference vs Chromium (0..255) | baseline | 0.598 | 0.849 (the still path does not call `canRenderMediaOnWeb`, so it works without the flag) | 0.849 |
| Lottie (spinning square) in the export-path still, MAD vs Chromium | baseline | 0.192 | 0.401 | 0.401 |
| Decoded MP4 frame at 1.5 s, MAD vs Chromium MP4 | baseline | 5.565: Firefox writes limited-range (`yuv420p`, tv, bt709) where Chromium writes full range (`yuvj420p`, pc); red square (100,100) decodes to (225,19,0) vs Chromium (209,0,1); about 25 of 255 per channel in saturated areas | blocked | 1.981; Constrained Baseline H.264; red (207,0,0) |
| Audio in the exported MP4 (live-audio project: loop + fades + volume + ducking + voiceover) vs the product gain curve | max error 0.021 of 0.4 full scale, RMSE 0.0056, correlation 0.9991 | max 0.021, RMSE 0.0056, correlation 0.9991, voiceover onset 6 ms early (same as Chromium) | blocked | max 0.022, RMSE 0.0058, correlation 0.9990, **voiceover onset 48 ms late** (AAC priming/timestamps) |
| Font loading (`document.fonts.load('800 40px Inter')`, status "loaded", system Inter 800) | works | works | works | works |
| Missing-capability message | (simulated in an earlier slice) | shown for `-headless` (below) | shown (below) | n/a |
| Typography harness assertions (`typo.mjs`, `ml.html`, outline probes), GIF export UI, in-browser background removal, `performance.memory` | verified in earlier slices | **not run** | **not run** | **not run** |

Chromium-only rows from earlier slices (kept as they were; they are Chromium 158 results, not re-run in the other engines):

| Capability | Chromium 158 (headless, this container) |
|---|---|
| `measureText` layout, explicit-row text drawing | verified |
| `Intl.Segmenter` (CJK/Thai breaks, grapheme split) | verified (CJK DOM check); falls back to whitespace/`Array.from` if absent |
| `direction: rtl` on text layers | verified |
| Web-renderer still export (PNG) | verified, 1080p and 720p, 4 shapes |
| WebCodecs `VideoEncoder` / `AudioEncoder` / `VideoDecoder` present | yes / yes / yes |
| MP4 H.264 + AAC export | verified: 1080p, 720p, 24/30/60 fps, 4 shapes, ffmpeg full decode |
| WebM VP9 + Opus export | verified (1080p and 720p), ffmpeg full decode |
| WebM VP8 + Opus export | verified (1080p) but slow: 11.1 s for a 2 s clip vs 2.6 s for VP9 |
| Encodable video per container (`getEncodableVideoCodecs`) | mp4: h264, vp8, vp9, av1; webm: vp8, vp9, av1; mkv/mov: h264, vp8, vp9, av1 |
| Encodable audio per container | mp4: aac, opus, mp3, pcm, flac; webm: opus |
| `MediaRecorder.isTypeSupported` mp4/avc1, webm/vp9, vp8, av1 | true, true, true, true |
| Missing-encoder message (simulated by deleting `VideoEncoder`) | "This browser cannot encode video right now ..." returned in 66 ms, nothing rendered |
| Missing audio encoder (simulated) | MP4 still produced with AAC (renderer's own encoder) |
| Cancel mid-render releases the renderer | verified: slot free in 32 ms, next render ok |
| `performance.memory` (heap numbers in PERFORMANCE_REPORT) | available (precise-memory flag) |
| `cross-origin isolated` (SharedArrayBuffer) | no (`crossOriginIsolated: false`); the export does not need it |
| One blob URL leaked per render | yes (mediabunny AAC worker, third-party) |
| Animated GIF export (`renderFramesOnWeb` + `gifenc`, canvas frames) | verified by decode (480x270, 75 frames, 6.000 s); UI not clicked |
| `ImageDecoder` (WebCodecs) for animated WebP/GIF frames (`ExactAnimatedImage`) | verified (red/blue/green timeline matches in a decoded MP4); falls back to Remotion `AnimatedImage` when absent |
| `OffscreenCanvas` 2D in the library-animation runner | works for 145 of 147 items; camcorder-hud fails (zero-size OffscreenCanvas) |
| `AudioContext.decodeAudioData` for the cut-list waveform strip | verified (waveform drawn in 427 of 427 columns) |
| In-browser background removal (`@bg0/browser`, ONNX wasm, no WebGPU) | verified (wasm provider, model through the proxy) |
| SVG `<text>` stroke (true text outline) drawn by the web renderer | verified (preview vs export MAD 0.13-0.34) |

## Firefox headless and WebKitGTK default: what the product now says

`canRenderMediaOnWeb` needs WebGL on an `OffscreenCanvas` (`checkWebGLSupport` in `@remotion/web-renderer`). Two environments here have the encoders but not that, and the product used to show green "MP4 / WebM available" in the export settings and then fail at render time with the renderer's raw text "WebGL is not supported. 3D CSS transforms will fail.".

* Firefox 162 with `-headless` (no display, so no GL context): `OffscreenCanvas` WebGL null. The same Firefox headed under Xvfb gets Mesa llvmpipe WebGL and exports fine. (`MOZ_WEBRENDER=0` and `webgl.force-enabled` were not needed once headed.)
* WebKitGTK 2.52.6 default: page-canvas WebGL works but `OffscreenCanvas` WebGL does not. Starting MiniBrowser with `--features=+AllowWebGLInWorkers` (the feature is listed as "stable", default off in this GTK build) makes it work. Whether macOS/iOS Safari ships that feature enabled was **not verified** (no Safari here).

Change made (`browserCompat.ts`, `webExport.ts`): `probeWebExportSupport()` now also asks `canRenderMediaOnWeb` for the profile it would use and, on an environment issue (`webgl-unsupported`, `webcodecs-unavailable`), marks both formats unavailable and returns `environment.message`, which the Export settings panel already shows in red. `exportPersonalizedVideo` returns the same sentence as its error. Nothing falls back to server rendering and the sentence says so. Real output in the two browsers (from `evidence/browsers/webkit-default-nowebgl/probe.json` and `firefox-headless-nogl/probe.json`):

> Safari cannot export video in the page: WebGL on an OffscreenCanvas is not available here (an older Safari, a WebKitGTK build, Lockdown Mode or a disabled setting), and the export draws 3D transforms with it. The video is not rendered on a server instead. Try a recent Chrome or Edge on a computer (or update Safari), or open this project there.

> Firefox cannot export video in the page: WebGL is not available here (hardware acceleration is off, the graphics driver is blocklisted, or Firefox runs without a GPU or software GL), and the export draws 3D transforms with it. The video is not rendered on a server instead. Try a recent Chrome or Edge, or open this project there.

Known imprecision: the message names the browser from its user agent, so WebKitGTK is reported as "Safari". The old `webRenderUnsupportedMessage` claim "Firefox for WebM/VP9, Safari for MP4/H.264" was wrong for Firefox 162 (it encodes H.264 MP4 too) and was replaced by "verified in current Chrome and Firefox".

## Live audible playback (Chromium 158, headed in Xvfb, PulseAudio null sink)

See `slice-browsers.md` and `evidence/browsers/live-audio/analysis.json`. Summary: the live Player was started with a real mouse click, its sound was recorded from the null sink monitor with `parec` (48 kHz stereo), and compared with the product's own per-frame gain curve and with the exported MP4 of the same settings. This found and fixed a real bug: looped tracks restarted their fade, volume points and ducking on every loop pass (preview and export).

## Chromium 158: wider export checks (Round 9, see EXPORT_VERIFICATION.md)
Chromium only. End-card logo delay at 24/25/30/60 fps; 9:16, 1:1, 4:5 at 720p and 1080p; a real source clip with click-track A/V sync (0.0 ms offset, 0.0 frame skew at 24, 30, 60 fps; trim and speed within 6 ms), the audio mix within 0.016 of the `audioMix.ts` gain curves; four cancellations (no leftover target, heap and RSS level, next export not refused); WebM (vp9, vp8) and GIF each decoded. Firefox, WebKitGTK and Safari were not re-run for these.

## Re-run with the Round 10 to 14 code (final36, 16:9 and 9:16)

Same 5 s project (product-showcase layout, headline / offer / CTA, music + a voice-over with a 2 kHz sync pip at 1.000 s), still PNG at frame 45 and MP4 export per aspect, compared with Chromium 158 by `harness/browsers/export-compare.mjs` + `final36-compare.py`. Text = connected components of the white text fill, matched by nearest centroid (43 glyphs in every picture), offsets in px at full resolution. Evidence `evidence/final36/browsers/` (`compare.json`, per-engine `report.json`, 16:9 stills).

| | Chromium 158 | Firefox 162.0.1 (headed, Xvfb, software GL) | WebKitGTK 2.52.6 |
|---|---|---|---|
| Still PNG (export path) | 1920x1080, 1080x1920 | both render | 1920x1080 and 1080x1920 render |
| MP4 export 16:9 | 16.0 s | works, 74.9 s, 150 frames, full decode | **not rendered** (see below) |
| MP4 export 9:16 | 19.1 s | works, 57.7 s, 150 frames, full decode | **not run** (the page was dead after the 16:9 failure; the still was taken in a second session) |
| Text position vs Chromium, still 16:9 | - | mean (dx, dy) = (0.03, 0.59) px, median 0.91, max 1.12 | mean (-1.85, -0.35), median 1.91, **max 4.03** |
| Text position vs Chromium, still 9:16 | - | (0.03, 0.39), median 0.13, max 1.50 | (0.13, -0.02), median 1.06, max 2.08 |
| Text position vs Chromium, decoded video frame at 1.5 s | - | 16:9 (0.01, 0.62), max 1.09; 9:16 (0.04, 0.40), max 1.50 | - |
| Colour, still, mean signed RGB / mean abs vs Chromium | - | 16:9 (-0.01, -0.03, 0.01) / 0.59; 9:16 (-0.17, -0.11, -0.05) / 0.68 | 16:9 (0.19, 0.16, 0.22) / 1.17; 9:16 (0.23, 0.18, 0.20) / 1.32 |
| Colour, decoded video frame, mean signed RGB / mean abs | - | 16:9 (-0.01, -2.04, -0.76) / 5.63; 9:16 (-2.22, -5.34, -1.16) / 4.99 | - |
| Audio offset vs Chromium (2 kHz pip onset, music onset) | pip 0.9985 s, music 1 kHz 0.2656 s | 0.0 ms, 0.0 ms (both aspects) | - |
| Container tags | H.264 High, `yuvj420p`, range `pc`, transfer `iec61966-2-1` | H.264 High, `yuv420p`, range `tv`, transfer `bt709` | - |

* Firefox: the video frames differ from Chromium's by a few levels in colour (mean abs 5 to 5.6 of 255, green down by 2 to 5) while its stills match Chromium within 0.7; the two engines tag the MP4 differently (full range sRGB transfer vs limited range BT.709). Not investigated further. Firefox headless (no display) still refuses to export (`WebGL is not available`, the message the product shows); the run above is headed under Xvfb.
* WebKitGTK in THIS container: Mesa llvmpipe crashes the WebProcess on any page (kernel log: `llvmpipe ... trap invalid opcode`, the JIT emits an instruction this VM's CPU does not execute; `LP_NATIVE_VECTOR_WIDTH=128` did not help). With `GALLIUM_DRIVER=softpipe` (no JIT) the pages load and the stills render, and the 16:9 export call ended with `Callback was not called before the unload event` (the page went away; nothing was encoded, no mp4 was written). So WebKit's text and colour are measured from stills only, its export and audio are NOT re-verified here (the earlier slice measured the WebKitGTK export, audio 48 ms late, in a container whose llvmpipe worked). Playwright's own WebKit/Firefox builds could not be downloaded (cdn.playwright.dev refused by the sandbox proxy); Safari on macOS/iOS is not available.
* Everything above is software rendering; the timing numbers say nothing about a GPU.

## Re-run for the features added since: Firefox 162.0.1 vs Chromium 158 (final54)

Same production export (`exportPersonalizedVideo`, MP4 H.264, 90 frames at 30 fps except where noted) of the SAME input in both engines, one frame decoded with ffmpeg from each file (t = 2.0 or 2.5 s; shapes at their own frame; transparent WebM at 1.5 s), compared by `harness/browsers/compare54.py`. Firefox 162.0.1 headed under Xvfb (software GL), Chromium 158.0.8127.88 headless, the same vite harness, this container's fonts (no web fonts reachable). Evidence `evidence/final54/firefox/` (`compare-firefox-vs-chromium.txt`, `compare.json`, `export-reports.json`, four side-by-side JPEGs). 22 MP4 cases and one WebM: all 23 exports finished in Firefox, none failed.

**Colour offset.** Firefox writes the MP4 limited range BT.709 (`yuv420p`, tv, bt709, bt709) and Chromium full range (`yuvj420p`, pc); ffmpeg decodes each by its own tags. Mean signed difference Firefox minus Chromium over the 22 frames: R -0.99, G -1.13, B -1.18 levels (per frame between -8.8 and +5.5 on a channel); mean absolute difference of the whole frame 1.0 to 6.7 on the cases whose layout matches. Because of this offset the comparison does not use raw hot pixels: it prints the per-channel linear map, edge agreement of a Sobel edge map (luma, threshold 48) at 1 px and 3 px tolerance, and white glyph centroid offsets (white stays above 200 in both ranges).

| Feature (case) | Result Firefox vs Chromium |
|---|---|
| Long business name, business-introduction, 9:16 and 16:9 | edges 0.32 % / 0.09 % apart (1 px), 0.01 % / 0.00 % at 3 px; 184 of 184 glyphs matched, mean offset (0.09, 0.70) and (0.19, 0.96) px, max 1.48 / 1.58 px |
| Text background (rounded box), magenta, 16:9 / 9:16 / 1:1 | edges 0.12 % / 1.00 % / 0.98 % (1 px), 0.02 % / 0.05 % / 0.31 % (3 px); 93 of 93 glyphs, max 0.79 / 1.44 / 1.17 px |
| Text background, left aligned, blue, 5 lines | edges 0.15 %, 121 of 121 glyphs, max 1.50 px |
| Text background, Hebrew, 3 lines | **differs**: edges 42.6 % at 1 px, 15.6 % at 3 px, glyph offsets up to 10.4 px (cause below) |
| Justified paragraph with paragraph spacing, 16:9 | edges 0.01 %, 121 of 121 glyphs, max 1.46 px |
| Justified paragraph with paragraph spacing, 9:16 | **differs**: a different line break (cause below) |
| Shapes grid (17 kinds), badges, charts, masked video layers, 16:9 and 9:16 | edges 1.3 / 4.0 / 2.5 / 5.6 % at 16:9 and 1.5 / 1.7 / 1.7 / 2.0 % at 9:16 (1 px; 0.8 to 5.3 % at 3 px); grid and mask glyphs 8 to 10 of 8 to 10 with offsets <= 1.15 px; no shape missing or moved. Chart and badge label glyphs: 127 vs 128 and 137 vs 136 components (a label glyph split or joined by the colour shift), centroid max 59 to 294 px is that mismatched pair, not a displacement |
| Japanese captions + overlay, 16:9 / 9:16 | **differs**: a different line break (cause below) |
| Arabic and Hebrew captions + overlay, 16:9 | **differs**: another font and size (cause below) |
| Transparent WebM (VP9 with alpha) | exports in Firefox (alpha_mode=1); decoded alpha: 58.3 % fully transparent, 16.35 % opaque against 58.2 % / 16.23 % in Chromium; text glyphs matched 43 of 43, max 1.2 px |

Firefox-only differences and their causes (measured, not fixed):

* **Japanese line breaks.** `Intl.Segmenter('ja', { granularity: 'word' })` splits `プロのハウスクリーニングサービス` as `プロ|の|ハウス|クリーニング|サービス` in Chromium and `プロ|の|ハウスクリーニングサービス` in Firefox (and `お住まい` as one word in Firefox, `住まい` in Chromium; `ます` vs `しま|す`), so the layout engine has different break opportunities: the headline wraps `プロのハウス / クリーニングサービス` in Chromium and `プロの / ハウスクリーニングサービス` in Firefox. Arabic and Hebrew segment identically. Both engines lay out and draw with their own segmentation in preview and export, so a Firefox user sees the same break in both. A difference of the browser's dictionary, not of our code.
* **Arabic / Hebrew fallback font.** The product's font stack has no Arabic or Hebrew face that this container has, so each engine takes a system fallback. Width of `نحن ننظف منزلك` at 54 px 800 with the product's Arabic stack (`'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, Inter, sans-serif`): 383.1 px in Chromium and 450.3 px in Firefox; with `'DejaVu Sans'` named explicitly 464.25 and 464.30 (the same). Hebrew stack: 524.4 vs 535.2. So the two engines pick different fonts here and the layout engine (which measures with whatever the engine picks) wraps and sizes differently. On a machine with Noto / Segoe fonts the two engines resolve the same named family; not measured here.
* **A line-break tie in balanced wrapping.** `for every home and` is 516.586 px wide in Chromium and 516.600 px in Firefox (Firefox quantises widths to 1/60 px); the balanced wrap (`textLayout.ts`, bisection to 0.5 px, fit test `<= box + 0.01`) lands within that 0.014 px at 9:16 54 px, so Chromium keeps `and` on the line and Firefox moves it down. Measured widths otherwise agree to 0.01 to 0.02 px. No code change: any measured wrap has such ties.

Not run: Firefox preview-vs-export agreement for those three cases (both are laid out by the same engine, so the break is expected to match; not measured), audio, 1:1 and 4:5 of the shapes and captions, GIF, WebP, WebKit. Firefox export times in this run: 2.6 to 4.2 s (shape clips), 7.6 and 10.5 s (Japanese captions), 165 and 178 s (Arabic, Hebrew captions), 281 and 333 s (justified), 54 to 449 s (the other text cases) against 4 to 24 s in Chromium, on a machine shared with other jobs and with several Firefox instances running at once: not a performance statement and the cause of the slow text cases was not found.

## Not run, and why

* Safari on macOS or iOS: no Apple hardware or Safari build here. WebKitGTK is the closest engine available and is not the same product.
* Firefox on Windows/macOS/Android, Edge, mobile browsers.
* Real GPU rendering: all three engines used software rendering (Chromium SwiftShader, Firefox/WebKit Mesa llvmpipe). The Firefox export took 7 times as long as Chromium's here; that is not a statement about Firefox on a GPU.
* The Firefox and WebKit runs used one project (product-showcase layout, 16:9). 9:16 and 1:1, WebM export, GIF, animated-WebP fallback in WebKit and the typography/multilingual assertion suites were not run in them.
* Listening by ear: audio was captured from a virtual sink and analysed numerically; nobody listened to it.
