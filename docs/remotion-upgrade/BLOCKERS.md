# Blockers and open items (reconciled with every slice report)

Merged from the "NOT done" lists of `slice-typo.md`, `slice-avcap.md`, `slice-fx.md`, `slice-motion.md`, `slice-catbatch.md`, `slice-layers.md`, `slice-biz.md`, `slice-cert.md`, `slice-media.md`, `slice-tplfix.md` and `slice-journey.md`. Status of each capability: `REMOTION_FEATURE_MATRIX.md`. Anything listed here is NOT DONE or NOT VERIFIED.

## Resolved since the first version of this file (no longer open)
- MP4 decode: H.264/AAC MP4, WebM VP9/VP8, PNG are exported and decoded with ffprobe/ffmpeg (`EXPORT_VERIFICATION.md`, EXP-001, EXP-003).
- Captions in 9:16 next to overlays, text/picture reflow, CTA pill geometry, layout quality score and Apply correction (COL-001..005; jsdom only, see below).
- Per-API classification of installed Remotion packages; `@remotion/rounded-text-box` declared in `package.json`; back-compat corpus and gating/network scans (CMP-001..003).
- **Batch UI** (BAT-003): `BatchOverlayVideoPanel` runs in real Chromium, 4 contacts, cancel, retry, download all, 4 MP4s decoded.
- **4:3 and 21:9** (ASP-003): composition, presets, UI shape list; exports decoded at 720p and 1080p.
- **Audio sync with the source clip's own audio through the real modal** (AUD-008): click onsets within 0.02 ms of the source. A real voice is still open (AUD-009).
- **Phase 17 workflow journey** (WF-001..003): Simple (short, long, RTL) and Advanced-then-Simple, real Chromium, MP4 decoded, 0 AI requests. Two journey-found bugs fixed.
- **Five transition designs** now export like their preview (TRN-004), `rve-popping-text` fixed, the other 33 earlier template failures were audit mis-measurements (30) or declared exceptions (4): audit 1689 pass / 0 fail / 63 blocked (CAT-002).
- **Trim and speed** of the source video are wired from saved settings to the composition and decoded (MED-001); flip H/V, Ken Burns, freeze frame, focal point in the export, animated GIF (MED-004..009).
- **Multilingual**: 15 scripts, mixed direction, emoji, combining marks exported and checked (FONT-003, ML-001..018); mixed-direction word-order defect fixed.

## Environment blockers
1. `https://www.remotion.dev/docs` does not resolve for the agent tools (`ENOTFOUND`). The coordinator fetched the pages with curl (4.0.550 docs, text files outside the repo) and slice `docsapi` reviewed them: `REMOTION_DOCS_REVIEW.md`; `unsupported-web-renderer` is now populated in the audit with doc citations (INV-002). Pages that were not fetched (license eligibility, per-effect pages, `@remotion/web-renderer` browser support details) are not reviewed.
2. `www.remotion.pro` (licence telemetry) is blocked by the proxy; renders still complete, logs are noisy.
3. Only headless Chromium 158 (Linux, no GPU) is installed in `/opt/pw-browsers`. **Firefox and WebKit are not installed**, so nothing was run in them (CERT-004 BLOCKED, `BROWSER_COMPATIBILITY_MATRIX.md`).
4. No audio device: audible live-preview playback NOT listened to (AUD-007 BLOCKED).
5. The repo's pinned Playwright cannot find its own Chromium; the harness uses `/opt/pw-browsers/chromium` via `CHROMIUM_PATH`. `@remotion/rounded-text-box` was missing from the shared sandbox `node_modules` for some slices (installed locally in worktrees, not committed).
6. Root `tsc -p tsconfig.json` is not usable (pre-existing syntax errors in `packages/layout`, `packages/tokens`); changed files were type-checked individually.
7. `eslint` on the `.mjs` harness files reports Node/browser globals; the harness is outside `npm run lint`.
8. The on-device background-removal model download is blocked by the proxy: **background removal was not run** (MED-013 BLOCKED).

