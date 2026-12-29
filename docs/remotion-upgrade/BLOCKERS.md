# Blockers and open items (reconciled with every slice report, final state of the branch)

Merged from the "NOT done" lists of every `slice-*.md` (typo, avcap, fx, motion, catbatch, layers, biz, cert, media, tplfix, journey, docsapi, vlayers, exportui, designs2, typo2, export2, ui3, designs3, browsers, designs4, libanim, text4). Status of each capability: `REMOTION_FEATURE_MATRIX.md` (row ids below). Anything listed under "Not built", "Known failures" or "Not verified" is NOT DONE or NOT VERIFIED.

## Resolved since the first version of this file (no longer open)
- **Export**: H.264/AAC MP4, WebM VP9/VP8, PNG and JPEG still, animated GIF (decoded; EXP-001, EXP-003, EXP-006, EXP-010), 20 s exports with A/V sync (EXP-013, AUD-009), 4:3 and 21:9 at 720p/1080p (ASP-003).
- **Export settings UI** (resolution, fps, format, quality, stills; EXP-005, EXP-014) and **Advanced "Render and download (no AI)"** (WF-002 gap, now WF-004). **fps keeps the clip duration** (EXP-011). **Library animations honour resolution and quality** (EXP-012).
- **Media**: multiple video layers / picture-in-picture (MED-010), cuts and sequence with a waveform strip (MED-011, MED-016), animated WebP and unequal-duration animated pictures (MED-012, `ExactAnimatedImage`), collage focal point (MED-014), PiP from a file with a real stage frame (MED-015), background removal ran for real (MED-013), trim/speed/freeze/flip/Ken Burns/focal point/GIF (MED-001..009).
- **Typography and captions**: saved text styles (TYP-009), true SVG text stroke for solid and gradient text (TYP-011), CTA pill outline/shadow/opacity (TYP-012), outline and shadow on gradient/translucent text (TYP-013), Studio caption `maxLines`, shrink and one-line pieces (CAPT-008), Studio caption typography controls (CAPT-010), U+2011/hyphen in RTL text (ML-019), typography harness at all six aspect ratios (1,551 assertions, 0 failed).
- **Effects**: rim glow now exports like the preview (FX-007), `lightLeak()` from `@remotion/effects` as an opt-in light-leak engine (FX-010), `StaticLookFx` unit test (FX-011), `ExportOpacityGroups` (EXP-015).
- **Lottie**: 12 real third-party files rendered through the product; compatibility classifier and amber warning for the untested features (LOT-003, LOT-005).
- **Template catalog**: designs above 5% preview-vs-export: 19 -> 0 (CAT-006); every gallery thumbnail checked at pixel level (CAT-007); headline caps 48 (CAT-008); audit now **1752 pass / 0 fail / 0 blocked** after the nine blocked designs became responsive for 9:16, 1:1 and 4:5 (CAT-002, CAT-009, slice designs4); 13 of the 16 designs that differed 1% to 3% are now at or below 1% (CAT-010).
- **Quality**: "Apply safe corrections" no longer darkens text (COL-009); design-collision detector (COL-008) now measures the real stage and "Apply all safe corrections" can clear a headline overlap with a preview and Undo (WF-006). Simple step 1 counts library logos, so "No logo found yet" no longer shows after a successful find (WF-005).
- **Library animations**: all 665 library ids (232 mg, 168 rui, 118 tpl, 147 HyperFrames) were rendered through the production export path: 558 pass, 100 weak, 7 fail (ANI-006); camcorder-hud and starfield now PASS (ANI-007, ANI-001); weak and failing ids are marked on their cards in the Library panel. 9 missing pinned assets vendored.
- **Browsers**: Firefox 162.0.1 and WebKitGTK 2.52.6 were run for real for one 16:9 project (CERT-004); a compatibility message replaces the false "MP4/WebM available" in browsers without OffscreenCanvas WebGL (EXP-007). Looped audio restarted its fades and ducking at every repeat: fixed (AUD-002).
- **Text outline**: true SVG stroke for word entrance, stagger, RTL, justified and CTA text (TYP-014).
- **Picture-in-picture from a local file** exports, dead blob URLs are recovered or refused with a message (MED-017).
- **Licensing**: recorded below. **Docs review** against remotion.dev (4.0.550 pages fetched by the coordinator) done: `REMOTION_DOCS_REVIEW.md`.

