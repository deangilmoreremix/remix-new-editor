# Timeline and rendering evidence (Agent H)

Real Chromium runs (Playwright, `tests/e2e/smart-speech-timeline-rendering.spec.js` and `tests/e2e/smart-speech-modal-rendering.spec.js`), Vite dev server, no paid host (see `network-hosts.json`). Every number below was read back from the exported file with ffprobe / ffmpeg silencedetect. The run log is `run.log`; the Timeline Editor run passed in 4.5 min, the modal run in 2.1 min.

## What was driven

| Row | Result in the real browser |
| --- | --- |
| 720p / 1080p / 4K | Timeline Editor: 9:16 draft 720x1280, 1080p `hd-1080p` h264 1920x1080 at 30 fps, 4K h264 3840x2160 at 24 fps with aac (5.5 MB). Modal: 720p 9:16 (720x1280, 25 fps). This Chromium reports H.264 and VP9 for all three sizes (`capabilities.json`), so no preset was disabled. |
| 16:9, 9:16, 1:1, custom | 1280x720, 720x1280, 720x720 (`square-1x1.mp4`), custom 640x360 at 25 fps (`custom-640x360-25fps.mp4`). Custom size 8 shows an error and disables Render. |
| Frame rates | 24/25/30 verified in exported files (r_frame_rate); 50 and 60 are offered by the select, probed per size, not rendered. |
| H.264 + AAC MP4 | every MP4 above: h264 + aac LC 48 kHz. |
| WebM | Explicit WebM format: vp9 + opus (`fallback.webm`). |
| WAV | Timeline Editor: pcm_s16le 8 s; modal: pcm_s16le stereo 48 kHz 8 s (`narration.wav`). |
| Captions / timing | SRT (ffprobe codec `subrip`), VTT, JSON in both places; `timing.json` lists the speech item. |
| Progress | Real renderer callbacks captured from the runner iframe messages: 12, 8 (cancelled) and 13 distinct values from 0 to 1 (`renderer-progress-callbacks.json`). Modal: 0..100 in 20 steps. |
| Cancel and Retry | Cancel at about 60 percent shows status `cancelled`; Retry starts a new renderer call and completes. |
| Path A (audio only) | `fast-path-proof.json`: video stream MD5 identical to the source (54bbcc6d...), 192 vs 192 packets, same codec/profile/size/pix_fmt/frame rate; new AAC LC 48 kHz stereo audio. |
| Same timing plan | Timeline: plan start 0 vs measured first sound 0 (`placement-fast.json`). Modal: narration WAV vs exported MP4 first sound 0 / 0, last sound 3.74646 / 3.74644 s (`placement-modal.json`). |

## Connection path

| Row | Control | Handler | Service | State | Preview | Export artefact |
| --- | --- | --- | --- | --- | --- | --- |
| Sizes, frame rate, custom (Timeline) | `export-preset-*`, `export-fps`, `export-custom-width/height` in `src/cinegen/components/export/export-settings.tsx` | `export-tab.tsx` render | `src/cinegen/adapters/web-api.ts` `export.start` -> `src/lib/editor/remotion/timelineToComposition.js` (`size`) -> `exportClient.js` -> `src/export-runner/main.jsx` | export job in web-api.ts | cinegen preview uses the same composition | MP4 ffprobe above |
| Capability gating | `export-capability-note`, `export-4k-unavailable` | `export-settings.tsx` | `src/lib/export/exportCapabilities.ts` (WebCodecs `isConfigSupported`) | settings state | none | `capabilities.json` |
| Sizes (Modal) | `modal-export-resolution`, fps select in `guided/StepPreviewApprove.tsx` + `guided/ExportFilesPanel.tsx` | `DemoPersonalizeProvider.tsx` | `exportResolution.ts` -> `webExport.ts` (`scale`) | localStorage `get/setExportResolution` | modal preview composition | `modal-720p-9x16-25fps.mp4` |
| Path A | `export-fast-audio` / `export-fast-path-reason` | `export-tab.tsx` -> `web-api.ts` `fastAudio` | `src/cinegen/lib/export/fastAudioPath.ts` -> `localAI/dubbing/exportDub.ts` (Mediabunny packet copy + AAC) | job `pathUsed` shown in `render-path` | n/a | `fast-path.mp4`, `fast-path-proof.json` |
| WAV | `export-format-select` wav; `modal-export-wav` | `export-tab.tsx`; `ExportFilesPanel.tsx` | `exportModel` audio mix; `localAI/audio/narrationWav.ts` (uses `trackWindow`/`trackGainAt` from `preview/audioMix.ts`) | tracks | same `trackWindow` as preview | `narration.wav` |
| Captions, timing | `export-captions-srt/-vtt/-json`, `export-timing-json`; `modal-export-srt/-vtt/-captions-json/-timing` | `export-tab.tsx`; `ExportFilesPanel.tsx` | `src/lib/export/sidecars.ts`, `src/cinegen/lib/export/timelineSidecars.ts` | clip.tts / captions | n/a | `captions.*`, `timing.json` |
| Progress, cancel, retry | `render-progress`, `render-cancel`, `render-retry` (`render-progress.tsx`); modal `modal-render-retry` | `export-tab.tsx` cancelRender/retryRender | `web-api.ts` `exportAborts` -> `exportClient.js` signal -> runner | job status | n/a | `run-log.json` |
| Preview == export placement | n/a | n/a | `scripts/speech-live/audioPlacementCheck.mjs` (silencedetect) | n/a | `trackWindow` shared | `placement-*.json` |

## Not verified or blocked

- Path B (REN-012..017) not built; Render recovery not built.
- The modal "Try again" button and the automatic WebM fallback when H.264 is absent were not exercised in a browser (this Chromium has H.264); the fallback logic is unit-tested in `src/cinegen/__tests__/export-ren.test.ts`. The "4K unavailable" message was never shown live for the same reason.
- Retry was verified after a user cancel, not after an induced renderer failure.
- Narration timing is `estimated` (not verified) in `timing.json`.
- 50 and 60 fps were not rendered.
- TLN-001..034 and TLN-040 (modes, waveform, zoom, drag/trim, snapping, undo, locking, scene preview) were not built or driven by this agent.
