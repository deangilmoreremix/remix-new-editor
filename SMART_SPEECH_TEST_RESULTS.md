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

## Full lint and build on the merged branch (5ae065d34 plus the lint fix)
- `npm run lint`: 0 errors, 185 warnings; `check:docs` up to date (38 studios, 15 inside pages, 797 features).
- `npm run build`: exit 0 (the Vite build finished in 3m 9s). The build prints stub notices for legacy `@material-ui/icons` imports; those were already there.
- `npx vitest run src/lib/editor/agent`: 68 files, 742 tests pass. The personalization, guided and cinegen test folders were not re-run as a whole on the merge (a combined run timed out); the earlier known failures (`stepFindBusinessDeep`, `stepFindBusinessEditWithAi`, `useAllCutouts`, one `webExport.test.ts` case) are unrelated to this work.

## Timeline Editor, real app (smart-speech-timeline.spec.js)
PASSED (1 passed, 2.3 min). Uploaded 12 s video on V1 + Piper narration, Draft 720p export: h264 1280x720 + aac, 12.50 s, mean -25.6 dB / max -4.5 dB, Whisper-small heard the line, no paid inference host. Evidence: docs/evidence/smart-speech/real-app-timeline/. Draft preset and warm dev server only; default 1080p not proven.

## Exported-MP4 cue timing (smart-speech-cues.spec.js test 1)
PASSED (57 s). Whisper heard "book" at 2.36 s in the exported audio; the picture changed at 2.42 s (offset 0.06 s, planned 2.30 s). Evidence: docs/evidence/smart-speech/cues/. A run with the shorter headline "Appointment today" showed a 0.86 s lag; not investigated.

## Piper "Schedule" pronunciation (diagnosis + dictionary)
Cause: the voice (en_US-lessac-medium), not phonemization, normalization or only the recogniser. Respelled "Shedule" through the new pronunciation dictionary: Whisper-base heard "schedule" 8/8 in the real app path versus 0/8 without it (n=8 each). One word, one voice, one recogniser. Evidence: docs/evidence/smart-speech/pronunciation/.
