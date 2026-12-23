# Slice `media`: media audit (Phase 13) and multilingual text (Phase 4)

Branch `worktree-agent-a94d3aaf118b1ae7e`, on `origin/develop`. Remotion stays at 4.0.540. All new fields are optional; saved projects load unchanged.

- Phase 13: `media-matrix.md` (status per capability, with decoded numbers). Implemented: image flip H/V, Ken Burns for pictures, freeze frame, wiring of trim/speed (they were dropped on load and had no UI),
  focal point in the export (`object-position` is ignored by the browser export), frame-accurate animated GIF. 33 real-Chromium checks (stills and MP4 decoded with ffmpeg), all pass.
- Phase 4: `MULTILINGUAL_VERIFICATION.md`. 114 export-still cases pass; one real defect fixed (reversed word order of mixed-direction text).
- Tests: `preview/__tests__/mediaMotion.test.ts` (7). `npx vitest run src/features/personalization`: 579 files, 5883 passed, 10 skipped. eslint clean on changed `src` files.
- Evidence: `evidence/media/`, `evidence/ml/`. Harness: `harness/ml.html`, `harness/ml/*`, `harness/fixtures/ml-ramp.mp4`, `ml-anim.gif`.
- Not done: see the end of each document (multiple video layers, cuts, animated WebP decode, collage focal point, non-Latin font stacks, scripts beyond the 15 tested).
- No change to `templates/brandFont.ts`: nothing there was defective for the tested strings, and the fallback fonts are the host's.
