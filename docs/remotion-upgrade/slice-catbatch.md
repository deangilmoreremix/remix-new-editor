# Slice `catbatch` (Phases 16, 18, 19, 20, 21, 7)

Branch `claude/catbatch`-equivalent worktree branch; Remotion 4.0.540 unchanged, no AI/paid calls, no new dependencies.

## Implemented
1. **Template catalog audit (Phase 16)** - `harness/audit.tsx` + `harness/audit-templates.mjs` + `harness/build-template-matrix.mjs`. Actual counts from code: 146 designs (12 scenes), 27 animated headlines, 20 transitions, 32 caption looks, 5 layouts, 4 aspect ratios (the brief's 689/159/32/64/131 are not what the code holds). ALL 146 designs x 4 aspects x short/medium/very-long data = 1752 cases run in real Chromium (preview DOM measurement + real export still). Result: 1652 pass, 37 fail, 63 blocked (9 designs declare they do not support some aspects). Outputs: `TEMPLATE_VERIFICATION_MATRIX.md/.json`, `evidence/template-audit/`.
   - Fixed: `lower-third` text cut off in 9:16/4:5 (`designs/LowerThirdDesign.tsx`, size-aware limits; re-run 12/12 pass).
   - Still failing and listed with exact messages: `rve-popping-text`, `shatter-reveal`, `scene-shatter-reveal`, `rve-blinds-transition` (clipping/fragmenting is the effect), `community-chat` (name repeated by design). They are NOT hidden and NOT passed; the matrix notes why a human would likely accept them.
2. **Batch (Phase 18/19)** - the repo had batch queues only for spoken lines and talking-photo videos; there was NO per-recipient batch of finished overlay videos. Added `localAI/batch/overlayVideoBatch.ts` on the existing `BatchPersonalizationQueue` (bounded concurrency, pause, cancel, retry-failed, duplicate skipping, checkpoints): per-recipient token resolution (layer text, design slot overrides, caption cues, brand copy; missing value fails the job, no raw `{{token}}` is ever drawn), shared brand-font cache, measured layout + collision reflow, render gate (one render at a time), blob storage by key, `BatchObjectUrls` (revoke all). Tests: `__tests__/overlayVideoBatch.test.ts` (11 tests, including zero `fetch`/XHR/WebSocket calls and a static no-AI-import guard).
3. **Measured batches** - 1, 10, 25, 50 and 100 real 720p renders (+10 at 1080p, 3 at 9:16, an injected-failure + retry run, a cancel run): 0 real failures in 186 renders; see `PERFORMANCE_REPORT.md`.
4. **Export (Phase 20)** - ffprobe/ffmpeg-decoded MP4 H.264, WebM VP9/VP8, PNG, 720p/1080p, 24/30/60 fps, 4 shapes, tone audio, cancel, capability messages: `EXPORT_VERIFICATION.md`, `BROWSER_COMPATIBILITY_MATRIX.md`, `evidence/export/`. Added optional `scale` + `exportScaleForResolution` to `webExport.ts` (default unchanged; `webExport.scale.test.ts`).
5. **Safe areas (Phase 21)** - added Stories, Facebook Reels, Snapchat, Pinterest, LinkedIn 16:9, X video presets to `intelligence/safeZones.ts` (estimates, tested).

## NOT done / limits
- **The overlay batch has no UI.** `overlayVideoProcessor` is tested and was driven in Chromium through the harness only; no panel in the app starts it (the existing Batch panels cover speech and talking photo). Not wired UI -> saved setting -> composition. Reported as NOT done end to end.
- **No UI for 720p/1080p**: `scale` is an API option only.
- **21:9 and 4:3 are not supported** by the composition and were not added.
- **JPEG still** is not a product export (PNG only); **Firefox / Safari** not tested; source-video audio sync not verified; one frame per audit case (animation moments in between are not seen); audit passes are not a quality score.
- One blob URL per render is leaked by `mediabunny` (third party) - reported, not fixed.
- Audit rule tuning (clip threshold 35%, transitions sampled at 30%, glow stacks counted once) was set while looking at the first run; the final numbers are from the last full run only.

## How to re-run
`cd docs/remotion-upgrade/harness && PORT=5305 npx vite --config vite.config.mjs --port 5305` then with `CHROMIUM_PATH=/opt/pw-browsers/chromium PORT=5305`: `node audit-templates.mjs OUT`, `node build-template-matrix.mjs OUT/template-audit-raw.json counts.json ..`, `node batch-run.mjs OUT batch '{"n":25,"seconds":2,"scale":0.6666666666666666}'`.
