# Web-renderer compatibility table (Phase 19)

What the in-browser export (`@remotion/web-renderer`, `renderStillOnWeb` / `renderMediaOnWeb`, Remotion 4.0.540) draws the same as the live preview (Remotion `Player`), what it draws with a caveat, and what it does not draw. Every row names the probe that proved it and what the product does about it.

How the probes work: `docs/remotion-upgrade/harness/fx-probes.tsx` defines each technique as a small composition. `fxrun.mjs probes` mounts it in the live Player (screenshot) and exports the same frame through the production `captureCompositionFrame`; `fxcompare.py` computes **parity** (mean absolute RGB difference preview vs export, 0..255; 0.00 to 0.5 is rasterisation noise) and **effect** (how much the output differs from a neutral frame, preview vs export). A row is "works" when the export effect tracks the preview effect and parity is at the noise floor. Slice `tplfix` added the probes marked (new); the rest were measured earlier (slice `fx`, see `effects-export-matrix.md`), their numbers are quoted from there.

Evidence for the new probes: `evidence/tplfix/compat-probes/probes-*.jpg` (preview | export pairs) and `probes-metrics.json`. The web renderer's behaviour was also confirmed against its source (`node_modules/@remotion/web-renderer/dist/esm/index.mjs`: `getPreTransformRect`, `invertProjectivePoint`, `isScaleTooBig`, the gradient and mask paint paths).

Legend: **works** = export matches the preview. **caveat** = works under a stated condition. **unsupported** = the export draws something different or nothing; the "alternative" column says what the product does.

## Table

