# Slice final2: designs still above 1% and the library animations

Remotion stays 4.0.540. No AI or paid calls. Every number below was measured in real Chromium (harness `tplfix-compare.mjs` for designs, `libverify.mjs` for the library). `matrix-rows.json` and `REMOTION_FEATURE_MATRIX.*` were not touched; proposals are at the end. Causes and probes: `BROWSER_RENDERER_COMPAT.md`, section "Slice final2". Evidence: `evidence/final2/`.

## 1. Designs (16:9, worst of 12 frames over the whole clip, preview screenshot vs `captureCompositionFrame`)

| Design | Before | After | What was done |
|---|---|---|---|
| rve-ken-burns | 1.25 | 0.22 | `rasterizeSvgImages` draws SVG pictures at 3072 px (was 1024) before the export, so the renderer scales a sharp bitmap |
| rve-zoom-pulse | 1.09 | 0.19 | same |
| rve-image-comparison-slider | 1.07 | 0.63 | same |
| rve-rotating-carousel | 1.16 | 0.29 | cause isolated: the renderer ignores `z-index`, so the 4 cards were drawn in DOM order. Export-only prop `paintBackToFront` puts them in depth order (upstream copy re-pinned in `starfieldUpstreamIntegrity.test.tsx`) |
| shatter-reveal | 1.09 | 1.09 (unchanged) | NOT fixed. The difference image (`evidence/final2/shatter-reveal-f81-diff-outline-only.png`) contains only glyph outlines: 36 clipped windows draw the same text with a one pixel anti-aliasing difference. Settled frames are 0.49 |
| scene-shatter-reveal | 1.27 | 1.27 (unchanged) | NOT fixed, same cause (settled frames 0.37 to 0.61) |
| logo-blur-reveal (already 0.00) | | 0.00 | The sqrt(2) factor is still empirical. Probes `f2-blur-*`, `f2-text-blur*` (block and text, opacity .99 and .3, `isolation`, group marker) show the renderer's blur equals the browser's when the element is not scaled, and is not scaled with `scale()` (already handled by `blur x scale`). No isolated case reproduces an extra 1/sqrt(2); with the factor at 1.0 the real design gives 0 to 1.71 % again (re-measured), at 0.707 it is 0.00 % at all 8 frames. Left as is and documented |

Raw: `evidence/final2/svg-pictures-before-1024.json`, `svg-pictures-after-3072.json`, `carousel-after.json`, `shatter-unchanged.json`. Cost of the SVG change: a 3072 px PNG data URL is made per SVG picture at export time (a logo is a few hundred KB); preview is untouched.

## 2. Library animations (665 ids)

Method: the same `libverify.mjs` (export through `exportPersonalizedVideo`/`addLibraryAnimationsToVideo`, 3 s 1080p, frames at 0.8/1.6/2.4 s vs the production preview layer). I re-ran all 107 non-PASS ids plus 20 random PASS ids (regression sample) with the final code; the other 538 PASS ids were NOT re-swept after this slice's compat changes (the compat only runs while rendering, but I cannot claim they are unchanged).

| kind | before pass / weak / fail | after pass / weak / fail |
|---|---|---|
| mg | 195 / 31 / 6 | 201 / 29 / 2 |
| rui | 145 / 22 / 1 | 151 / 17 / 0 |
| tpl | 107 / 11 / 0 | 113 / 5 / 0 |
| hf | 111 / 36 / 0 | 113 / 34 / 0 |
| total | 558 / 100 / 7 | **578 / 85 / 2** |

The regression sample (20 PASS ids) stayed PASS after one fix (a `addColorStop` offset below 0 in my first version broke `tpl:rve:spotlight-reveal`; clamped, re-run PASS; `mg:23f4a551` showed a spring-timing flake at 2.4 s and passed on re-run).