## Environment blockers
1. `https://www.remotion.dev/docs` did not resolve for the agent tools; the coordinator fetched 31 pages with curl and slice `docsapi` reviewed them. Pages not fetched (per-effect pages, web-renderer browser-support details, licence eligibility text) are not reviewed.
2. `www.remotion.pro` (licence telemetry) is blocked by the sandbox proxy; renders still complete, logs are noisy.
3. `/opt/pw-browsers` holds only Chromium 158 (Linux, no GPU). Firefox 162.0.1 (Mozilla PPA `.deb`) and WebKitGTK 2.52.6 (Ubuntu packages) were installed with apt in this sandbox for slice browsers and run for one 16:9 project (CERT-004, `BROWSER_COMPATIBILITY_MATRIX.md`). **Safari on macOS and iOS was not run** (CERT-005 BLOCKED): WebKitGTK is not Safari. There is no real GPU (software GL only). Everything else in this folder is Chromium only.
4. No audio device or speakers: **nobody listened to live playback**. It was recorded from a PulseAudio null sink and analysed numerically (AUD-007 BROWSER_VERIFIED, not heard). The live Player's gain ramps arrive about 0.1 s (3 frames) late (max error 0.167 of 0.4 full scale); the cause was not investigated.
5. The repo's pinned Playwright cannot find its own Chromium; the harness uses `/opt/pw-browsers/chromium` via `CHROMIUM_PATH`.
6. Root `tsc -p tsconfig.json` is not usable (pre-existing syntax errors in `packages/layout`, `packages/tokens`); changed files were type-checked individually.
7. `eslint` on the `.mjs` harness files reports `no-undef` for Node/browser globals; the harness is outside `npm run lint`.
7b. The OpenHiggsBolt Next build was not verified (its `ai-agent` workspace package is not built in this sandbox).
8. Harness port clash: another agent's vite held port 5324, so slice vlayers used 5341/5342 and slice ui3 5333 (harness only).

## Not built (NOT_STARTED / NOT DONE)
- **True text stroke for mixed-direction text** (Latin inside Arabic, TYP-014): still the old ring of hard text-shadows (word entrance, stagger, RTL, justified and CTA text now use the true stroke). Translucent text still shows the inner half of the stroke through the fill. **Gradient fill with character stagger is broken in the live preview** even with no outline (only the first unit box paints); pre-existing, not fixed.
- **Animated WebP** is built (EXP-016, slice parity3) with the same limits as the GIF. GIF is built but limited (EXP-010): 480 px wide, 12.5 fps, 400 frames (32 s) max, no audio, disabled for library-animation projects, verified by harness and decode (not by clicking the real UI), result shown as an image.
- **PiP from a local file after a reload**: a project reopened after a reload needs the file chosen again (MED-017); the export itself is verified.
- **Real human voice / lip-sync clip**: AUD-010 now ran an espeak-ng speech clip with a voice-driven mouth (not a human); a human recording is still untested.
- **Justified text** uses one browser-wrapped box, not measured rows (TYP-010, TXT-005). Fit text uses a `layoutText` bisect, not the official `fitText`/`fitTextOnNLines`/`fillTextBox`: compared on 21 strings, official worse or equal, so not replaced (TXT-002, INV-004).
- **Multilingual limits**: non-Latin scripts and emoji depend on host fonts (this machine only; tofu where a script has no font); Tamil, Bengali, Georgian, Armenian, Khmer, Tibetan and other scripts not run; no kinsoku enforcement beyond the browser; Arabic drawn in a regular-weight fallback at weight 800; per-character stagger on Thai/Indic text and captions not run; mixed-direction text loses the per-word lift.
- **Studio captions**: layout is the Studio's own (`layoutCaptionFrame`), not the layer text engine; no per-word styling; with no line limit a 9:16 page still wraps to 7 lines at 172.8 px (existing). The official `@remotion/captions` package is not adopted (custom equivalent).
- **Shapes/Lottie/PiP layers**: not interleaved with text/image layers in one z-order; collision/quality checks use the base box, not the animated position; Lottie not rendered on the still stage; dotLottie unsupported; Pie, Heart, Spark, Callout shapes not offered. PiP layers: max 4, no entrance animation/effects, aspect chosen by the customer, no ducking.
- **Cuts**: replace trim, speed and freeze, are not applied on cut-out/follow-the-subject paths, no hold of the last frame, no video-frame thumbnails in the strip, lip sync/dub audio not re-cut.
- **Media**: keyframed speed ramps; audio pitch correction at 2x / 0.5x; Ken Burns and flip on PiP, full-frame and design roles; freeze with cut-out crop; no user slideshow of arbitrary pictures; collage tiles without an aspect hint and animated pictures ignore the focal point.
- **Effects**: only `lightLeak()` of `@remotion/effects` is used (cornerPin, tile and the rest are not); `LightLeak` itself is deprecated in 4.0.540. Preview-only techniques stay preview-only: viewer-cover backdrop blur, SVG `filter:url()` on arbitrary designs, radial-gradient masks, `mask-composite`; conic gradients not drawn by the web renderer; multi-stop smooth gradients deviate.
- **3D scene transitions** (flip, cube from `@remotion/transitions`) are not offered; export-compatible 2D approximations `flip-2d` / `cube-2d` are (TRN-003, slice parity3). The five flip designs use an approximation of the projection (48 strips).
- **Business**: no dedicated layer for owner name, testimonial, product/service names; email/handle vs offer not deduped; a host label wider than the card is cut mid-word; light/transparent logos on the end card not recoloured; `missing-glyphs` not auto-fixable.
- **netlify copy** `netlify/functions/_personalization/src/shared/personalization/` is a hand-maintained, already diverged subset; not synced.
- **Back-compat fixtures** cover only the commit before the text engine; later optional fields are unit-tested to load unchanged but projects saved by later slices are not a corpus.
- `closestAspectRatio` now returns 4:3 / 21:9 for such clips (behaviour change, tested).