| Area | Technique | Status | Probe (parity; effect preview / export) | Alternative the product provides |
|---|---|---|---|---|
| HTML | divs, flex/grid layout, text, images, fonts (web fonts loaded before the frame) | works | every design in the 1752-case audit takes a real export still (`TEMPLATE_VERIFICATION_MATRIX.md`); `neutral` 0.00 | - |
| CSS | `border-radius` + `overflow: hidden`, `clip-path: circle()/polygon()/inset()` | works | `rounded-clip` 0.04, `clip-circle` 0.10, `clip-polygon` 0.09 | - |
| CSS | `clip-path: path(evenodd, "...")` (a hole) | works | transition-circle-wipe export 0 to 0.11% pixels differing from the preview (whole transition) | used as the export-only replacement for the radial-gradient mask, `irisHoleClipPath` |
| Transform (2D) | rotate, skew, scale, translate, `matrix()`, `transform-origin` | works | (new) `tf-2d` 0.01, `tf-matrix` 0.01, `tf-origin` 0.00 | - |
| Transform (2D) | individual `rotate` / `scale` / `translate` properties | works | (new) `tf-individual` 0.01 | - |
| Transform (3D) | `transform: perspective(Npx) rotateY(a)` on the element itself | caveat | (new) `t3d-persp-fn` 0.04; `t3d-flip-fn-50` 0.06; but `t3d-95-noop` (85 deg) parity 4.49 and `t3d-75-noop` 13.42: the renderer draws nothing once the frame corners back-project past the plane horizon (about 70 degrees at perspective 900 px in a 640x360 frame, nothing from 72) | `rotateYForWebRenderer` weakens the perspective just enough for the frame to stay drawable, and at edge-on drops to a plain `rotateY()`; applied automatically in export only |
| Transform (3D) | `perspective` CSS **property** on a parent | unsupported | (new) `t3d-persp-prop` parity 8.93 (effect 21.2 preview vs 19.0 export: the child is rotated but drawn without perspective) | `perspectiveTransform` writes it as `perspective()` in the child's transform, with the vanishing point translated to the parent's centre |
| Transform (3D) | `transform-style: preserve-3d` | unsupported | (new) `t3d-flip-prop-155` 54.78 and `t3d-flip-none-155` 52.58 (effect 57.8 vs 6.6) | card flips are written with each face carrying its own `perspective() rotateY()` (`t3d-flip-fn-nopreserve-155`: 0.04 parity with `backface-visibility`) |
| Transform (3D) | `backface-visibility: hidden` | caveat | (new) `t3d-bf-single-self` 0.00, `t3d-bf-two-self` 0.00 (judged from the element's OWN transform); `t3d-bf-single-parent` and `t3d-bf-parent-not-flat` 0.09 against an effect of 6.6: a parent's rotation is not seen by the child | each face rotates itself (front `a`, back `a + 180`) so the renderer can cull the hidden one |
| Transform (3D) | 3D with opacity | works | (new) `t3d-opacity-60` 0.46, `t3d-opacity-parent` 0.23, `t3d-opacity-bg-alpha` 0.10 | - (the 85 deg case shares the horizon limit above) |
| SVG | inline `<svg>`: path, fill and stroke, gradients, `clipPath`, `mask`, `<text>` | works | (new) `svg-inline` 0.01 | - |
| SVG | `filter: url(#id)` (feTurbulence displacement, feOffset RGB split, feMorphology) | unsupported | `split-svg-filter` effect 4.05 preview vs 0.00 export; ink-spread-transition 7% of pixels differ in a whole-catalog run | stacked colored text copies / `text-shadow` offsets (`split-text-stack` 0.00, `split-text-shadow` 0.18); no automatic fallback for ink-spread (see below) |
| SVG | feTurbulence rect as film grain | works | `grain-svg` 0.00 | canvas grain tile is the one wired into the Look panel (`grain-canvas` 0.00) |
| Filter | `filter`: brightness, contrast, saturate, hue-rotate, grayscale, sepia, invert, blur | works | `effects-export-matrix.md` section 2: parity 0.01 to 0.69 (blur: export softens about 13% less) | - |
| Filter | `filter: drop-shadow()` / glow | works | `drop-shadow` 0.01 (88.5 / 88.5), `glow` | - |
| Filter | `backdrop-filter: blur` | unsupported | `backdrop-blur` parity 9.63, effect 14.9 vs 6.6 (the export keeps only the tint) | blur a duplicate of the footage with `filter: blur` inside a clip (documented, not built); the viewer "cover" strip is flagged preview-only |
| Shadow | `box-shadow`, `text-shadow` | works | `box-shadow` 0.06, `text-shadow` 0.30 | - |
| Blend | `mix-blend-mode` multiply, screen, overlay, soft-light, color-dodge, difference, plus-lighter | works | `blend-*` parity 0.07 to 0.25, effects identical | - |
| Mask | `mask-image: linear-gradient` | works | `mask-linear-x2` / `mask-gradient` 0.01 | - |
| Mask | `mask-image: radial-gradient` | unsupported | `mask-radial` parity 26.85, export effect 0.00 (the mask is ignored and the unmasked picture is drawn) | raster PNG mask (`mask-png-url` 0.01, used by the soft-masked picture style); clip-path hole for iris/circle wipes |
| Mask | `mask-image: url(svg)` | unsupported | `mask-svg-url`: renderer error "Expected a raster image, but received Content-Type image/svg+xml" | raster PNG mask |
| Gradient | `linear-gradient`, 2 stops or hard stops | works | `gradient-multistop` shows 9.03 for 4 smooth stops (later stops compressed, effect 52.3 vs 46.5); 2-stop and hard-stop 0.00 / 0.01 | keep smooth gradients to 2 stops where the match matters |
| Gradient | `radial-gradient` centred, default size | works | `css-radial` 0.05; `canvas-vignette` 0.00 | - |
| Gradient | `radial-gradient` off-centre (`at 30% 40%`) or sized (`circle 120px at ...`) | unsupported | (new) `gradient-radial-2` parity 163.41 (effect 97.7 vs 100.1: nothing or a wrong fill); rve-film-burn 92% of pixels differ before the fix | `offCenterRadial`: a centred gradient in a moved box with the stops rescaled (used by `FilmBurnExport`) |
| Gradient | `conic-gradient` | unsupported | (new) `gradient-conic` parity 132.89 (nothing drawn) | none built; a grep of `templates/` finds no registered design that uses `conic-gradient` (only the compat helper's comment) |
| Opacity | `opacity` < 1 on a parent that has overlapping children (slice designs2) | caveat | `d2-op-*` probes: parity 7.07 (plain) to 0.03 with the marker; 18.6 to 0.19 on the second probe. Source: the renderer applies opacity per element and per descendant, so overlapping children show what is beneath them; only an element with a descendant whose `mix-blend-mode` is not `normal` is composited as one isolated group (`getElementsNeedingIsolation`) | `ExportGroupMarker` (`webExportCompat/ExportGroupMarker.tsx`): an empty 1x1 `mix-blend-mode: multiply` child, rendered only in the export, so the faded layer is drawn as one group. Fixed: `FadeOut` (ink-spread-transition and others), masonry, gallery-grid, carousel, zoom-through, shatter fragments, gradient-text-sweep, flip-page |
| Shadow | `box-shadow` **spread** radius (slice designs2) | unsupported | source: `draw-box-shadow` reads offsetX, offsetY and blur only; visual-effect (bokeh discs, `0 0 Bpx Spx`) differed 31% | an inline `<svg>` circle grown by the spread with its own `feGaussianBlur` (blur radius B = sigma B/2), composited as one faded group; visual-effect 31.05 to 0.01 |
| Filter | `filter: blur()` on an element with `border-radius` | caveat | the renderer clips the blurred result to the border radius, so the soft edge is cut off (visual-effect before the fix: 12 to 13%) | an SVG-internal `<filter><feGaussianBlur>` is rasterised by the browser and is drawn correctly (probes `d2-*`) |
| Filter | `filter: blur(b)` on a scaled element | caveat | the canvas filter blur is applied after the transform, so the export blurs b while a browser blurs b x scale (rve-image-zoom-reveal 9.7%) | the export variant multiplies the blur radius by the scale; 9.71 to 2.21 |
| Stacking | negative `z-index` | unsupported | `rve-floating-bubble-text`: the `z-index: -1` rim is ignored and painted over the bubble (12.2%) | the export omits the rim (`omitRim`); 12.19 to 0.13 |
| Text paint | `text-shadow` on `background-clip: text` gradient text | caveat | a browser paints the shadow OVER the transparent-fill gradient (the glyphs gain about 18% of the accent colour), the renderer paints it under; gradient-text-sweep 6.2 to 8.9% | the export variant mixes the accent 18% into the glyph gradient colours (`mixTowardsHex`) and draws the ambient glow with `offCenterRadial`; 8.89 to 3.06 and 6.23 to 2.30 (the rest is anti-aliasing of the glyph edge, see the last image of `evidence/designs2/after-2.jpg`) |
| Gradient | `repeating-linear-gradient` | unsupported | (new) `gradient-repeating` parity 75.84 (drawn as a smooth wrong gradient) | none built; use hard-stop `linear-gradient` bands. Used by the scanline overlays of `pixel-kit` and `scramble-text` (upstream, hash-locked), whose export differs slightly (listed under Not fixed) |
| Gradient | canvas gradient with `transparent` | caveat | source: canvas gradients interpolate `transparent` through black (non-premultiplied) | fade to the same colour at alpha 0 (`fadeToSelf`) |
| Text paint | `background-clip: text` gradient text, `-webkit-text-stroke` | works | (new) `text-bgclip` 0.00, `text-stroke` 0.00 | - (the `gradient-text-sweep` designs still differ in the export; the cause is not reproduced to one technique, see "Not fixed") |
| Image | `<img>`, `object-fit`, data URLs, remote CORS-clean images | works | pictures in every design and the layout stills (`EXPORT_VERIFICATION.md`) | - |
| Video | footage `<Video>` / `@remotion/media` | works with caveat | real MP4 exports (`EXPORT_VERIFICATION.md`: h264 + aac, 1920x1080, 150 frames, `ffmpeg -f null` decodes clean) | needs a browser with WebCodecs; the export is gated by `isWebExportSupported` (`BROWSER_COMPATIBILITY_MATRIX.md`) |
| Audio | `<Audio>` tracks: start, trim, volume, fade, mute, mix, loop, ducking | works | `audio-verification.md`: measured on decoded PCM, click onset within 1 ms of expected, gains exact | - |
| Lottie | `@remotion/lottie` | works with caveat | `effects-export-matrix.md` section 4: the hand-written spin-square sample exports (`lottie-f15`, `lottie-f45`); arbitrary third-party Lottie files are unverified | validation caps size at 400 KB and rejects external pictures/fonts |
| Motion blur | `@remotion/motion-blur` `CameraMotionBlur`, `Trail` | works with caveat | `camera-motion-blur` parity 0.30 (export slightly darker), `trail` 0.02 | - |
| Light leaks | `@remotion/light-leaks` | works | `light-leak` 0.00 (93.6 / 93.6) | - |
| Canvas | 2D `<canvas>` (grain, vignette) | works | `grain-canvas` 0.00, `canvas-vignette` 0.00 | - |
| WebGL | `<canvas>` with a WebGL context | works | (new) `webgl-canvas` 0.00 (triangle shader drawn in the export) | - |

## How the unsupported techniques are handled in the product

1. **Export-only variants, chosen automatically.** `useWebExportCompat()` (in `templates/designs/webExportCompat/compat.ts`) is true only inside the web renderer (`useRemotionEnvironment().isRendering`; false in the Player and in the gallery thumbnails). Many designs pick a structure the renderer can draw (the first six are the older variants; the rest are slice designs2, listed under "Fixed" below): `rve-blinds-transition` (slats turned with the weakened perspective, axis x), `card-flip-transition`, `flip-page-transition`, `rve-card-flip` (per-face `perspective() rotateY()`), `rve-film-burn` (centred gradients), `transition-circle-wipe` (clip-path hole). The preview markup and the artistic design are unchanged; nothing is renamed. `forceWebExportCompat(true)` exists so the variants can be tested and screenshotted in the preview.
2. **Near-edge-on 3D flips (slice designs2).** The renderer draws nothing once a 3D face's horizon crosses the frame (the `perspective()` variants weaken or flatten the perspective on those frames, which differed 4 to 14%). The three flip variants (`card-flip-transition`, `rve-card-flip`, `flip-page-transition`) now pass `approximate: true` to `rotateYForWebRenderer`: when the true perspective cannot be drawn, the face is drawn as 48 vertical 2D `matrix()` strips with polygon clip-paths that follow the true projection (width, height and keystone), and a back-facing face is hidden (`silhouetteOfFace`). Measured at every third frame of the whole 120-frame preview (`evidence/designs2/compare-flips-after.json`): card-flip-transition max 0.68%, flip-page-transition max 0.49%, rve-card-flip max 0.40%, rve-blinds-transition max 2.62% (before: 4 to 14% on the near-edge-on frames; flip-page frames 58 to 72 were 5.6 to 15.8%). The strips are an approximation of the projection, not an exact one; an exact 3D draw is still not possible in the renderer.

## Slice designs2: the 19 designs that differed more than 5% (before / after)

Same method before and after: `harness/tplfix-compare.mjs all --n 6` (146 designs, 16:9, 6 frames spread over the first 120 frames, real preview screenshot vs the real `captureCompositionFrame` still, a pixel counts when the sum of the RGB differences is above 40). Maximum share of differing pixels over the sampled frames. Raw data: `evidence/designs2/compare-all-shard{0,1,2}.json` (after), `evidence/tplfix/compare-reports/after-*.json` (before); montages `evidence/designs2/{before,after}-{1,2}.jpg` (preview | export | pixels that differ).

Causes proven by a probe above: `rve-spotlight-reveal` and `rve-iris-transition` (sized `radial-gradient(circle Rpx at 50% 50%)` layer, not drawn; observed in the pair images, an export variant with a clip-path hole is the planned fix, upstream files are hash-locked so it needs a variant like the five above), `ink-spread-transition` (SVG filter by URL), `community-chat` (parent `perspective` tilt), `rve-image-zoom-reveal` (blur not applied in the export in the compared frames), `social-reel` (contains off-centre `radial-gradient(120% 80% at 50% ...)`). The others (masonry, carousel, mosaic, bokeh, bubbles, waterfall, pourover, zoom-through, gallery-grid, gradient-text-sweep, shatter) were measured but their cause was NOT investigated; shatter is visibly a tone difference (white text is slightly brighter in the export) with identical layout. All of them stay selectable and export a non-empty, correctly laid out frame (1752-case audit); none is marked fixed.

| Design | Before % | After % | Cause (reproduced in real Chromium) and fix |
|---|---|---|---|
| rve-spotlight-reveal | 96.15 | 0.42 | sized `radial-gradient(circle Rpx at 50% 50%)` outside layer not drawn; export-only `outsideStyle` = solid fill with a clip-path hole (`outsideCircleStyle`), hidden once the hole covers the frame |
| rve-iris-transition | 91.92 | 0.43 | same |
| social-reel | 63.30 | 0.25 | two off-centre / sized radial gradients inside the upstream (stage and player vignette); `sizedRadial` (centred gradient in a moved box, stops scaled) on a solid root |
| pixel-mosaic-transition | 33.05 | 0.00 | `pixel-kit` CRT scanlines (`repeating-linear-gradient`) and off-centre vignette, plus `FadeOut` group opacity; `stripeRects`, `sizedRadialPercent`, group marker |
| visual-effect | 31.05 | 0.01 | `box-shadow` spread ignored; SVG circle with `feGaussianBlur` under the disc |
| rve-masonry-gallery | 26.82 | 0.93 | group opacity of the tile layers |
| rve-image-carousel | 22.81 | 0.52 | group opacity |
| scene-shatter-reveal | 15.48 | 1.20 | group opacity of overlapping fragments |
| rve-floating-bubble-text | 12.19 | 0.13 | negative z-index rim ignored; omitted in the export |
| pixel-waterfall-cycle | 11.97 | 0.11 | pixel-kit CRT overlays |
| rve-image-zoom-reveal | 9.71 | 2.21 | blur applied after the transform (not scaled) |
| scene-gradient-text-sweep | 8.89 | 3.06 | text-shadow tint under gradient text, ambient glow gradient, opacity group |
| shatter-reveal | 8.70 | 0.93 | group opacity of the fragments |
| community-chat | 8.61 | 0.13 | parent `perspective` property; `perspective()` in the element's own transform |
| pourover-drip-fill-gauge | 7.99 | 0.00 | pixel-kit CRT overlays |
| rve-zoom-through | 7.59 | 0.63 | group opacity of the two scenes |
| rve-gallery-grid | 7.52 | 0.74 | group opacity |
| ink-spread-transition | 7.05 | 0.37 | the earlier doc cause (SVG filter by URL) was WRONG: the drawn SVG filter renders fine; the difference was `FadeOut` / after-label group opacity |
| gradient-text-sweep | 6.23 | 2.30 | as scene-gradient-text-sweep |

Whole catalog (146 designs, 0 blocked, 0 capture errors, 6 frames each): designs above 1%: 48 before slice tplfix, 45 after it, **26 now**; above 5%: 25 before slice tplfix, 22 after it, **0 now**. No design got worse by more than 0.5 points than its slice-tplfix value (compared programmatically). The designs still above 1%, with their maxima: rve-title-split 3.11, scramble-text 3.07, scene-gradient-text-sweep 3.06, rve-blinds-transition 2.60, gradient-text-sweep 2.30, rve-cross-dissolve 2.24, rve-image-zoom-reveal 2.21, rve-pulsing-text 2.15, camera-shake 2.14, rve-pixel-transition 2.14, rve-fade-through-black 2.13, rve-image-comparison-slider 2.12, brito-logo-intro 2.10, particle-snow 2.10, rve-geometric-patterns 2.08, rve-morph-transition 2.06, lib-lt-side-rule 2.03, brito-captioned-short 1.88, rve-rotating-carousel 1.78, lib-lt-accent-underline 1.60, rve-letterbox-reveal 1.51, rve-bounce-text 1.25, neon-sign 1.21, scene-shatter-reveal 1.20, rve-ken-burns 1.19, rve-zoom-pulse 1.08.

## Slice designs3: the residual 26 designs, 12 frames over the whole clip

New measurement, stricter than before: `harness/tplfix-compare.mjs all --n 12 --span full` (146 designs, 16:9, 12 frames spread over the WHOLE duration of each design, so entrance, settled and exit are all sampled; the earlier runs sampled only the first 120 frames). Raw data `evidence/designs3/compare-all-full12-after.json` (per design: max %, frame of the max, max before the generic opacity fix). Result: **above 5%: 0; above 2%: 7; above 1%: 16** (was 32 above 1% and one design, `rve-photo-stack`, at 8.63% on the same 12-frame method before the changes below); 0 blocked, 0 capture errors; no design worse than 0.3 points than before.

Causes proven in real Chromium (preview screenshot vs `captureCompositionFrame`):

| Design | Before % | After % | Proven cause and fix |
|---|---|---|---|
| scramble-text | 3.07 | 0.26 | The adapter's scoped stylesheet `... > div:first-child span { font-size: Npx !important }` was meant for the headline span. The web renderer wraps the label's text nodes in spans of its own, so the bracketed label was drawn at headline size in the export (visible in the pair images: a 60 px green label, wrapped, over the headline). Selector narrowed to `> div:first-child > div:last-child > span` (the Scramble span is the only direct span of the last div). Preview unchanged. |
| rve-title-split | 3.28 | 0.82 | A browser paints `text-shadow` under a transparent-fill outline text (the glow shows inside the letters); the renderer paints no shadow for a fully transparent text colour (and a shadow with a 1/255 alpha fill was tried: no change, a canvas shadow is scaled by the fill alpha). The upstream copy got an additive `exportGlowCopy` prop; with it the outlined line also carries a blurred copy of the text in the glow colour. The remaining 0.8% is on the solid line. |
| rve-photo-stack | 8.63 | 0.26 | Group opacity (see next row), the card's own fill showed through the picture while the card fades in. |
| brito-promo | 4.74 | 0.61 | Group opacity. |
| parallax-pan | 3.52 | 0.42 | Group opacity (headline at less than full opacity drawn at full strength). |
| kinetic-word-stack | 2.77 | 0.33 | Group opacity: the root fades to 92% at the end; the preview text is #eee, the export pure white. |
| brito-captioned-short, lib-lt-accent-underline, particle-snow, rve-cross-dissolve, rve-fade-through-black, rve-pixel-transition, rve-morph-transition, rve-geometric-patterns, rve-film-burn (and others) | 1.5 to 2.3 | under 1 | Group opacity: **text and children inside an element with `opacity < 1` are drawn at full strength by the renderer**, so every fading title is brighter in the export. |

**Generic group-opacity fix** (`designs/webExportCompat/ExportOpacityGroups.tsx`, mounted once per design layer and scene in `PersonalizationComposition`; renders nothing in the Player, the gallery thumbnails and the preview): in the export only, after each frame it appends the same empty 1x1 `mix-blend-mode: multiply` marker that `ExportGroupMarker` uses to every element whose opacity is below 1, so the renderer composites that element as a group like a browser. It replaces the per-design markers for every design at once. Two designs got WORSE with it and are listed in `OPACITY_GROUPS_OPT_OUT` (measured): `promo-cta` (the entering CTA pill, `overflow: hidden` with a skewed sheen child that reaches outside, was not drawn and the sheen appeared outside the box: 0.18% to 1.04%) and `lower-third` (0.47% to 1.16%); they keep the renderer's own per-descendant opacity (0.18% and 0.47% max).

Still above 1% (max over the 12 frames, frame of the max): camera-shake 3.03 (43), scene-gradient-text-sweep 2.85 (76), rve-image-zoom-reveal 2.24 (56), gradient-text-sweep 2.24 (68), rve-pulsing-text 2.18 (81), rve-image-comparison-slider 2.12 (81), brito-logo-intro 2.10 (31), rve-blinds-transition 1.91 (56), logo-blur-reveal 1.71 (19), thinking-bubble 1.48 (6), scene-shatter-reveal 1.27, rve-ken-burns 1.25, neon-sign 1.21, rve-rotating-carousel 1.16, shatter-reveal 1.09, rve-zoom-pulse 1.09. What was found about them (documented, not fixed):

- **camera-shake**: differences are one-pixel lines and glyph edges everywhere; a best sub-pixel shift of the export reduces the difference by only 7%, so it is not a translation; cause not identified.
- **scene-gradient-text-sweep, gradient-text-sweep**: glyph-edge anti-aliasing and the 18% tint approximation (see slice designs2).
- **rve-image-comparison-slider**: at frame 81 the preview shows the business-name label ("Smith & Sons Plumbing and Heati...") over the "before" half while the export shows only the "Before" label; cause not isolated.
- **rve-pulsing-text, brito-logo-intro, logo-blur-reveal**: blurred halo or blurred text differs in extent (the earlier note "export blurs about 13% less" is consistent); a compensating blur factor was not built because it was not calibrated.
- **thinking-bubble, rve-blinds-transition, rve-image-zoom-reveal, scene-shatter-reveal, rve-ken-burns, neon-sign, shatter-reveal, rve-zoom-pulse, rve-rotating-carousel**: not investigated further this slice (all between 1.09% and 2.24%).

Samples are 12 frames per design, not every frame.

### Headline caps (28 characters)

`social-reel` (`truncateText(..., 28)`), `gradient-text-sweep` (and `scene-gradient-text-sweep`, same adapter; cap 32) and `rve-floating-bubble-text` (`fitChars(..., 28)`) cut a long headline. Now: social-reel and gradient-text-sweep cap 48 (slot `maxLength` in the editor raised from 28 / 32 to 48, shatter-reveal's slot from 28 to 48 too, which the earlier fix had left at 28 so the field still refused a 30-character headline); the floating bubble shrinks its type (down to 2.2 rem over two lines) to fit up to 48 characters instead of cutting at 28. Verified in real export stills with the 30-character medium headline "Same-day repairs you can trust": social-reel shows "Same-day repairs you can trust" over three lines (accent on "trust"), gradient-text-sweep over two lines, the bubble "Same-day repairs you / can trust", shatter-reveal over three lines; export vs preview at the frames shown: social-reel 0.14 to 0.38%, gradient-text-sweep 1.45 to 2.12% (glyph edges, see above), floating bubble 0.09 to 0.13%, shatter-reveal 0.49%.

Also found and fixed: social-reel's invented "318" comment count (hidden in the preview by `visibility: hidden` on a scoped selector) was DRAWN in the export, because the renderer ignores `visibility`; the rule now also sets `opacity: 0` and a transparent colour. Verified in the export still.

## Slice designs4: the 16 designs that were still 1.09 to 3.03%, causes proven with probes

Method: `harness/tplfix-compare.mjs <out> <ids> --n 12 --span full` (real preview screenshot vs real `captureCompositionFrame`, 12 frames over the whole clip, same metric as before: a pixel differs when the summed RGB difference is above 40). Each cause below was isolated with a probe (a one-element change, or the `harness/fx-probes.tsx` group `designs4`, `d4-svgop-*`) before the fix. Raw numbers: `evidence/designs4/compare-16-*.json`.

New proven renderer facts (all measured in Chromium):

| Technique | Browser | Web renderer 4.0.540 | Handling |
|---|---|---|---|
| `opacity` on an inline `<svg>` element | applied once | applied TWICE (opacity 0.5 exports as 0.25; probes `d4-svgop-svg`, `-svg-transform`, `-single`; `opacity` on a `<g>`, `fill-opacity`, `stroke-opacity` and on a wrapper `div` are exact: `-g`, `-strokeop`, `-div`) | `compensateSvgOpacity` in `ExportOpacityGroups` writes sqrt(opacity) on every svg element, export only; camera-shake passes the opacity to `stroke-opacity` instead |
| Stylesheet rules that target elements inside an `<svg>` (`svg text { font-size }`) | applied | not applied (the svg is serialised alone), presentation attributes are | `ExportSvgAttributes` writes the attributes (neon-sign) |
| `box-shadow` spread radius | drawn | ignored (known), the blur is drawn | pulsing-text draws the halo as an SVG circle in the export |
| `text-shadow` on a `background-clip: text` (transparent fill) headline | accent glow | drawn with the glyph colours (pale halo, 2.24% vs 0.35% with no shadow) | gradient-text-sweep draws the glow as a blurred accent copy behind the headline, export only |
| `text-shadow` | drawn once | density about 1.9x at the soft edge (rve-image-comparison-slider label) | export uses alpha a with 1-(1-a)^2 = original |
| `filter` plus `clip-path` on one element | filter, then clip | clip, then filter (the drop shadow is cut off) | brito-logo-intro: clip on an outer element, filter on the inner |
| Element with `opacity` and `filter: blur()` | sigma as written | the blur is about sqrt(2) times wider (probe by factor: 1.0 gives 1.71%, 0.7 gives 0.00% at frame 19 of logo-blur-reveal; the reason is not isolated, the factor is empirical) | logo-blur-reveal: export blur = blur x scale / sqrt(2) |
| `radial-gradient(circle at X% Y%)` off centre | drawn | nothing (known) | helper `offCenterRadial` now also used by brito-logo-intro |
| Scaled content in an `overflow: hidden` frame that has a `border` and a radius | content clipped to the padding box | content clipped to the border box, painted over the border (1-3 px ring, 1.5%) | rve-image-zoom-reveal redraws the border on top, export only |
| `z-index: 1` on an element inside an absolutely positioned clip-path layer | above the layer's siblings | painted in document order | rve-image-comparison-slider draws the lifted label once more after the clipped layer, export only |
| Pictures that are SVG files, drawn scaled (rve-ken-burns, rve-zoom-pulse, rve-image-comparison-slider) | re-rasterised crisp at every scale | drawn as one bitmap and scaled | not a code defect: the harness fixtures are SVG pictures. With PNG pictures the same two designs measure 0.00% at all 12 frames (`--raster 1`). Customer SVG logos/pictures would show up to about 1.2% glyph-edge outlines |
| Weakened 3D perspective (rve-blinds-transition) | slats keep the design height | slats come out short | `slatHeightRatio` scaleY on the flattened slats |

Result, worst of 12 frames, 16:9 (before is from `evidence/designs3/compare-all-full12-after.json`; after with the default SVG test pictures / with PNG test pictures):

| Design | Before | After (SVG pictures) | After (PNG pictures) | Cause |
|---|---|---|---|---|
| camera-shake | 3.03 | 0.93 | 0.93 | svg opacity squared (rays) |
| thinking-bubble | 1.48 | 0.01 | 0.01 | svg opacity squared |
| neon-sign | 1.21 | 0.01 | 0.01 | svg-internal CSS not exported |
| rve-pulsing-text | 2.18 | 0.67 | 0.67 | box-shadow spread ignored |
| rve-blinds-transition | 1.91 | 0.60 | 0.59 | short slats |
| brito-logo-intro | 2.10 | 0.03 | 0.04 | off-centre gradient, filter/clip order |
| scene-gradient-text-sweep | 2.85 | 0.40 | 0.39 | text-shadow with gradient text |
| gradient-text-sweep | 2.24 | 0.47 | 0.47 | text-shadow with gradient text |
| rve-image-zoom-reveal | 1.66 | 0.72 | 0.15 | border painted under clipped content |
| rve-image-comparison-slider | 1.61 | 1.07 | 0.54 | lifted label, text-shadow x1.9, SVG pictures |
| logo-blur-reveal | 1.71 | 0.01 | 0.01 | blur width (empirical sqrt(2)) |
| rve-ken-burns | 1.25 | 1.25 | 0.00 | SVG picture re-raster limitation |
| rve-zoom-pulse | 1.09 | 1.09 | 0.00 | SVG picture re-raster limitation |
| scene-shatter-reveal | 1.27 | 1.27 | 1.27 | not fixed (below) |
| rve-rotating-carousel | 1.15 | 1.16 | 1.15 | not fixed (below) |
| shatter-reveal | 1.09 | 1.09 | 1.09 | not fixed (below) |

Not fixed and why: shatter-reveal / scene-shatter-reveal (36 rotated, clipped fragments): the whole residual is a hairline along fragment and glyph edges (anti-aliasing of rotated polygon clips; the difference image is edge-only), no area differs. rve-rotating-carousel frames 6 and 43: in the difference image the second card's text and picture are drawn over the front card in the export (a draw-order difference of the 3D carousel; this reading comes from the images, it was not isolated with a probe); not attempted.

## Not fixed (remaining, honest list)

- **Nothing is above 5% in the sampled frames.** Sampling is 6 frames per design (and 40 frames for the four flip designs), not every frame, so a frame between the samples could still be higher; this table is evidence for those frames only.
- The 26 designs listed above are between 1.08% and 3.11%. The residual in the ones inspected (gradient-text-sweep, scene-gradient-text-sweep) is glyph-edge anti-aliasing and the 18% tint approximation; the cause of the others (rve-title-split, scramble-text, rve-cross-dissolve and so on) was NOT investigated, they were already at this level before this slice. They stay selectable.
- rve-spotlight-reveal frame 53 (mid-animation) was 2.39% in an earlier n=8 run, the n=6 maximum is 0.42%; the flip strips are an approximation of the projection (max 0.68% measured), not an exact draw.
- `ApertureGrille` of `pixel-kit` and `scramble-text` scanlines were not changed (no measured need).
- The 28-character headline cap that made shatter-reveal show `can tr...` was raised to 48 in the adapter (it already shrinks the font to fit; a 30-character headline now shows in full over 3 lines). The same 28-character caps still exist in `social-reel` (`truncateText(..., 28)`), `gradient-text-sweep` / `scene-gradient-text-sweep` and `rve-floating-bubble-text` (`fitChars`); they were not changed in this slice.

## Cross-check with the official docs (slice docsapi)

`REMOTION_DOCS_REVIEW.md` section 2 compares every row above with `docs_client-side-rendering_limitations.txt` (Remotion 4.0.550 docs; we run 4.0.540). Agreements: all rows except the three below. Contradictions, all explained by version (the installed 4.0.540 source has no code for them): the docs list CSS `perspective` / `perspective-origin` / `transform-style` as supported (we measure them unsupported), radial and conic `mask-image` as supported (we measure `mask-radial` unsupported) and `filter: url(#svg)` for `feColorMatrix` / `feGaussianBlur` / `feOffset` as supported (our probe uses `feBlend`). Keep every workaround until a re-probe on an upgraded renderer. New probes in the same slice (`evidence/docsapi/probes*/`, Chromium 158): `@remotion/effects` `lightLeak()` on `<Solid>` and `blur()` on `<HtmlInCanvas>` export at parity 0.00 (works); `crossZoom()` / `blurSlide()` transitions mid-way parity 0.00 (works); `HtmlInCanvasMotionBlur` exports the box unblurred (no motion blur reaches the file).

## Slice final2: SVG pictures, carousel paint order, library-animation render compat (probes in `harness/fx-probes.tsx`, group `final2`)

| Renderer fact (measured in Chromium 1243, 4.0.540) | Probe / evidence | Handling |
|---|---|---|
| SVG pictures are drawn as one bitmap and scaled; the export rasterised them at 1024 px | `evidence/final2/svg-pictures-before-1024.json` / `-after-3072.json` | `rasterizeSvgImages` now draws the SVG at 3072 px (longest side) before export. Worst of 12 frames: rve-ken-burns 1.25 to 0.22, rve-zoom-pulse 1.09 to 0.19, rve-image-comparison-slider 1.07 to 0.63 |
| z-index is ignored for absolutely positioned siblings (3D carousel cards drawn in DOM order) | `evidence/final2/carousel-after.json` | export-only `paintBackToFront` prop (cards put in z order in the DOM). rve-rotating-carousel 1.16 to 0.29 (worst of 12) |
| A fragment edge hairline on rotated `overflow: hidden` windows (shatter-reveal 1.09, scene-shatter-reveal 1.27) | `evidence/final2/shatter-reveal-f81-diff-outline-only.png`: the difference image holds only glyph outlines, no filled area | NOT fixed: one pixel anti-aliasing of the same glyphs drawn by 36 clipped windows; settled frames are 0.49 and 0.37 |
| `filter: blur(b)` + opacity does NOT double the blur (the earlier guess for the logo-blur-reveal factor 1/sqrt(2)) | probes `f2-blur-*`, `f2-text-blur*`: block and text, opacity .99 and .3, `isolation`, a group marker: export and browser edge widths equal (30 px = 30 px); with `scale(1.5)` the export blur is NOT scaled (30 px vs 46 px), which the existing `blur x scale` already handles | The extra 1/sqrt(2) in logo-blur-reveal is still needed (factor 1.0: 0 to 1.71 %, 0.707: 0.00 % at all 8 frames, re-measured) and is NOT explained by any isolated cause; documented as empirical |
| `linear-gradient` between a colour and a PARTLY transparent colour is blended straight (browser: premultiplied) | `f2-grad-black30`: 11 levels mean difference. (`red -> transparent` happens to match: `f2-grad-transparent`) | library animations: `premultiplyGradient` splits each such pair into 8 premultiplied sub-stops |
| A `radial-gradient` stop with a `%` position (`transparent 70%`) is ignored (stays solid) | `f2-radial-transparent`, `f2-radial-fixed` | already baked to a PNG by `applyBackgroundCompat`; its canvas gradient now uses the same premultiplied stops |
| `background-color` under a `background-image` gradient is NOT painted | `f2-bgcolor-under-grad`: a #c050a0 element came out as the page behind it | `applyBackgroundCompat` bakes the colour in as the bottom layer when a gradient layer is partly transparent |
| `url(#id)` to a filter / gradient defined in ANOTHER inline svg is lost (each svg is serialised alone) | the grain rect of the hand-drawn charts exported as a flat grey sheet | `applySvgDefsCompat` copies the referenced definitions into the svg that uses them. `mg:38bd86e5`: 458,939 differing px to 0 |
| An svg with `position: absolute; inset: 0`, no size and `overflow: visible` keeps its 300 x 150 box | `rui:cursor-path` was missing from the export | `applySvgBoxCompat` (no viewBox only) gives it the parent's size; the route and cursor are drawn now (a few px offset remain) |
| The library compat ran once per mount, not per frame, so anything an animation grows from 0 px (bars) was never measured | `mg:452d340f` 28,800 differing px to 58 | `CodeLayer` and `RemotionUiClip` subscribe to the frame, so the compat re-runs on every frame |
| `mg:` image props whose default is a bare id with no file ("52fdeacd8c") stopped the export | two Finance Explainer polls | such a value is replaced by a generated dark gradient picture (`withPlaceholderImages`) |
