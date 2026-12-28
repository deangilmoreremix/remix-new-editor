# Slice `browsers`: Firefox, WebKit and audible playback

## What was done
1. **Firefox ran for real.** Firefox 162.0.1 (Mozilla Team PPA `.deb`, key verified against the signed `InRelease`) driven by geckodriver over WebDriver. Preview, text layout, WebCodecs, `canRenderMediaOnWeb`, a real MP4 export (decoded with ffmpeg), PNG still, Lottie still and fonts all ran. Results: `BROWSER_COMPATIBILITY_MATRIX.md`, evidence `evidence/browsers/firefox/`.
2. **WebKit ran for real, as WebKitGTK 2.52.6 on Linux (not Safari).** Same checklist via WebKitWebDriver under Xvfb, twice: as shipped, and with `--features=+AllowWebGLInWorkers`. Evidence `evidence/browsers/webkit-default-nowebgl/` and `webkit-webgl/`.
3. **Compatibility message** (`preview`-independent, in `webExport.ts` + new `browserCompat.ts`): the export settings no longer show MP4/WebM as available when the renderer reports no WebGL/WebCodecs; both formats are disabled with a sentence naming the browser, and `exportPersonalizedVideo` returns the same sentence. No server fallback. Unit tests: `__tests__/browserCompat.test.ts` (9 tests incl. a mocked renderer with encoders but no WebGL) and a panel test in `guided/__tests__/exportSettingsAndAdvancedRender.test.tsx`. The old unverified wording "Firefox for WebM/VP9, Safari for MP4/H.264" in `finalOutput.ts` was replaced.
4. **Audible playback captured and analysed** (Chromium 158 headed in Xvfb, PulseAudio null sink, `parec`): live Player vs the product gain curve vs the exported MP4, plus the same export decoded from Firefox and WebKitGTK. This found and fixed a bug (below).

## Bug found by the audio run, fixed
`<Audio loop>` from `@remotion/media` calls the `volume` callback with the frame inside the current loop pass unless `loopVolumeCurveBehavior="extend"` (verified in `frameForVolumeProp`, `node_modules/@remotion/media/dist/esm/index.mjs`). The product passed `loop` without it, so on a looped track the fade-in, volume points and ducking restarted at every repeat, in the live Player AND in the export (the earlier audio slice only measured loop with no fades). Before the fix: music vs the gain curve correlation 0.18 (live) / 0.12 (export), max error 0.39 of 0.40 full scale; ducked-section level 0.18 vs 0.12 expected, and a spurious fade-in at 4.0 s and 8.0 s (`evidence/browsers/live-audio-before-loopfix/`). Fix: one prop in `PersonalizationComposition.tsx`; test `preview/__tests__/loopVolumeCurve.test.tsx`.

## Audio results after the fix (`evidence/browsers/live-audio/analysis.json`, driver `harness/browsers/live-audio.mjs`, analysis `analyze-live-audio.py`)
Project: 10 s, music (4 s file: 1000 Hz then 1500 Hz, so each loop pass is identifiable; volume 0.8, fade-in 1.5 s, fade-out 1.5 s, loop) + voiceover at 3.0 s (3 s speech-like 400 Hz carrier AM 4 Hz, fade-out 0.3 s, starts with a 2 kHz sync pip) + ducking (level 0.3, attack 0.3 s, release 0.6 s). The live Player was started by a real mouse click on its Play button (no autoplay flag). Amplitudes: Goertzel on 0.1 s windows.

| Measure | Expected | Live Player (recorded from the sink) | Exported MP4 |
|---|---|---|---|
| Music level vs the product gain curve, 98 windows: max error / RMSE / correlation (full scale 0.4) | - | 0.167 / 0.026 / 0.980 | 0.021 / 0.0056 / 0.9991 |
| Plateau amplitude 2.0-2.5 s | 0.400 | 0.400 | 0.400 |
| Ducked amplitude 3.2-5.8 s (depth) | 0.120 (0.30) | 0.120 (0.300) | 0.120 (0.300) |
| Recovery 6.8-7.8 s vs pre-duck | 1.00 | 1.000 | 1.000 |
| Music first >0.01 amplitude | 66.7 ms | 58 ms | 66 ms |
| Loop tone switches (1000/1500 Hz) | 2, 4, 6, 8 s | 4.0, 6.0, 8.0 (1.9 at the 2 s edge) | 2.0, 4.0, 6.0, 8.0 |
| Fade-in 10% to 90% of 0.4 | 0.15 to 1.35 s | 0.15 to 1.45 s | 0.25 to 1.45 s |
| Duck ramp down / up mid points | 2.85 / 6.3 s | 2.95 / 6.35 s | 2.95 / 6.25 s |
| Silence before the click and after the end | 0 | RMS 0.000 / 0.000 | - |