## Known failures and open defects (not fixed)
- **Library animations: 107 of 665 ids are not PASS** (100 WEAK, 7 FAIL), all marked on their card in the Library panel ("Check the downloaded video" / "Cannot be added", Add disabled for FAIL). The 7 FAIL ids: 6 `mg:` (two Finance Explainer items need an image that is not shipped; `mg:17a91a44` renders blank; `mg:c8675840` taints the renderer canvas, not narrowed; 3 heavy items did not finish in the 150-420 s test limit) and `rui:cursor-path` (missing in the export). Weak clusters (31 mg, 22 rui, 11 tpl, 36 HyperFrames: handwriting `hw-*`, map blocks, others) were not diagnosed one by one. `starfield` 1 px stars have about 70% of the preview brightness. HyperFrames `visibility:hidden` is not compensated. Parity measured on frames, not live playback (ANI-006, ANI-001, ANI-007). Note: the task brief spoke of 124 weak/fail ids; the machine-written sweep (`LIBRARY_ANIMATION_VERIFICATION.json`) has 100 weak + 7 fail = 107, which is the figure used here.
- **Designs: 3 designs still above 1% preview-vs-export** (12 frames, 16:9): shatter-reveal 1.09, scene-shatter-reveal 1.27 (one pixel anti-aliasing hairlines along 36 rotated clipped fragments) and rve-rotating-carousel 1.16 (second card text and picture drawn over the front card in the export; not isolated with a probe). rve-ken-burns, rve-zoom-pulse and rve-image-comparison-slider are above 1% (up to about 1.2%) only with SVG pictures, because the renderer scales one bitmap where the browser re-rasterises an SVG; customer SVG logos would show it. The `logo-blur-reveal` fix (blur / sqrt(2)) is empirical. Zero designs exceed 5% (CAT-010, CAT-006).
- **Browsers**: Firefox 162.0.1 export limited-range colours are about 25/255 off in saturated areas; a 5 s 1080p export took 61.8 s vs Chromium 8.5 s (software GL). WebKitGTK needs the `AllowWebGLInWorkers` flag, writes 84 non-monotonic-dts warnings on the AAC stream and its audio is 48 ms late. Not run in Firefox/WebKit: 9:16 and 1:1, WebM, GIF, the ImageDecoder-absent fallback, the typography suites and live preview audio. Safari on macOS/iOS not run; no real GPU (CERT-004, CERT-005).
- **Simple Mode**: two design collisions stay report-only (the offer text over a picture, the website text over a design bullet): no clearing position exists inside the margin and cost cap (COL-008, WF-006). The headline collision is fixed.
- Non-ASCII contact names are downloaded as `download` by Chromium in the batch (not investigated).
- Upstream design copies under `templates/_upstream/` carry export-only props and re-pinned hashes (slices designs2/3, on purpose).
- Exporter stalls: three runs of the library sweep stalled without returning on some items; cause not found.
- One blob URL leaked per render by `mediabunny` (third party, not fixed). `ExactAnimatedImage` falls back to Remotion's `AnimatedImage` above 400 frames or 160 M pixels (half-length frame defect remains there).

