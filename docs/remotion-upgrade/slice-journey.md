# Slice `journey` (Phases 17, 18 UI, 7 aspect ratios, 14 sync)

Branch `worktree-agent-ac20b6c84e2c13cb7`. Remotion 4.0.540 unchanged, no new dependencies, no AI/paid calls (0 AI/MuAPI requests in every run). Full evidence and numbers: `WORKFLOW_VERIFICATION.md`, `evidence/journey/`.

## Implemented
- **Real journey harness** (`harness/journey.html`, `harness/journey-main.js`, `harness/journey/*`): mounts the production modal through `mount.jsx`; Simple (short / long / RTL) and Advanced-then-Simple (short / long / RTL) journeys through no-AI render and download; MP4 decoded for size, text geometry and audio click sync.
- **Two bug fixes** found by the journey: Advanced Mode overlays/live preview gated off for an uploaded clip on a prompt-only source (`PersonalizationModal.tsx`, 4 conditions); an added design's hit area swallowing pointer events over the headline (`guided/OverlayEditor.tsx`).
- **Batch UI**: `guided/BatchOverlayVideoPanel.tsx` + `localAI/batch/overlayBatchNaming.ts`, wired into the existing option-panel framework via new registry feature `batch-overlay-video` (no new modal): naming pattern, progress, pause/resume, cancel, retry failed, download all/each, clear.
- **4:3 and 21:9** added additively (types, dimensions 1440x1080 / 2520x1080, layout and image-preset tables, design-support inference in `templates/aspectSupport.ts`, shape select and export panel labels).
- Tests: `batchOverlayVideoPanel.test.tsx`, `overlayBatchNaming.test.ts`, `preview/__tests__/wideAspects.test.ts`.

## Verified (how)
Real Chromium, ffprobe/ffmpeg decode: 6 journeys, all steps passed, MP4 1920x1080 30 fps 150 frames, click onsets within 0.02 ms of the source (limit 33.3 ms). Batch: 4 contacts, cancel, retry, download all, 4 decoded MP4s with each contact's name. Wide shapes: biz harness 68/68, catalog audit 847 pass / 20 fail / 9 blocked (all non-pass already fail or are blocked at standard shapes), exports at 720p/1080p decoded to 960x720, 1440x1080, 1680x720, 2520x1080. vitest `src/features/personalization` 5889 passed, eslint clean, `check:docs` up to date.

## NOT done and why
- Firefox / WebKit: not installed in `/opt/pw-browsers`; not run, nothing claimed.
- Advanced Mode has no no-AI render/download control; the Advanced journey finishes in Simple Mode (shared state).
- Quality "apply safe corrections" can darken text on busy/dark backgrounds and does not see design collisions: recorded, not fixed.
- Simple step 1 shows "No logo found yet" after Advanced find-my-brand though assets exist: recorded, not fixed.
- No resolution (720p/1080p) control in the UI; tested through the `scale` API only.
- Batch failure and retry-of-failed proven in jsdom tests only; Arabic batch file reported as `download` by Chromium (not investigated).
- `closestAspectRatio` now returns 4:3 / 21:9 for such clips (behaviour change, tested).
