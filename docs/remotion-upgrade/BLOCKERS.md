# Blockers and open items (reconciled with every slice report, final state of the branch)

Merged from the "NOT done" lists of every `slice-*.md` (typo, avcap, fx, motion, catbatch, layers, biz, cert, media, tplfix, journey, docsapi, vlayers, exportui, designs2, typo2, export2, ui3, designs3). Status of each capability: `REMOTION_FEATURE_MATRIX.md` (row ids below). Anything listed under "Not built", "Known failures" or "Not verified" is NOT DONE or NOT VERIFIED.

## Resolved since the first version of this file (no longer open)
- **Export**: H.264/AAC MP4, WebM VP9/VP8, PNG and JPEG still, animated GIF (decoded; EXP-001, EXP-003, EXP-006, EXP-010), 20 s exports with A/V sync (EXP-013, AUD-009), 4:3 and 21:9 at 720p/1080p (ASP-003).
- **Export settings UI** (resolution, fps, format, quality, stills; EXP-005, EXP-014) and **Advanced "Render and download (no AI)"** (WF-002 gap, now WF-004). **fps keeps the clip duration** (EXP-011). **Library animations honour resolution and quality** (EXP-012).
- **Media**: multiple video layers / picture-in-picture (MED-010), cuts and sequence with a waveform strip (MED-011, MED-016), animated WebP and unequal-duration animated pictures (MED-012, `ExactAnimatedImage`), collage focal point (MED-014), PiP from a file with a real stage frame (MED-015), background removal ran for real (MED-013), trim/speed/freeze/flip/Ken Burns/focal point/GIF (MED-001..009).
- **Typography and captions**: saved text styles (TYP-009), true SVG text stroke for solid and gradient text (TYP-011), CTA pill outline/shadow/opacity (TYP-012), outline and shadow on gradient/translucent text (TYP-013), Studio caption `maxLines`, shrink and one-line pieces (CAPT-008), Studio caption typography controls (CAPT-010), U+2011/hyphen in RTL text (ML-019), typography harness at all six aspect ratios (1,551 assertions, 0 failed).
- **Effects**: rim glow now exports like the preview (FX-007), `lightLeak()` from `@remotion/effects` as an opt-in light-leak engine (FX-010), `StaticLookFx` unit test (FX-011), `ExportOpacityGroups` (EXP-015).
- **Lottie**: 12 real third-party files rendered through the product; compatibility classifier and amber warning for the untested features (LOT-003, LOT-005).
- **Template catalog**: designs above 5% preview-vs-export: 19 -> 0 (CAT-006); every gallery thumbnail checked at pixel level (CAT-007); headline caps 48 (CAT-008); audit 1689 pass / 0 fail / 63 blocked (CAT-002).
- **Quality**: "Apply safe corrections" no longer darkens text (COL-009); design-collision detector (COL-008).
- **Library animations**: 145 of 147 HyperFrames items rendered through the production export path; 9 missing pinned assets vendored (ANI-001).
- **Licensing**: recorded below. **Docs review** against remotion.dev (4.0.550 pages fetched by the coordinator) done: `REMOTION_DOCS_REVIEW.md`.

## Environment blockers
1. `https://www.remotion.dev/docs` did not resolve for the agent tools; the coordinator fetched 31 pages with curl and slice `docsapi` reviewed them. Pages not fetched (per-effect pages, web-renderer browser-support details, licence eligibility text) are not reviewed.
2. `www.remotion.pro` (licence telemetry) is blocked by the sandbox proxy; renders still complete, logs are noisy.
3. Only headless Chromium 158 (Linux, no GPU) is installed in `/opt/pw-browsers`. **Firefox and WebKit/Safari are not installed**, so nothing was run in them (CERT-004 BLOCKED, `BROWSER_COMPATIBILITY_MATRIX.md`). Every result in this folder is Chromium only.
4. No audio device: **audible live-preview playback was never listened to** (AUD-007 BLOCKED).
5. The repo's pinned Playwright cannot find its own Chromium; the harness uses `/opt/pw-browsers/chromium` via `CHROMIUM_PATH`.
6. Root `tsc -p tsconfig.json` is not usable (pre-existing syntax errors in `packages/layout`, `packages/tokens`); changed files were type-checked individually.
7. `eslint` on the `.mjs` harness files reports Node/browser globals; the harness is outside `npm run lint`.
8. Harness port clash: another agent's vite held port 5324, so slice vlayers used 5341/5342 and slice ui3 5333 (harness only).