## Not verified
- **Safari (macOS/iOS): not run.** Firefox 162.0.1 and WebKitGTK 2.52.6 ran one 16:9 project only; GIF (`gifenc`), WebM, 9:16 / 1:1, the `ImageDecoder` fallback and the typography suites are Chromium-only results.
- **Template audit**: one frame per case; thresholds tuned on the first run; no per-template animated MP4 export. Wide shapes (4:3, 21:9) full audit (older run): 847 pass, 20 fail, 9 blocked; only the nine formerly blocked designs were re-run there (54 pass).
- **Real source footage**: no run used real footage of people; subject detection, adaptive scrim, video presenter cut-out and sampled low-contrast paths are unit-tested or synthetic only (MED-003). Busy-footage evidence is a synthetic ffmpeg pattern.
- **Lottie untested features** (labelled with an amber warning, never claimed compatible): radial gradients, gradient strokes, matte modes 2-4, non-add or inverted masks, layer effects, 3D layers, embedded pictures, blend modes other than normal/10, text without embedded glyphs. Files above 400 KB are refused.
- **Journey**: business lookup and asset discovery stubbed from local fixtures; source clip 6 s; text checks are rectangle checks on decoded frames; batch failure and retry-of-failed proven in jsdom only; no larger real batch through the UI.
- **jsdom only**: layout-quality score UI, pre-export warning, Align/distribute in the typography ArrangePanel, AudioPanel and CaptionsPanel controls beyond the studio ones; the "unsupported format" disabled state; saved-styles bar clicking; Lottie warning text.
- **Motion**: library animations see above; separate music tracks across a transition untested; by-character stagger up to 2 px wider (kerning); trail mode on Lottie and text not decoded; export 6-10x slower while motion blur is enabled.
- **Exports**: 8-bit `plus-lighter` blends differ slightly; batch outputs: only the first file per perf run decoded; unequal-duration GIF through `ExactAnimatedImage` not run; memory is JS heap only (process RSS unreliable).
- **Performance**: single runs, indicative only; no GPU; real video/audio in a batch not measured; batches above 100 not measured; about +12 MB heap after GC not investigated.
- **Test suite**: see `test-run.json` for the last full run recorded in this folder.
- **Audio**: nobody listened to playback; the live Player's ramps are about 0.1 s late and the cause is not known (AUD-007). Real GPU not available.

## Licensing decision (recorded by the owner)

The owner states that the company is a one-person company and holds the correct Remotion licence for this use, so no licence blocker is open and no code change was made. The code reads the key from `VITE_REMOTION_LICENSE_KEY` in 7 export paths (INV-005, INV-006); `browserExport.ts` (video-agent-studio) and the export runner hard-code free-license. **Still open (not code):** the web renderer sends a fire-and-forget usage event to `www.remotion.pro` that includes the visitor's IP address, and the **privacy policy does not yet mention `www.remotion.pro`**. The licence terms themselves were not reviewed in this folder.

## Round 5 (slices final1, final2, final3 and the OpenHiggsBolt parity port)

Fixed, with the evidence in the slice reports (`slice-final1.md`, `slice-final2.md`, `slice-final3.md`):
- Live preview audio ramps trailed the sound by about 0.11 s; gain now follows the audio clock (worst ramp error 0.167 to 0.037). Still not listened to by a person.
- True text stroke now covers mixed-direction text; gradient text with character stagger works in preview and export (row layouts).
- Simple Mode report-only collisions were false positives from the opaque end card; the detector skips it, and real layers get joint moves and shrink-then-move corrections with preview and undo.
- Designs: SVG pictures are rasterised at 3072 px (rve-ken-burns 1.25 to 0.22, rve-zoom-pulse 1.09 to 0.19, rve-image-comparison-slider 1.07 to 0.63); rve-rotating-carousel 1.16 to 0.29 (the renderer ignores z-index, so an export-only back-to-front paint order is used).
- Library animations: 578 PASS / 85 WEAK / 2 FAIL of 665 (was 558 / 100 / 7). Only the 107 earlier non-pass ids and 20 random pass ids were re-swept.
- New Look > Stylize (RGB split, scanlines, pixelate) through `@remotion/effects`, verified preview against export.

Still open:
- shatter-reveal (1.09%) and scene-shatter-reveal (1.27%) differ only by glyph anti-aliasing; not fixed. The `logo-blur-reveal` fix is still empirical (isolated probes show no extra factor).
- Library: `mg:17a91a44` (blank export) and `mg:c8675840` (tainted canvas) fail; 85 items are weak; two heavy mg items take more than 400 s here.
- Mixed-direction text combined with stagger or justified still uses the old outline ring.
- Simple Mode: the cross-fade while the end card is below 90% opaque is not corrected; Apply-all inside the severe-issue warning closes it even when an unfixable severe issue remains.
- Firefox, WebKit and Safari were not run for these slices; nobody has listened to the audio.
- OpenHiggsBolt: 279 files still differ from remix-new-editor. The remix-only ones depend on gated, AI or network features and were left out on purpose. Its Next.js build is unverified because the `ai-agent` submodule cannot be fetched from this sandbox.

## Round 6 (slices final4 and final5)

Fixed:
- Mixed-direction text with character, word or line stagger gets the true stroke; the mixed-gradient thickness failure is fixed (gradient did not paint descender tails).
- The end-card fade window is measured at each layer's real visibility; the severe-export warning stays open after Apply-all and names unfixable issues (jsdom only).
- Library animations: 603 PASS / 62 WEAK / 0 FAIL of 665; 253 re-measured, 412 carried over from the earlier sweep. The two FAILs and both heavy items are fixed.
- Shatter-reveal settled frames 0.49 to 0.02 (the renderer draws text-shadow text twice).