Shared causes found and fixed in `hyperframes/renderCompat.js` (all render-only, preview unchanged), each with a probe:
1. The compat ran once per mount; an animation that grows from 0 px (bars) was never measured. `CodeLayer` and `RemotionUiClip` now subscribe to the frame so it runs every frame (`rui:` clips also get `applyRenderCompat`, before only the visibility pass).
2. `background-color` under a translucent gradient is not painted: baked in as the bottom layer.
3. Colour to partly transparent gradients are blended straight (browser: premultiplied): `premultiplyGradient` (8 sub-stops), also used by the radial/linear baker.
4. `url(#id)` pointing to a filter/gradient in another inline svg is lost: `applySvgDefsCompat` copies the definitions (hand-drawn charts: `mg:38bd86e5` 458,939 differing px to 0).
5. svg `position: absolute; inset: 0` without size/viewBox keeps 300 x 150: `applySvgBoxCompat` (`rui:cursor-path` FAIL to WEAK: now drawn, a few px offset).
6. `mg:` image prop that is a bare id with no file (two Finance Explainer polls, `mg:4de08f53`, `mg:a75ac7ba`): replaced by a generated dark gradient picture (`withPlaceholderImages`); both PASS now. A real picture can still be chosen.

Newly PASS (20): decision-tree, stop-motion-cadence, mg:38bd86e5, mg:452d340f, mg:4a1c2bc0, mg:4de08f53, mg:588b4fb1, mg:a75ac7ba, rui:aurora-bg, rui:ecosystem-orbit, rui:image-expand, rui:sparkline-row, rui:split-screen, rui:transition-circle-reveal, tpl:free:bar-chart-anim, tpl:free:pixel-mosaic-transition, tpl:free:social-reel, tpl:free:transition-circle-wipe, tpl:rve:film-burn, tpl:video:LogoIntro.

The two heavy `mg:` items (`mg:2063446e`, `mg:5293af51`) were FAIL (timeout). With a 15 minute limit they export correctly (mismatch 0.1 to 0.2 %) but take 469 s and 547 s for 3 s on this shared 4-core box; they are marked WEAK with that reason in the UI.

The UI labels follow the merged JSON (`src/data/libraryAnimationVerification.json`, read by `preview/libraryCompat.ts`): 2 items remain "cannot be added".

## 3. Not done

- Still FAIL: `mg:17a91a44` (Type emphasis animation) exports blank. The structure (will-change, `translateX(-0%)`, scale, text-shadow, nested flex) was reproduced in probes `f2-te-*` and exports fine, so the cause is NOT found. `mg:c8675840` (Dial Chapter Card) taints the canvas: it contains an inline svg with `<foreignObject>`; hiding the foreignObject and mirroring it as HTML did not remove the taint, so I removed that attempt and the cause is not isolated.
- 85 WEAK remain (29 mg, 17 rui, 5 tpl, 34 hf). Known groups: handwriting `hw-*` (8, svg masks/paths), maps, GSAP-driven HyperFrames (`aurora-drift` etc., my compat does not reach their per-frame GSAP changes), mg items whose export lacks content I did not diagnose (e.g. `mg:1a4cd0c3` bars missing, `mg:3554d937` extra rounded border), `rui:confetti-burst`, `rui:cursor-path` (drawn, offset).
- shatter-reveal 1.09 and scene-shatter-reveal 1.27 (anti-aliasing of glyph edges).
- The 538 unsampled PASS ids were not re-swept.

## 4. Proposed matrix row changes (not applied)

- Designs: "16 designs still 1% to 3% off": now 14 of 16 at or below 1% worst frame (also with SVG pictures); remaining shatter-reveal 1.09 and scene-shatter-reveal 1.27 (edge anti-aliasing); rve-rotating-carousel 0.29 and the three SVG-picture designs 0.22/0.19/0.63 (SVG pictures rasterised at 3072 px).
- ANI-001 library animations: 665 ids, 578 PASS / 85 WEAK / 2 FAIL (from 558 / 100 / 7); evidence `evidence/final2/sweep2/`.

## 5. Files

`webExport.ts` (SVG_RASTER_SIZE), `templates/_upstream/rve-rotating-carousel/RotatingCarousel.tsx` + `designs/batch3h/RotatingCarouselDesign.tsx` + `starfieldUpstreamIntegrity.test.tsx`, `hyperframes/renderCompat.js` (+ tests), `remotion/codeLayer.jsx`, `remotionui/RemotionUiClip.jsx`, `cinegen/lib/occ/mg-templates.ts` (+ `__tests__/mg-placeholder-image.test.ts`), `harness/fx-probes.tsx` (group final2), `harness/libverify.mjs` (goto timeout), `harness/libverify-overrides.json`, the merged verification files.