Honest reading of the live column: the live Player follows the curve (plateau, ducking depth and recovery exact, loop passes right) but its gain ramps arrive about 0.1 s (3 frames) late, which is where the 0.167 maximum error comes from (release ramp at 6.25 s: 0.169 measured vs 0.237 expected; fade-out at 8.75 s: 0.367 vs 0.333; the voiceover fade-out starts about 0.1 s late). Cause not investigated (likely per-frame volume updates against audio scheduled ahead). The 400 Hz voiceover metric has window-phase ripple (a 0.25 s window on a 4 Hz amplitude modulation); use the plateau mean: live 0.270, export 0.258, expected 0.275.

Same export decoded from the other engines (`evidence/browsers/audio-export-firefox/`, `audio-export-webkit/`): Firefox max error 0.021, RMSE 0.0056, correlation 0.9991 (identical to Chromium); WebKitGTK (with the WebGL flag) max 0.022, RMSE 0.0058, correlation 0.9990, but the whole audio is 48 ms late (voiceover pip at 3.048 s) and ffmpeg reports 84 non-monotonic-dts warnings on the AAC stream.
Note: loudness conversion in the analysis uses a plain channel average (ffmpeg's default stereo-to-mono downmix adds 3 dB and made the first pass read 1.41 times too loud; that was the analysis, not the product).

## Proposed matrix row changes (not edited; `matrix-rows.json` / `REMOTION_FEATURE_MATRIX.*` belong to the coordinator)
* **CERT-004 "Safari and Firefox export"**: BLOCKED -> split. Firefox 162.0.1: **EXPORT_VERIFIED** (MP4 H.264+AAC decoded 5.013 s, audio curve matches; evidence `evidence/browsers/firefox/export.mp4`, `audio-export-firefox/`; limits: headed Xvfb with software GL only, 61.8 s for a 5 s 1080p clip, limited-range colour about 25/255 off in saturated areas). WebKit: **BROWSER_VERIFIED for WebKitGTK 2.52.6 only** (with `AllowWebGLInWorkers`; blocked with a clear message without it); Safari itself remains NOT verified and must stay stated as such.
* **EXP-007 "Encoder capability detection and missing-encoder messages"**: add "WebGL-on-OffscreenCanvas and WebCodecs environment issues are now shown in the export settings and the render error (browserCompat.ts), seen in real Firefox -headless and WebKitGTK default"; the earlier remaining-limitation "missing encoders only simulated" still applies to encoders.
* **Audio rows** (audio-verification / loop, volume points, ducking): note the loop volume-curve bug and its fix; loop + fade + duck now measured in live playback and export.
* **INV-002 / remainingLimitations in matrix-rows.json lines about "Firefox for WebM/VP9" wording**: the wording was replaced in `finalOutput.ts`; Firefox 162 encodes MP4 H.264.
* **BLOCKERS.md / BROWSER_RENDERER_COMPAT.md**: "Firefox and WebKit not run at all" is outdated; they ran (one project, 16:9) as described in `BROWSER_COMPATIBILITY_MATRIX.md`. 9:16/1:1, WebM, GIF, the WebKit `ImageDecoder`-absent fallback and the typography suites are still not run in them.

## NOT done
* Safari (macOS/iOS), Firefox/Edge on other platforms, any real GPU.
* Typography harness suites, GIF export, WebM export and the `ImageDecoder` fallback in Firefox/WebKit.
* Live (preview) playback audio in Firefox and WebKit (only their exports were analysed). Nobody listened to the audio; the evidence is a recording of a virtual sink analysed numerically.
* Root cause of the ~0.1 s live ramp lag and of WebKitGTK's AAC timestamp irregularity (a third-party/engine behaviour, reported, not fixed).
* Install side effects in this sandbox only (apt: firefox, firefox-geckodriver, webkit2gtk-driver, pulseaudio, gstreamer plugins; apt cache cleaned). Nothing was added to the repo's dependencies; `selenium-webdriver` lives in a scratch directory.