Still open:
- `shatter-reveal` (1.09%) and `scene-shatter-reveal` (1.27%) worst frames are unchanged; cause documented as anti-aliasing in rotating fragments, not proven. `logo-blur-reveal` sqrt(2) fix stays empirical.
- Mixed-direction text with justified alignment still uses the ring (browser line breaks cannot be reproduced in an SVG copy; not probed). Lift and blur on mixed stagger units not covered.
- The end-card cross-dissolve itself is not corrected.
- 62 weak library items (about 50 not analysed), `rui:cursor-path`, three slow items unprofiled; no unit tests for the tile bake or swarm picture.
- Firefox, WebKit, Safari, human listening to audio, OpenHiggsBolt Next.js build.

## Round 7 (final7 to final9)
- Library animations: 630 PASS / 35 WEAK / 0 FAIL (final7 library mg/rui/tpl fixes, final8 HyperFrames fixes). Remaining WEAK: 21 from sweep-a (frosted-glass-wipe and transition-morph-shape clip at 50% instead of 57%; chromatic-aberration-wipe uses mix-blend-mode; c6508fa2 backdrop-filter; kb-cream-window; rui:counter tabular-nums; a2abdfc4, b30d07d4; tpl flip, chat and glass-card; several marginal glyph-edge rui ids; heavy mg 53dd0f34, 17a91a44, aa69b6e7, a9f9348f with a 5% glow difference) minus those that later passed, and 14 HyperFrames ids (avatar-group-hover, code-scroll, code-slice-hero, conic-progress-ring, hw-title, icon-morph-beat, magnetic-cursor, mk-placeholder-grid, oversized-cursor, perspective-marquee, rgb-glitch-text, tilt-card, yt-prism-title, zoom-through-transition). Three ids (dde936b2, 82cf935e, 30ff329c) pass but export in 5 to 7 minutes because of large-blur multi-layer text-shadow.
- Shatter designs: shatter-reveal 1.09% and scene-shatter-reveal 1.27% still above the 1.0% target. A rotated clip edge differs by about 526 px per fragment at 20 degrees (0 at 0 degrees) for overflow:hidden, clip-path inset and polygon alike. A mask replacement was tried in final11 and is worse; 82% of the mismatch is rotated glyph edges, not the clip (see slice-final11.md).
- Text: early-frame blur with an outline differs preview vs export for all text; bracket pairs in justified Arabic-first text have a stroke offset of about 3 css px.
- endCardLogoDelay now verified in a full MP4 decode (final11). Not verified: Firefox, WebKit, Safari for these slices; listening to audio.

## Round 8 (final10 to final13)
- Library animations: 650 PASS / 15 WEAK / 0 FAIL. Still WEAK: conic-progress-ring and hw-title (Inter tabular "1" foot and handwriting sub-pixel raster, canvas text cannot apply them); rui:chromatic-aberration-wipe (mix-blend-mode), rui:frosted-glass-wipe, mg:c6508fa2, tpl:free:lower-third-glass-card, rui:liquid-text-morph (need compositing of the content behind an element, not built); rui:counter (28%); rui:donut-chart (4.0/3.6% vs 3% gate); mg 17a91a44, 53dd0f34, aa69b6e7, b30d07d4 (glyph edges); mg:a9f9348f (blurred inset glow); mg:a2abdfc4 (image warp 5%). caret-swap measures 3.0-3.2% against the 3% gate before and after these changes.
- Shatter designs: shatter-reveal 1.09% and scene-shatter-reveal 1.27%. 82% of the differing pixels are glyph edges inside rotated fragments (export draws them slightly heavier); clip-path inset no change, mask worse (1.17 vs 0.84), separate shadow copy no better, no shadow far worse (4.17). Pre-rasterising fragments to a canvas not tried.
- Text: captions and the CTA label were not changed for Arabic bracket mirroring; blur-in not decoded as MP4.
- endCardLogoDelay verified in full MP4 exports (30 fps, 16:9, tone audio).

## Round 9 (final14 to final16)
- Shatter designs: both now under 1.0% worst sampled frame (shatter-reveal 0.84%, scene-shatter-reveal 0.97% with only 0.03 points of margin), export only, via a canvas path for the moving fragments (ShatterCanvasExport). Verified on decoded stills, not a full MP4; settled frames keep the DOM path (residuals 0.02% and 0.45%).
- Library animations: 653 PASS / 12 WEAK / 0 FAIL. Still WEAK: rui:frosted-glass-wipe, tpl:free:lower-third-glass-card (backdrop-filter edge behaviour unexplained), rui:liquid-text-morph (goo filter not built), rui:counter (3.3-3.6% vs 3%), mg:c6508fa2 (3.2/3.1%), rui:donut-chart (4.0/3.8/2.9%), mg 17a91a44, 53dd0f34, aa69b6e7 (glyph edges), b30d07d4, a2abdfc4 (not diagnosed), hw-title (handwriting glyph raster). Inter tabular-1 digits come from a static Inter OTF on the build machine, so that fix only applies to Inter. rui:slot-roll measured WEAK in a regression run but identically with the new code switched off; not re-measured in a full sweep.
- Export verification (Round 9, no product defect found): frame rates 24/25/30/60, 9:16/1:1/4:5 at 720p and 1080p, A/V sync 0.0 frame on a click/flash clip, audio mix within 0.016 of the audioMix curves, cancellation, WebM, VP8 and GIF. Not covered: real human speech or commercial music, source clips at 24/25 fps, cancel during the library pass, GIF through the UI. The PersonalizationPlayer fade-in starts about 0.2 s earlier than the export (found, not fixed).
- Not verified anywhere: Safari, Firefox, WebKit for these changes; listening to the audio.