## Not built (NOT_STARTED / NOT DONE)
- **True text stroke for word-by-word entrance, stagger, RTL / mixed-direction, justified and CTA text** (TYP-014): these still draw the outline as the old ring of hard text-shadows. Very thick outlines on thin glyph counters look slightly different; translucent text still shows the inner half of the stroke through the fill.
- **Animated WebP as an export format** (EXP-016). GIF is built but limited (EXP-010): 480 px wide, 12.5 fps, 400 frames (32 s) max, no audio, disabled for library-animation projects, verified by harness and decode (not by clicking the real UI), result shown as an image.
- **Blob PiP export** (MED-017): a picture-in-picture layer added from a local file was not exported in the harness (the export page cannot read the tab's blob); blob layers do not survive a reload. Link-based layers are export-verified.
- **Real human voice / lip-sync clip** (AUD-010): sync proofs use a synthetic click track and ffmpeg-synthesised speech-like bursts.
- **Justified text** uses one browser-wrapped box, not measured rows (TYP-010, TXT-005). Fit text uses a `layoutText` bisect, not the official `fitText`/`fitTextOnNLines`/`fillTextBox`: compared on 21 strings, official worse or equal, so not replaced (TXT-002, INV-004).
- **Multilingual limits**: non-Latin scripts and emoji depend on host fonts (this machine only; tofu where a script has no font); Tamil, Bengali, Georgian, Armenian, Khmer, Tibetan and other scripts not run; no kinsoku enforcement beyond the browser; Arabic drawn in a regular-weight fallback at weight 800; per-character stagger on Thai/Indic text and captions not run; mixed-direction text loses the per-word lift.
- **Studio captions**: layout is the Studio's own (`layoutCaptionFrame`), not the layer text engine; no per-word styling; with no line limit a 9:16 page still wraps to 7 lines at 172.8 px (existing). The official `@remotion/captions` package is not adopted (custom equivalent).
- **Shapes/Lottie/PiP layers**: not interleaved with text/image layers in one z-order; collision/quality checks use the base box, not the animated position; Lottie not rendered on the still stage; dotLottie unsupported; Pie, Heart, Spark, Callout shapes not offered. PiP layers: max 4, no entrance animation/effects, aspect chosen by the customer, no ducking.
- **Cuts**: replace trim, speed and freeze, are not applied on cut-out/follow-the-subject paths, no hold of the last frame, no video-frame thumbnails in the strip, lip sync/dub audio not re-cut.
- **Media**: keyframed speed ramps; audio pitch correction at 2x / 0.5x; Ken Burns and flip on PiP, full-frame and design roles; freeze with cut-out crop; no user slideshow of arbitrary pictures; collage tiles without an aspect hint and animated pictures ignore the focal point.
- **Effects**: only `lightLeak()` of `@remotion/effects` is used (cornerPin, tile and the rest are not); `LightLeak` itself is deprecated in 4.0.540. Preview-only techniques stay preview-only: viewer-cover backdrop blur, SVG `filter:url()` on arbitrary designs, radial-gradient masks, `mask-composite`; conic gradients not drawn by the web renderer; multi-stop smooth gradients deviate.
- **3D scene transitions** (flip, cube from `@remotion/transitions`) not offered (TRN-003 BLOCKED by the web renderer). The five flip designs use an approximation of the projection (48 strips).
- **Business**: no dedicated layer for owner name, testimonial, product/service names; email/handle vs offer not deduped; a host label wider than the card is cut mid-word; light/transparent logos on the end card not recoloured; `missing-glyphs` not auto-fixable.
- **netlify copy** `netlify/functions/_personalization/src/shared/personalization/` is a hand-maintained, already diverged subset; not synced.
- **Back-compat fixtures** cover only the commit before the text engine; later optional fields are unit-tested to load unchanged but projects saved by later slices are not a corpus.
- `closestAspectRatio` now returns 4:3 / 21:9 for such clips (behaviour change, tested).

## Known failures and open defects (not fixed)
- **camcorder-hud library animation FAILS to export** ("drawImage ... OffscreenCanvas with a width or height of 0"; the export refuses it, not investigated) and **starfield is WEAK** (576 px of change) (ANI-007, ANI-001).
- **Library items not rendered by any check**: the RemotionUI catalog (217 items) and the template catalog (138 items) were only sampled (3 items); motion graphics (`mg:`, `/occ-templates`) were not rendered (ANI-006). Library preview in `code-preview.html` was not compared with the export. The sweep exporter stalled on some items in three runs (cause not found).
- **16 designs still differ 1.09% to 3.03% between preview and export** (CAT-010; camera-shake 3.03% cause not identified; rve-image-comparison-slider shows a different label; blur extent differs for pulsing-text, brito-logo-intro, logo-blur-reveal). 12 frames per design, 16:9 only. Zero designs exceed 5%.
- **63 design/aspect cases stay blocked** (21 pairs of 9 designs without 9:16 / 4:5 / 1:1): bypassing the check passes the audit (80 of 81) but the stills are letterboxed or clipped, so they were not unblocked; needs a per-design vertical layout (CAT-009).
- **Simple-run journey**: after a scripted headline drag the headline stays over the third bullet of the added design and "Apply all safe corrections" does not clear it (status "Review required") (WF-006). Design collisions are only reported, never moved (COL-008).
- **Simple step 1 shows "No logo found yet"** after Advanced find-my-brand although the assets exist (WF-005).
- Non-ASCII contact names are downloaded as `download` by Chromium in the batch (not investigated).
- Upstream design copies under `templates/_upstream/` carry export-only props and re-pinned hashes (slices designs2/3, on purpose).
- Exporter stalls: three runs of the library sweep stalled without returning on some items; cause not found.
- One blob URL leaked per render by `mediabunny` (third party, not fixed). `ExactAnimatedImage` falls back to Remotion's `AnimatedImage` above 400 frames or 160 M pixels (half-length frame defect remains there).

## Not verified
- **Firefox and WebKit/Safari: not run at all**; GIF (`gifenc`), `ImageDecoder` (animated WebP), `OffscreenCanvas`, WebCodecs behaviour are Chromium-only results.
- **Template audit**: one frame per case; thresholds tuned on the first run; no per-template animated MP4 export. Wide shapes (4:3, 21:9) audit: 847 pass, 20 fail, 9 blocked.
- **Real source footage**: no run used real footage of people; subject detection, adaptive scrim, video presenter cut-out and sampled low-contrast paths are unit-tested or synthetic only (MED-003). Busy-footage evidence is a synthetic ffmpeg pattern.
- **Lottie untested features** (labelled with an amber warning, never claimed compatible): radial gradients, gradient strokes, matte modes 2-4, non-add or inverted masks, layer effects, 3D layers, embedded pictures, blend modes other than normal/10, text without embedded glyphs. Files above 400 KB are refused.
- **Journey**: business lookup and asset discovery stubbed from local fixtures; source clip 6 s; text checks are rectangle checks on decoded frames; batch failure and retry-of-failed proven in jsdom only; no larger real batch through the UI.
- **jsdom only**: layout-quality score UI, pre-export warning, Align/distribute in the typography ArrangePanel, AudioPanel and CaptionsPanel controls beyond the studio ones; the "unsupported format" disabled state; saved-styles bar clicking; Lottie warning text.
- **Motion**: library animations see above; separate music tracks across a transition untested; by-character stagger up to 2 px wider (kerning); trail mode on Lottie and text not decoded; export 6-10x slower while motion blur is enabled.
- **Exports**: 8-bit `plus-lighter` blends differ slightly; batch outputs: only the first file per perf run decoded; unequal-duration GIF through `ExactAnimatedImage` not run; memory is JS heap only (process RSS unreliable).
- **Performance**: single runs, indicative only; no GPU; real video/audio in a batch not measured; batches above 100 not measured; about +12 MB heap after GC not investigated.
- **Test suite**: see `test-run.json` for the last full run recorded in this folder.

## Licensing decision (recorded by the owner)

The owner states that the company is a one-person company and holds the correct Remotion licence for this use, so no licence blocker is open and no code change was made. The code reads the key from `VITE_REMOTION_LICENSE_KEY` in 7 export paths (INV-005, INV-006); `browserExport.ts` (video-agent-studio) and the export runner hard-code free-license. **Still open (not code):** the web renderer sends a fire-and-forget usage event to `www.remotion.pro` that includes the visitor's IP address, and the **privacy policy does not yet mention `www.remotion.pro`**. The licence terms themselves were not reviewed in this folder.
