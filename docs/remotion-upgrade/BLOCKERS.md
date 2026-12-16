# Blockers and open items (reconciled with every slice report)

Merged from the "NOT done" lists of `slice-typo.md`, `slice-avcap.md`, `slice-fx.md`, `slice-motion.md`, `slice-catbatch.md`, `slice-layers.md`, `slice-biz.md`, `slice-cert.md`. Status of each capability: `REMOTION_FEATURE_MATRIX.md`. Anything listed here is NOT DONE or NOT VERIFIED.

## Resolved since the first version of this file (no longer open)
- MP4 decode: H.264/AAC MP4, WebM VP9/VP8, PNG are exported and decoded with ffprobe/ffmpeg (`EXPORT_VERIFICATION.md`, EXP-001, EXP-003).
- Batch: a per-recipient overlay batch engine exists and was measured up to 100 renders (`PERFORMANCE_REPORT.md`, BAT-002); its UI is still open, see below.
- Captions in 9:16 next to overlays: five-line captions now shrink to find a clear place, overlaps 4 -> 0 (COL-004).
- Text-vs-picture and text-vs-text reflow, CTA pill geometry: done (COL-001..003).
- Layout quality score, Apply correction, Apply all safe corrections: built (COL-005), but see "jsdom only" below.
- Per-API classification of installed Remotion packages: done (`REMOTION_API_AUDIT.md`).
- `@remotion/rounded-text-box` is now declared in `package.json` (typo slice).
- Back-compat corpus and gating/network scans: done (CMP-001..003).

## Environment blockers
1. `https://www.remotion.dev/docs` does not resolve from the sandbox (`ENOTFOUND`). No claim was checked against the online docs; classification comes from installed `.d.ts` files and code usage (INV-002 BLOCKED). `unsupported-web-renderer` is 0 in the audit for this reason, not because the renderer supports everything.
2. `www.remotion.pro` (licence telemetry) is blocked by the proxy; renders still complete, logs are noisy.
3. Only headless Chromium 158 (Linux, no GPU) was available: Firefox and Safari NOT tested (CERT-004 BLOCKED, `BROWSER_COMPATIBILITY_MATRIX.md`).
4. No audio device: audible live-preview playback NOT listened to (AUD-007 BLOCKED).
5. The repo's pinned Playwright cannot find its own Chromium; the harness uses `/opt/pw-browsers/chromium` via `CHROMIUM_PATH`. `@remotion/rounded-text-box` was missing from the shared sandbox `node_modules` for some slices (installed locally in worktrees, not committed).
6. Root `tsc -p tsconfig.json` is not usable (pre-existing syntax errors in `packages/layout`, `packages/tokens`); changed files were type-checked individually. `npm run build` was NOT run in the biz slice.
7. `eslint` on the `.mjs` harness files reports Node/browser globals; the harness is outside `npm run lint`.

