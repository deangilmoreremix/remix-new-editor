# Test results

| Date | Command | Result |
|---|---|---|
| 2026-12-13 | `npx vitest run src/lib/editor/agent` | 5 files, 64 tests passed |
| 2026-12-13 | speechFoundation, alignNarration, audioDucking tests | passed (Pass 1) |
| Pass 1 | live Supertonic, 31 languages on CPU + Whisper | 29 Verified, 2 Review (da, hi) |
| Pass 1 | Chromium WASM worker, en/es/ja/ar | generated and transcribed back |
| Pre-existing | stepFindBusiness*, useAllCutouts | 14 failures present before these changes |

Pass 3: real Chromium MP4 export with Supertonic speech: ffprobe H.264+AAC, Whisper 0.98; ducking measured in the exported file. Not run: the real modal buttons, batch of 10/100, WebGPU, codec fallback.

| 2026-12-13 | `npx playwright test -c playwright.smart-speech.config.js` (real app, Piper) | 1 passed (1.2 min, models cached): the file saved from the app's own download is h264 1080x1080 + aac, 12.01 s, mean -25.8 dB, Whisper similarity 1; no inference host requested. Evidence: `docs/evidence/smart-speech/real-app/`. |

Note on the real-app run: two earlier attempts timed out. The cause was in my test, not the app: the Preview player was re-hidden after a redraw (fixed in the app and unit-tested), and the app's pre-render check was waiting for "Render anyway" (the spec now does what a customer does). The "79%" I logged earlier came from other page text, not the renderer.
