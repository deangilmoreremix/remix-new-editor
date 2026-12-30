# Slice final14: shatter designs brought under 1.0%

Measured in real Chromium with `harness/tplfix-compare.mjs` (preview screenshot vs `captureCompositionFrame`, 16:9, mismatch = summed RGB difference > 40). Probes: `harness/glyphrot.mjs`, `harness/domvscanvas.mjs`, `harness/clipprobe.mjs`.

## Result (worst frame, whole clip)
| Design | before | after |
| --- | --- | --- |
| shatter-reveal | 1.09% (frame 43) | 0.84% (frame 48; 29 frames sampled, most 0.5-0.7) |
| scene-shatter-reveal | 1.27% (frame 34) | 0.97% (frame 48; 29 frames sampled, most 0.85-0.89, settled 0.37-0.45) |
Settled frames are unchanged (DOM path). 10 other designs (one at a time, 4 frames over the clip): rve-masonry-gallery 0.97, rve-gallery-grid 0.61, rve-image-carousel 0.53, rve-zoom-through 0.68, ink-spread-transition 0.35, gradient-text-sweep 0.47, rve-title-split 0.81, social-reel 0.29, logo-blur-reveal 0.01, visual-effect 0.01 (worst %); none uses the changed code.

## Causes found with probes (not a clip or mask problem)
1. A faded element is composited as a group by the web renderer: it is rasterised axis-aligned into a layer and that bitmap is drawn through the rotation (a resample). Single rotated glyph, opacity .7 + group marker: 617 px differ at 20 deg and 137 deg, 0 px at 0 deg; the same glyph without a group: 0 px (`glyphrot.mjs`).
2. A glyph with `text-shadow` is drawn twice (renderer source: shadow pass `fillText`, then plain `fillText`), so edge coverage c becomes 1-(1-c)^2: 817 px at 0 deg, ~900 px rotated, one glyph.
3. A rotated `overflow:hidden` clip: a browser pixel-snaps the clip rect (round each edge) in the element's own space and then rotates it. A canvas clip with the raw fractional rect differs by 390-750 px per box; with the snapped rect 0-64 px for most boxes (`clipprobe.mjs`).
4. Canvas `fillText` itself equals DOM text, rotated, translated, shadowed or faded: 0 px (`domvscanvas.mjs`, `CLIP=0 SH=1`).

## Fix (export only; preview markup unchanged)
While exporting and `progress < 1` (fragments moving) `ShatterReveal` draws the fragments on one canvas (`webExportCompat/ShatterCanvasExport.tsx`, pure helpers in `shatterCanvas.ts`): each fragment is drawn rotated natively (snapped clip, snapped tile gradient, each word once with `ctx.shadow`, the shadow offset turned with the element) into a layer composited 1:1 at the fragment opacity. Words are positioned from a hidden, unrotated DOM copy of the tile (so the design's scoped CSS, font fitting and wrapping still apply), using the renderer's baseline rule snapped to a whole pixel (scene-shatter-reveal 1.00 -> 0.88 at frame 34). Falls back to the old DOM fragments when the tile background is not a plain linear gradient or colour. Settled frames keep the DOM path with the separate shadow copy.
Intermediate numbers (shatter-reveal frame 43): canvas with raw clip 1.10% (clip edges 12.4k px, glyph edges 10.4k px, down from 18.5k); with snapped clip 0.65%.

## Tests and checks
`__tests__/shatterCanvas.test.ts` (7), `webExportVariants.test.tsx` (new shatter canvas test, group-marker test no longer lists shatter), pin of `shatter-reveal/ShatterReveal.tsx` re-pinned in `starfieldUpstreamIntegrity`. `npx vitest run src/features/personalization`: 6548 passed; 2 timeouts under machine load (libraryAnimationsPanel, stepChooseVideoDemos) passed in isolation. `npm run check:docs` up to date.

## Not done
- jsdom cannot draw the canvas; the canvas text and gradient are verified only in real Chromium stills (no full MP4 of the shatter designs; not run in Firefox/WebKit).
- Export scale below 1: the canvas is 1x frame size and is scaled down by the renderer (not measured).
- Frames 48-50 (fragments almost home) are the worst (0.84 / 0.97); scene-shatter-reveal has only 0.03 points of margin.
- Settled-frame residuals (0.45% scene, 0.02% shatter) unchanged.

## Proposed matrix row changes (not applied)
- Text designs shatter-reveal 0.84% and scene-shatter-reveal 0.97% worst frame: PASS at the 1.0% target (was WEAK 1.09 / 1.27).
- Add note: the web renderer resamples rotated faded groups and draws shadowed glyphs twice; the export draws the moving fragments on a canvas.
