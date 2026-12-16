# Browser compatibility

Only Chromium 158 (headless, Linux, no GPU) was available. Firefox and Safari were NOT run; the rows for them say "not tested", not "works".

| Capability | Chromium 158 (headless, this container) | Firefox | Safari |
|---|---|---|---|
| `measureText` layout, explicit-row text drawing | verified | not tested | not tested |
| `Intl.Segmenter` (CJK/Thai breaks, grapheme split) | verified (CJK DOM check); falls back to whitespace/`Array.from` if absent | not tested | not tested |
| `direction: rtl` on text layers | verified | not tested | not tested |
| Web-renderer still export (PNG) | verified, 1080p and 720p, 4 shapes | not tested | not tested |
| WebCodecs `VideoEncoder` / `AudioEncoder` / `VideoDecoder` present | yes / yes / yes | not tested | not tested |
| MP4 H.264 + AAC export | verified: 1080p, 720p, 24/30/60 fps, 4 shapes, ffmpeg full decode | not tested | not tested |
| WebM VP9 + Opus export | verified (1080p and 720p), ffmpeg full decode | not tested | not tested |
| WebM VP8 + Opus export | verified (1080p) but slow: 11.1 s for a 2 s clip vs 2.6 s for VP9 | not tested | not tested |
| Encodable video per container (`getEncodableVideoCodecs`) | mp4: h264, vp8, vp9, av1; webm: vp8, vp9, av1; mkv/mov: h264, vp8, vp9, av1 | not tested | not tested |
| Encodable audio per container | mp4: aac, opus, mp3, pcm, flac; webm: opus | not tested | not tested |
| `MediaRecorder.isTypeSupported` mp4/avc1, webm/vp9, vp8, av1 | true, true, true, true | not tested | not tested |
| Missing-encoder message (simulated by deleting `VideoEncoder`) | "This browser cannot encode video right now ..." returned in 66 ms, nothing rendered | not tested | not tested |
| Missing audio encoder (simulated) | MP4 still produced with AAC (renderer's own encoder) | not tested | not tested |
| Cancel mid-render releases the renderer | verified: slot free in 32 ms, next render ok | not tested | not tested |
| `performance.memory` (heap numbers in PERFORMANCE_REPORT) | available (precise-memory flag) | not available in Firefox/Safari | not available |
| `cross-origin isolated` (SharedArrayBuffer) | no (`crossOriginIsolated: false`); the export does not need it | not tested | not tested |
| One blob URL leaked per render | yes (mediabunny AAC worker, third-party) | not tested | not tested |
| Animated GIF export (`renderFramesOnWeb` + `gifenc`, canvas frames) | verified by decode (480x270, 75 frames, 6.000 s); UI not clicked | not tested | not tested |
| `ImageDecoder` (WebCodecs) for animated WebP/GIF frames (`ExactAnimatedImage`) | verified (red/blue/green timeline matches in a decoded MP4); falls back to Remotion `AnimatedImage` when absent | not tested (if `ImageDecoder` is missing the fallback keeps the half-length frame defect of Remotion's `AnimatedImage`; the fallback itself was not run in another browser) | not tested |
| `OffscreenCanvas` 2D in the library-animation runner | works for 145 of 147 items; camcorder-hud fails (zero-size OffscreenCanvas) | not tested | not tested |
| `AudioContext.decodeAudioData` for the cut-list waveform strip | verified (waveform drawn in 427 of 427 columns) | not tested | not tested |
| In-browser background removal (`@bg0/browser`, ONNX wasm, no WebGPU) | verified (wasm provider, model through the proxy) | not tested | not tested |
| SVG `<text>` stroke (true text outline) drawn by the web renderer | verified (preview vs export MAD 0.13-0.34) | not tested | not tested |

Every Firefox and Safari cell above is "not tested": neither browser is installed in this container, so no claim is made about them (CERT-004 BLOCKED).

Claims in the product's own error text ("Firefox for WebM/VP9", "Safari for MP4/H.264") come from `finalOutput.ts` and were not independently verified here.

## Firefox and WebKit re-check (journey slice)

`ls /opt/pw-browsers` lists only `chromium`, `chromium-1243`, `chromium_headless_shell`, `chromium_headless_shell-1243`, `ffmpeg-1011`, `headless_shell_as_downloaded` and `network-process-on-tmp.sh`. There is no Firefox and no WebKit build, so the compatibility smoke (export a still, export an MP4) was NOT run in either of them and the Firefox/Safari columns above stay "not tested". Nothing about those browsers is claimed. The smoke to run when the browsers exist: `npx playwright install firefox webkit`, then point `harness/journey/expres.mjs` (MP4 at 720p/1080p) and `harness/biz/biz.mjs` (export still) at the browser by changing the `chromium` import to `firefox` / `webkit`.
