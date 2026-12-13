# Test results

| Date | Command | Result |
|---|---|---|
| 2026-12-13 | `npx vitest run src/lib/editor/agent` | 5 files, 64 tests passed |
| 2026-12-13 | speechFoundation, alignNarration, audioDucking tests | passed (Pass 1) |
| Pass 1 | live Supertonic, 31 languages on CPU + Whisper | 29 Verified, 2 Review (da, hi) |
| Pass 1 | Chromium WASM worker, en/es/ja/ar | generated and transcribed back |
| Pre-existing | stepFindBusiness*, useAllCutouts | 14 failures present before these changes |

Pass 3: real Chromium MP4 export with Supertonic speech: ffprobe H.264+AAC, Whisper 0.98; ducking measured in the exported file. Not run: the real modal buttons, batch of 10/100, WebGPU, codec fallback.