## Not built (NOT_STARTED / NOT DONE)
- **Media**: multiple video layers (MED-010); cuts / clip sequence (MED-011); animated WebP decode (MED-012); focal point for collage tiles and animated pictures; keyframed speed ramps; audio pitch correction at 2x / 0.5x; Ken Burns and flip on PiP, full-frame and design roles; freeze frame with cut-out or follow-the-subject crop; no user slideshow of arbitrary pictures; picture roles are a fixed set.
- **Advanced Mode no-AI render and download (WF-002): CLOSED in slice `exportui`.** A "Render and download (no AI)" panel sits under the Advanced overlay editor and uses the Simple-mode render path; real Chromium journey, downloaded MP4 decodes, 0 AI requests (`slice-exportui.md`).
- **Resolution / FPS / format / quality UI: CLOSED in slice `exportui`** (Export settings panel; EXP-005). Still open: animated GIF and WebP are not final-export formats (the player has a GIF preview button, EXP-006); 4:3 and 21:9 are not in the "export all shapes" bundle.
- **Real voice / lip sync and long (>10 s) exports** (AUD-009): the audio-sync clip is a synthetic tone with clicks, 6 s.
- **Template catalog**: 19 designs still differ more than 5% between preview and export (list and causes in `BROWSER_RENDERER_COMPAT.md`; spotlight and iris cause known, variant not built, others not investigated); near-edge-on frames of the flip transitions; no automatic flattened fallback for ink-spread (SVG filter) and community-chat; shatter-reveal truncates a 30-character headline to "can tr..." at its settled frame (observed, not changed); thumbnails checked by DOM content not pixels; token check by prefix.
- Justified text uses one box (TYP-010). Fit text uses a `layoutText` bisect, not the official `fitText`/`fitTextOnNLines`/`fillTextBox` (TXT-002). Saved text styles, CTA pill typography and outline on gradient/translucent text are closed in `slice-typo2.md`; still open there: Studio captions have no typography controls, the outline on a gradient is drawn as an underlay (not a stroke), and a gradient + translucent + outline text is only checked by pixels at 16:9/9:16.
- **Multilingual limits**: non-Latin scripts and emoji depend on host fonts (only this machine run; tofu where a script has no font); Tamil, Bengali, Georgian, Armenian, Khmer, Tibetan and other scripts not run; no kinsoku enforcement beyond the browser; Arabic drawn in a regular-weight fallback at weight 800; U+2011 in an RTL sentence reorders a phone number; per-character stagger on Thai/Indic text and captions not run; mixed-direction text loses the per-word lift.
- **Studio captions**: `maxLines` and shrink-to-clear are done (`slice-typo2.md`); `maxLines: 1` cannot be honoured when the page does not fit one line at the 3% floor; no typography controls (CAPT-008). The official `@remotion/captions` package is not adopted (custom equivalent).
- **Shapes/Lottie**: not interleaved with text/image layers in one z-order; collision/quality checks use the base box, not the animated position; Lottie not rendered on the still stage; third-party Lottie features and dotLottie unverified/unsupported (LOT-003); Pie, Heart, Spark, Callout shapes not offered.
- **Effects**: `@remotion/effects` not evaluated (FX-010); `LightLeak` is deprecated in 4.0.540. Preview-only techniques stay preview-only: viewer-cover backdrop blur, SVG `filter:url()`, radial-gradient masks, `mask-composite`; SVG data-URI masks unsupported; conic and repeating gradients not drawn by the web renderer (no alternative built); multi-stop smooth gradients deviate; rim glow exports weaker (cause not investigated) (FX-007).
- **3D scene transitions** (flip, cube from `@remotion/transitions`) not offered (TRN-003). `flip` text animation approximate in export.
- **Business**: no dedicated layer for owner name, testimonial, product/service names; email/handle vs offer not deduped; a host label wider than the card is cut mid-word; light/transparent logos on the end card not recoloured and no logo-contrast check; `missing-glyphs` not auto-fixable.
- **Journey findings**: the quality "apply safe corrections" darkening and the design-collision blind spot are CLOSED in slice `exportui` (`slice-exportui.md`). Still open: Simple step 1 says "No logo found yet" after Advanced find-my-brand although the assets exist.
- **netlify copy** `netlify/functions/_personalization/src/shared/personalization/` is a hand-maintained, already diverged subset; not synced.
- **Upstream design catalog** not audited beyond the template audit.
- **Back-compat fixtures** cover only the commit before the text engine; projects saved by later slices are not covered (new media fields are optional and unit-tested to load unchanged).
- `closestAspectRatio` now returns 4:3 / 21:9 for such clips (behaviour change, tested).