## Round 10 (final17 to final19)
- Library animations: see LIBRARY_ANIMATION_VERIFICATION.md for the current counts. rui:frosted-glass-wipe, rui:liquid-text-morph, rui:counter, rui:donut-chart, mg:b30d07d4, mg:a2abdfc4 and rui:slot-roll now pass. tpl:free:lower-third-glass-card shows 0 mismatched px and trips only on a 1-level darker wash after the MP4 round trip (override candidate, none added). mg:c6508fa2 (3.2/3.1%), mg:17a91a44 (7.2/5.4%), mg:53dd0f34, mg:aa69b6e7 and hw-title stay weak; causes not found. caret-swap measures 3.04/3.24% against the 3% gate with every change reverted (pre-existing).
- Live audio fade-in: the 0.2 s early fade could not be reproduced in 7 free-running Player runs (fade points 0.25/1.45 s, same as export). A 500 ms main-thread stall before the voice-over mounts reproduces it (voice-over Audio starts 0.2-0.3 s late while the music keeps running); not the audio clock lead. No fix found.
- Studio captions: the Inter contextual alternate that raises a bracket touching a capital was lost when the exporter drew the bracket as its own token (107 -> 0 stray px); fixed with calt 0 on those words. Bidi: full UAX #9 levels (embeddings, overrides, isolates, marks) plus 187 math mirrors; 0 of 67 new browser strings wrong; typed LRO/RLO drawn as LRE/RLE; h-lro 72 hot px vs limit 60; 159 mirrored characters have no counterpart glyph here.
- Designs: shatter-reveal and scene-shatter-reveal worst frame 0.47-0.57 and 0.58-0.68 across 16:9, 9:16, 1:1 and 4:5; real MP4 checked at 16:9, 9:16 and 1:1 (at most 0.47%); a wrapped-word defect in the final14 canvas path (3.9-7.7% at 9:16 and 1:1) was found and fixed. Catalog sweep of 146 designs x 4 frames at 9:16 and 1:1: scene-gradient-text-sweep 1.56 and social-reel 1.48 (9:16, glyph-edge outlines), rve-masonry-gallery 1.17 and rve-matrix-rain 1.00 (1:1) remain above 1%. 4:5, 4:3 and 21:9 not swept over the catalog; 4 frames per design only. The earlier harness compared only the top 62% of a 9:16 frame (viewport bug, fixed).
- Not verified anywhere: Safari, Firefox, WebKit; listening to the audio.
- Build memory (Round 10): the production build's Vite step was pinned at `--max-old-space-size=6144` in package.json. Measured on the previous head (20690e4d8): passes at 6144, fails (heap out of memory) at 5632. On this round's head: fails at 6144, passes at 6656. So the build already ran within about 500 MB of its heap cap and this round's code pushed it over. The cap is now 7168. Peak RSS of the Vite step with a 13 GB cap was 7.8 GB (this head) and 8.3 GB (previous head), so a host with less than about 8 GB of memory may still fail; check the Netlify deploy preview.