## Not built (NOT_STARTED / NOT DONE)
- **Phase 17 workflow integration**: nothing was built or audited, scope never defined (WF-001).
- **Overlay batch UI**: `overlayVideoProcessor` is tested and driven in Chromium through the harness only; no panel starts it (BAT-003). Not wired UI -> saved setting -> composition.
- **Resolution (720p/1080p) UI**: `scale` is an API option only (EXP-005). GIF, WebP, JPEG exports are not product formats (EXP-006).
- **4:3 and 21:9 aspect ratios**: not supported by the composition (only 16:9, 9:16, 1:1, 4:5); adding one touches every preset, export and UI (ASP-003).
- **Saved text styles** do not capture typography (TYP-009). Justified text uses one box (TYP-010). Fit text uses a `layoutText` bisect, not the official `fitText`/`fitTextOnNLines`/`fillTextBox` (TXT-002). No outline on gradient/translucent text. CTA pill supports only letter/line spacing, case, size, fit.
- **Per-language export verification** for Arabic shaping in text layers, Hindi, Korean, emoji (FONT-003).
- **Studio captions**: no `maxLines`, not shrunk by clearance, no typography controls (CAPT-008). The official `@remotion/captions` package is not adopted (custom equivalent).
- **Shapes/Lottie**: not interleaved with text/image layers in one z-order (own "Shapes and animations" group); collision/quality checks use the base box, not the animated position; Lottie not rendered on the still stage; third-party Lottie features (gradients, masks, mattes, text, image layers) and dotLottie unverified/unsupported (LOT-003); Pie, Heart, Spark, Callout shapes not offered.
- **Effects**: `@remotion/effects` (lightLeak(), cornerPin, tile ...) not evaluated (FX-010); `LightLeak` is deprecated in 4.0.540. Preview-only techniques stay preview-only: viewer-cover backdrop blur, SVG `filter:url()`, radial-gradient masks, `mask-composite`; SVG data-URI masks unsupported; multi-stop smooth gradients deviate; rim glow exports weaker (effect 1.54 vs 0.89, cause not investigated) (FX-007).
- **3D transitions** (flip, cube) not offered: web renderer flattens perspective (TRN-003). `flip` text animation approximate in export.
- **Business**: no dedicated layer for owner name, testimonial, product/service names; email/handle vs offer not deduped; a host label wider than the card is cut mid-word; light/transparent logos on the end card not recoloured and no logo-contrast check; `missing-glyphs` not auto-fixable.
- **netlify copy** `netlify/functions/_personalization/src/shared/personalization/` is a hand-maintained, already diverged subset; not synced (no sync convention exists).
- **Upstream design catalog** not audited beyond the template audit.
- **Back-compat fixtures** cover only the commit before the text engine; projects saved by later slices are not covered.

## Not verified / known failures
- **Template audit**: 37 failing cases remain (1652 pass, 37 fail, 63 blocked): `rve-popping-text`, `shatter-reveal`, `scene-shatter-reveal`, `rve-blinds-transition` (clipping/fragmenting is the effect), `community-chat` (name repeated by design). One frame per case; audit passes are not a quality score; thresholds were tuned on the first run. No per-template animated MP4 export.
- **Transition designs**: 5 do not export like their preview (card-flip-transition, flip-page-transition, rve-card-flip, rve-film-burn, transition-circle-wipe), reported not fixed; 6 more sampled only at a dark frame.
- **Real source video / footage**: no run used real footage. Subject detection, adaptive scrim and sampled low-contrast paths are unit-tested only. Audio-with-video sync NOT verified (tone/click tests only, AUD-008); a real voice, lip-sync and long (>10 s) exports not tested.
- **jsdom only, never clicked in a real browser**: layout-quality score UI, Apply correction, Apply all safe, pre-export warning; Align/distribute in the typography ArrangePanel; AudioPanel and CaptionsPanel new controls; Align/distribute across a full app shell. The layers click run used a harness page with seeded data, not the app shell routes.
- **Preview-only checks**: text-over-text/picture overlaps measured on preview DOM, not read from exported pixels. Chromium only for everything.
- **Motion**: library animations and caption animations not audited; image-layer new animation ids not re-rendered; separate music tracks across a transition untested; by-character stagger up to 2 px wider (kerning).
- **Motion blur**: trail mode on Lottie and text not decoded; export time 6-10x higher while enabled; static stage motion blur disabled.
- **Typography**: harness only 16:9 for typography cases; one legacy-comparison PNG (`img-logo-11-export`) differs in a 237x79 px logo region (564 px, max delta 45), not investigated.
- **Exports**: 8-bit `plus-lighter` blends differ slightly between preview and export (254/48/104 vs 248/49/97). Batch outputs: only the first file per run decoded (not all 186). One blob URL leaked per render by `mediabunny` (third party, not fixed). Per-cue caption sizes can differ when `maxLines` is set.
- **Performance**: single runs, indicative only; no GPU; real video/audio in a batch not measured; batches above 100 not measured; about +12 MB heap after GC not investigated.
- **Test suite**: see `test-run.json` for the last recorded full run (a load-dependent failure in `DemoPersonalizeProvider.test.tsx` was seen once in an earlier run and passed alone).
