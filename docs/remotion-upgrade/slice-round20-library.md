# Slice round20: full-suite run after the merge, library animation re-measure

Branch `worktree-agent-lib61` on `5eae5ded6` (merged tree). No source change was needed: nothing that this merge touched fails. Real Chromium 1243, own vite on port 5333 (`harness/vite.layers.config.mjs`), `harness/libverify.mjs`, ffmpeg `/usr/bin/ffmpeg`. Evidence: `evidence/lib61/`.

## Part 1: vitest over the whole repo (sparse worktree, `--hookTimeout=120000 --testTimeout=120000`, 2 workers)

The merge changed only `docs/`, `src/lib/editor/`, `src/features/personalization/` and three data files (`git diff 02d0c9def 5eae5ded6 --name-only`, list in the run log).

| Chunk | Files | Tests | Failed |
|---|---|---|---|
| src/lib/landingPages | 163 | 3719 | 0 |
| src/lib/outreach | 141 | 1792 | 0 |
| src/lib/editor | 208 | 2122 | 0 |
| src/cinegen | 416 | 3258 (55 skipped) | 0 |
| src/lib small folders | 157 | 1481 | 0 |
| src/components | 203 | 2024 | 1 |
| netlify | 133 | 1749 | 0 |
| `tests` pattern (matched 2294 files, i.e. most of the repo incl. personalization) | 2294 | 28144 | 7 |
| src/test, src/pages, src/hooks, ... | 277 | 4136 | 17 |

The `apps/*` files that the substring filters pulled in fail with "Cannot find module /@fs/..." only because `apps/` is a symlink in the sparse worktree. Run from the real checkout, `apps/openthorn/src/lib/__tests__` and `apps/shotcraft/assets/lib/helpers` pass: 29 files, 361 tests.

Failing files, split:

Load flakes (fail in the 2294-file chunk under load 16 to 22, pass alone): `src/components/__tests__/viralFeed.test.js`, `PersonalizationModalProvenance.test.tsx` (4 tests), `advancedButtons.test.tsx` (1 test).

Pre-existing, not caused by our merge. Proof: each test reads files or code that `git diff 02d0c9def 5eae5ded6` does not touch (the offending file lists below are disjoint from the changed-file list), and they fail the same in the real checkout:
- `src/components/landing/__tests__/demoSections.test.js` (59 of 60 tours reachable): `guideVideos.json`, `promoVideos.json`, `src/components/landing/**`, `src/components/guides/**` have an empty diff.
- `src/test/landing-editor-publish-wiring.test.js` (10 tests, `openEditor` finds no button): landing pages code, no diff.
- `src/test/no-old-editor-name.test.js` (2): 96 files carry the banned word, none of them in the merge diff (`sanitizePuck.js`, `LandingPagesStudio.js`, `src/lib/landingPages/**`, `sherpaTtsVoices.js`, ...).
- `src/test/no-raw-111-surface.test.js`: `src/components/outreach/AudioLibraryPane.js`, not in the diff.
- `src/test/protected-upload-baseline.test.ts`: `src/components/TimelineEditorPage.jsx` hash, file not in the diff.
- `src/test/smartsales-csp-frame-src.test.js` (3): reads `netlify.toml` (no diff), got an empty frame-src.
- `src/test/demoPages.test.js`: `smartreports` studio lacks three summary steps, studio data not in the diff.
I did not run these on a base checkout (disk); the proof is input identity, not a base run.

Lint (run in the real checkout): `npm run lint` first died in eslint with a JS heap OOM at the script's 8 GB (rc 134, machine under load). `npx eslint src --quiet` with a 12 GB heap exits 0 (no errors), and the four other parts of `npm run lint` (`lint:timeline-page`, `check:docs`, `check:ask-index`, `check:netlify`) pass. So lint is clean, but the stock script needs more than 8 GB of heap on this machine (not changed by this merge as far as I measured; not checked on the base).

## Part 2: library animations (3 targets, 42 previously passing)

`PORT=5333 STABLE=1 BATCH=8 ITEM_TIMEOUT_MS=500000 node libverify.mjs` (targets also with `FULL_PREVIEW=1 CODEC_RT=1`). Loaded machine (load 8 to 20).

Targets (`evidence/lib61/three.json`), same numbers as the recorded run:
- `mg:c6508fa2`: strict WEAK, mismatch 3 / 14014 / 13448 px (3.16 / 3.06 %, gate 3 %; recorded 14016 / 13443). Full-size preview (1920x1080 css px, area-downscaled): 0 / 0 / 0 px, parity 1, PASS. The H.264 round trip of the preview stays WEAK (13861 / 13312 px), so the cause is the 960 px preview display (backdrop-filter under scale(.5)), not the codec. Not an export defect; no code change.
- `tpl:free:lower-third-glass-card`: strict WEAK with 0 mismatched px at all three times, parity 0.118; the H.264 round trip of the preview PASSES (0 px, parity 0.939). Full-size preview is also WEAK on parity (0.118) with 0 px. Same as recorded: effective PASS through the codec round trip.
- `mg:ss-step-list` (override PASS stays): 0 mismatched px at all three times, parity 0.29 at 0.8 s only. Measured cause, from the saved frames at 0.8 s: the card is a faint wash. Pixels differing from the background by more than the 40 level threshold: 7838 in the export, 50873 in the preview, but pixels differing by more than 10 levels are 77223 vs 77002 (same shape). Median per-pixel delta against the background on the union is 38 (export) vs 42 (preview), straddling the 40 threshold; on the 43513 pixels counted only in the preview the delta is 39.0 (export) vs 42.5 (preview), about 1 level per channel (mean signed difference R -2.1, G +0.8, B -0.2). So it is a threshold boundary effect of a 1 level darker wash, not a layout or content difference (`ss-step-list-0.8s-export-left-preview-right.png`). The round trip does not close it (parity 0.282), so "codec quantisation" is not proven; the proven statement is the 1 level wash on the threshold. No code change, no threshold change, override unchanged.

Regression (`evidence/lib61/regress.json`): 42 previously passing ids (14 mg, 12 rui, 6 tpl incl. transitions, 10 HyperFrames) re-measured: 42 PASS, 0 WEAK, 0 FAIL, 0 status changes. Mismatch counts match the recorded ones within load noise (examples: `mg:58b32a8f` 94 / 94, `mg:3dde3474` 11 / 10, `us-map-flow` 4 / 4, `rui:transition-liquid-warp` 9019 / 8850); several ids dropped (e.g. `mg:b90365b4` 12305 to 0, `mg:924f80bf` 3741 to 355), 2 ids rose (`rui:animated-bar-chart` 1825 to 5254 px, `mg:f767f837` 34 to 47), both still far inside the gate. `src/data/libraryAnimationVerification.json` was NOT rewritten (nothing changed: 664 verified, 1 weak override).

Caveats: single run per id on a loaded machine; the three targets keep their recorded verdicts only through the alternative measures and the one override; no library code change was justified by a proven cause.