## Round 11 (final20 to final24)
- Library: 661 pass / 4 weak / 0 fail. The four weak ones have the causes listed on ANI-006; none was overridden.
- Animated WebP export (dependency-free muxer), 2D flip and cube transitions, and an espeak-ng speech clip through the export were added in the matrix slice; flip/cube are 2D looks only (the renderer flattens perspective); the speech clip is synthetic, not a human voice; WebP fails with a message in browsers whose canvas cannot encode WebP (Safari). FX-009 moved to BLOCKED with reproduced numbers.
- Designs: social-reel 21:9 24.01% -> 0.22% and rve-title-split 21:9 1.06 -> 0.21, 4:3 0.83 -> 0.20 fixed. Still above 1% and not fixed (causes measured, slice-final23.md): rve-masonry-gallery 0.97-1.19 at all six ratios (Chromium snaps a transformed box in local space; the renderer's canvas clip() is not anti-aliased), scene-gradient-text-sweep 9:16 1.56 / 4:5 1.09, social-reel 9:16 1.52 (text y rounding explains the plain case only). 4:5, 4:3 and 21:9 swept over the catalog: all 146 designs render at every ratio.
- Live audio: voice-over lateness after a stall was a measurement artefact; gain automation freezing during a stall is a Remotion limit (see AUD-004).
- Bidi: see TXT-007.

## Round 12 (final25 to final27)
- Designs: rve-masonry-gallery is below 1.0 at all six ratios on the sampled frames (0.73-0.97; the canvas falls back to DOM cards in a scaled stage or with unsupported card content); social-reel 9:16 1.52 -> 0.91 on 4 frames but frames 28, 47 and 102 of an 8-frame check are 1.05, 1.05 and 1.16; scene-gradient-text-sweep 9:16 1.56 -> 0.54 and 4:5 1.09 -> 0.58, but its entrance spring (frames 14-30) is unchanged at 1.46-1.72 (9:16) and 1.17 (4:5 frame 22).
- Library: 663 effective pass / 2 weak / 0 fail (661 strict); hw-title and mg:53dd0f34 remain weak (causes in ANI-006).
- Bidi: see TXT-007. WebP and 2D transitions: see EXP-016 and TRN-003.

## Round 13 (final28 to final30)
- Designs, worst frame per ratio (every 3rd frame at 16:9, 9:16, 1:1; every 6th at 4:5, 4:3, 21:9): social-reel 0.20-0.54; scene-gradient-text-sweep 0.18-0.60 over its design frames; rve-masonry-gallery 0.74-0.98. Not fixed: scene-gradient-text-sweep 9:16 frames 111-126 (1.0-1.21) where the scene has ended and the headline overlay fades in at low opacity (scene-neon-sign 1.11 at 111); masonry text in a scaled stage, and cards with filter/border/box-shadow/url background still fall back; the scaled-stage masonry gain was measured only with a temporary hook; the stage-offset rounding likely applies to other scaled-stage adapters (untouched).
- Library: see ANI-006 (665 pass / 0 weak, 663 strict).
- Bidi: see TXT-007.
- Chromium only; frames sampled.

## Round 14 (final31 to final33)
- Library: 663 pass / 2 weak / 0 fail. camcorder-hud (export lacks the battery bar and nub, 385 px) and rui:neon-flicker-text (3153 px at 0.8 s) re-measured weak by the stratified re-verify of 161 ids (slice-final32.md); causes not isolated. code-scroll was a real editor-preview bug (font-ready callback ran after the Player scale was restored; fixed in BlockClip.jsx); rui:variable-font-morph was an artefact of a stale Inter registration in the persistent runner (libverify now uses fresh pages). mg:17a91a44 regression from final21 fixed (renderCompatFinal23). About 504 ids were not re-swept after final23.
- Designs: faded headlines drew the text shadow 3 times (export-only group marker added), generic stage rounding added, lib-lt lower thirds were undrawn on narrow frames (fixed). 146 designs at 16:9 and 9:16, 8 frames each: none above 1.0 (worst rve-matrix-rain 0.96). Masonry card borders, shadows, url backgrounds and filters now canvas-drawn (worst 0.97); inset shadows, dashed borders, clip-path, blend modes and layered backgrounds still on the DOM path.
- Batch downloads: Chromium saves non-ASCII a.download names as "download"; downloadFileName.ts gives ASCII, accent-folded or hashed names (not transliterated).
- Chromium only; frames sampled.

## Round 15 (final34 to final39)
- Library: 660 pass / 5 weak / 0 fail (656 strict). camcorder-hud and rui:neon-flicker-text fixed (renderCompatFinal24). Still weak, causes not found: hw-path-text, instagram-follow, tiktok-follow (export lacks the dark card; applyOpacityGroupCompat restores it but the trigger is unknown), mg:ss-step-list, stop-motion-cadence.
- Designs: rve-blinds-transition now flat bands (worst 16:9 0.65, 9:16 0.69); text-shadow alpha fix generic (canvas fillText patch); rve-matrix-rain, rve-title-split fixed; rotated snap for rve-polaroid-frame. camera-shake 21:9 frame 37 is 1.05 (1 px text-top rounding, regresses if fixed). Not fixed: translucent-text shadow residual on shatter-reveal, kinetic-word-stack, scene-gradient-text-sweep (different cause).
- Masonry cards: dashed borders (16:9 0.54), clip-path/path(), tiled and layered gradients (1.5-2.2%), child blend now canvas-drawn. Not exact: dotted borders (approximate), a card's own mix-blend-mode (needs a backdrop), tiled hard-edge gradients (1.5-2.2%), card border+shadow at 1:1 / 4:5 / 4:3 (1.1-1.4 on the test picture), url() background 1:1 checker (1.14).
- Audio: export measured against the source with real speech: 0 ms lag, ducking -10.41 dB vs -10.46 expected. The live Player duck stall cannot be mitigated without hooking @remotion/media's private GainNode.
- Browsers: Firefox 162 exports at 16:9 and 9:16 (text within 1.5 px, audio 0 ms, colour a few levels off). WebKitGTK export crashes in this VM; Safari untested.
- Bidi: number split and export offset fixed; three per-character cases, one embedding spanning a wrapped line in per-word mode, and one parenthesis case still above the gate.
- Round 16 (final43): those four are fixed (56 of 56 and 59 of 59 browser cases within the gate); open: Hebrew with `abc, (d) abc 1,234.5` in word entrance (1415 hot px); Japanese 9:16 overlay + caption MP4 frame 68-79 hot px; vendored upstream typewriters cut text by UTF-16 unit. Korean and Japanese captions that wrapped inside a word drew overlapping lines in the export: fixed. See slice-final43.md.
- Chromium only except as noted; frames sampled.
- Round 16 (final43): tiled gradients now exact (Blink picture-shader rule: tile bitmap at ceil device size, bilinear; variant 0.45 to 0.97 at six ratios). Card border + shadow 1.09 to 1.29 at 1:1 / 4:5 / 4:3 (edge pixel under a gradient background not reproduced). Card blend through the DOM fallback is 0.29 to 0.66 (no canvas needed). Dotted (N and start phase), url() 1:1 checker and camera-shake 21:9 remain. See slice-final43.md.

## Round 16 (final40 to final44)
- Library: 664 pass / 1 weak / 0 fail. Weak: mg:ss-step-list (0 mismatched px; the parity rule trips at 0.8 s from H.264 colour quantisation, a codec effect). mg:63ea06e3 and mg:49756343 still need the 1-px shift rule (whole card ~1 px right in the export, cause unproven).
- Masonry: tiled gradients now exact-ish (worst 0.45-0.97); a card's own mix-blend-mode needs no canvas path (DOM 0.29-0.66). Not fixed: dotted borders (Blink's dot count rule and start phase unknown), card border+shadow at 1:1 / 4:5 / 4:3 (1.09-1.26, anti-aliased edges under a gradient background), url() 1:1 checker (1.14), camera-shake 21:9 frame 40 (1.13; text is only 1448 of 30734 differing px).
- Text shadow: zero-blur shadows and gradient-text glow fixed; shatter-reveal differs only in anti-aliased edges of rotated translucent shards.
- Bidi/multilingual: per-character kerning, RLE across wrapped lines, `abc (d)` in Hebrew fixed (final36 suite 56/56, final27 59/59). Korean and Japanese captions overlapping lines in export fixed; CJK kinsoku wrapping added. Not fixed: Hebrew `abc, (d) abc 1,234.5` in word entrance (1415 hot px), Japanese 9:16 MP4 frame (68-79 hot px), upstream typewriter templates slice by UTF-16 (emoji break).
- Chromium only; fonts other than this machine's untested.