## Not verified / known failures
- **Firefox and WebKit**: not run at all; Chromium only for everything.
- **Template audit**: 63 cases blocked (design declares no support for that aspect). One frame per case; audit passes are not a quality score; thresholds were tuned on the first run; the "after" run adds the token check so it is not like-for-like with "before". No per-template animated MP4 export. Wide shapes (4:3, 21:9) audit: 847 pass, 20 fail, 9 blocked, all non-passing designs already fail or are blocked at the standard shapes.
- **Real source footage**: no run used real footage of people. Subject detection, adaptive scrim and sampled low-contrast paths are unit-tested only (MED-003). The fixtures are a red ramp with a tone and a test pattern with clicks.
- **Journey**: business lookup and asset discovery stubbed from local fixtures; source clip 6 s, render 5 s; text checks are rectangle checks on decoded frames, not glyph comparisons; typing text on the video in Advanced Mode not exercised; batch failure and retry-of-failed (render error, missing token) proven in jsdom tests only; the Arabic batch file was named `download` by Chromium (not investigated); no larger real batch through the UI.
- **jsdom only, never clicked in a real browser**: layout-quality score UI, Apply correction, pre-export warning (the journey did click "Apply all safe corrections" and "Fix all", but only as a step, results recorded above); Align/distribute in the typography ArrangePanel; AudioPanel and CaptionsPanel new controls.
- **Preview-only checks**: text-over-text/picture overlaps measured on preview DOM, not read from exported pixels.
- **Motion**: library animations not audited (they run in the timeline editor's sandboxed frames, outside the harness); caption animations and image-layer animation ids re-rendered in export (`slice-typo2.md`); separate music tracks across a transition untested; by-character stagger up to 2 px wider (kerning).
- **Motion blur**: trail mode on Lottie and text not decoded; export time 6-10x higher while enabled; static stage motion blur disabled.
- **Typography**: harness now runs at 16:9, 9:16, 1:1, 4:5, 4:3 and 21:9 (`slice-typo2.md`); one legacy-comparison PNG (`img-logo-11-export`) differs in a 237x79 px logo region, not investigated.
- **Exports**: 8-bit `plus-lighter` blends differ slightly between preview and export. Batch outputs: only the first file per perf run decoded (not all 186). One blob URL leaked per render by `mediabunny` (third party, not fixed). Per-cue caption sizes can differ when `maxLines` is set. Animated WebP not decoded.
- **Performance**: single runs, indicative only; no GPU; real video/audio in a batch not measured; batches above 100 not measured; about +12 MB heap after GC not investigated.
- **Test suite**: see `test-run.json` for the last full run recorded in this folder.

## Licensing decision (recorded by the owner)

The owner states the company holds the correct Remotion licence for this use (one-person company). The code reads the key from `VITE_REMOTION_LICENSE_KEY` (see INV-005 in the feature matrix). No code change was needed. The remaining note is that the web renderer sends a fire-and-forget event to www.remotion.pro that includes the IP address, which the privacy policy may need to mention.