## Round 17 (final45 to final49)
- Shapes (slice-final45): personalization already had a shape layer; added heart, pie/ring, callout, drawn path, bar chart, motion along a path (SHP-101..104). Not done: shape-based masks, a badge kind, labelled charts; collision checks use the shape's base position, not its position along the path.
- Lottie and text backgrounds (final46): both already existed (the PKG-007/013/014/015 matrix rows were stale and are corrected); added brand recolouring and 3 first-party sample Lotties. Gradient colours cannot be recoloured; radial gradients, effects, 3D, pictures, matte modes 2-4 and dotLottie stay unchecked.
- Typography and quality (final47): added per-layer weight, italic, paragraph spacing, match widths, rotation input and layout-change review; italic+outline mismatch fixed. Not done: Apply all did not change the score where issues are review-level; match widths only moves wrapped multi-line text.
- Batch and export (final48): batch now honours the export settings; blob URL leak fixed; 4:3 and 21:9 added to extra shapes; transparent WebM added; GIF/WebP preview and download. Batch 1/10/25/50 videos at 720p: 24/335/348/480 s, 0 failures in 86 videos, peak RSS 2.9 GB, 0 AI requests. Not done: 100-video batch, single-render cancel re-proof, missing-logo case, web-font fetch count. Unsupported: transparent MP4/GIF/WebP, AV1/HEVC/MKV/MOV, kbps bitrate.
- Text background (final49): the gate failures were a PREVIEW paint-order bug (the box painted over words with no transform), fixed; justified backgrounds were one row high, fixed; justified paragraph spacing done; CTA text is one paragraph (newlines stripped). Outline 9:16 residual is anti-aliasing slivers (libverify mismatch 0-14 against gate 120). Not fixed: justified gradient at 9:16 (324 hot px, pre-existing).
- Chromium only.


## Round 18 (final50)
Dotted border rule found and drawn (floor length fit, pitch minus 0.01); card cover pictures drawn as Blink does (cardbs 1:1/4:5/4:3 now 0.70/0.68/0.52); camera-shake rotated-layer snapping (21:9 1.13 -> 0.68); justified gradient text 9:16 324 -> 0 px. Still open: url() background 1:1 checker 1.14 (round-up tiles), dotted <= 3 px on square boxes. See slice-final50.md.
