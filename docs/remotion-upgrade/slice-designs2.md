# Slice designs2: the 19 designs above 5% preview-vs-export difference

Branch `worktree-agent-a1e41fd134f047265` (based on `claude/remotion-upgrade-phase2-179740952425031`). Remotion stays at 4.0.540. No AI or paid calls, no new GitHub Actions, preview markup unchanged (all changes are export-only, selected by `useWebExportCompat()`).

## What is implemented

All 19 designs listed in `BROWSER_RENDERER_COMPAT.md` were reproduced in real Chromium (`harness/tplfix-compare.mjs`, `fxrun.mjs probes`, `designs2-dom.mjs`) and fixed through export-only variants. Causes found (several differ from the earlier doc):

- **Group opacity** (masonry, carousel, gallery-grid, zoom-through, shatter and scene-shatter fragments, ink-spread, pixel-mosaic fade, flip-page, gradient-text-sweep): the renderer applies opacity per descendant; `ExportGroupMarker` (an empty `mix-blend-mode: multiply` child, export only) makes it composite the layer as a group. The earlier doc's cause for ink-spread-transition (SVG filter) was wrong.
- **Sized / off-centre radial gradients** (spotlight, iris, social-reel, pixel-kit vignette): `outsideCircleStyle` (clip-path hole), `sizedRadial`, `sizedRadialPercent`.
- **`repeating-linear-gradient` scanlines** (pixel-kit: pixel-mosaic, pixel-waterfall, pourover): `stripeRects`.
- **box-shadow spread ignored** (visual-effect): SVG circle with `feGaussianBlur`.
- **Negative z-index** (floating-bubble-text): rim omitted in the export.
- **Parent `perspective` property** (community-chat): `perspective()` in the element's own transform.
- **Blur after transform** (image-zoom-reveal): blur radius multiplied by the scale.
- **Text-shadow painted under gradient text** (gradient-text-sweep, scene-gradient-text-sweep): accent mixed into the glyph gradient, glow via `offCenterRadial`.
- **Near-edge-on 3D flips** (card-flip-transition, flip-page-transition, rve-card-flip): `approximate: true` returns 48 vertical `matrix()` strips following the projection (`silhouetteOfFace`).
- **shatter-reveal headline** (`can tr...` for a 30-character headline): not by design; `MAX_TITLE_LENGTH` was an arbitrary 28 cap although the adapter already shrinks the font to fit. Raised to 48 (30 characters now show in full, 3 lines).
- Upstream copies under `templates/_upstream/` received additive export-only props or markers; their hashes in `starfieldUpstreamIntegrity.test.tsx` were re-pinned on purpose (the `rve-noise-grain` precedent), the headers say so, and the verbatim `upstream` hash was dropped for the six files that had one. `catalogBatch3a.test.tsx` accepts the new header sentence.

## How verified (measured)

- Whole catalog, 146 designs, 16:9, 6 frames each, real preview screenshot vs real export still: above 5%: 22 (after slice tplfix) to **0**; above 1%: 45 to **26**; 0 blocked, 0 capture errors; no design got worse by more than 0.5 points. The 19 designs: max before / after (%) spotlight 96.15 / 0.42, iris 91.92 / 0.43, social-reel 63.30 / 0.25, pixel-mosaic 33.05 / 0.00, visual-effect 31.05 / 0.01, masonry 26.82 / 0.93, carousel 22.81 / 0.52, scene-shatter 15.48 / 1.20, floating-bubble 12.19 / 0.13, pixel-waterfall 11.97 / 0.11, image-zoom-reveal 9.71 / 2.21, scene-gradient-text-sweep 8.89 / 3.06, shatter-reveal 8.70 / 0.93, community-chat 8.61 / 0.13, pourover 7.99 / 0.00, zoom-through 7.59 / 0.63, gallery-grid 7.52 / 0.74, ink-spread 7.05 / 0.37, gradient-text-sweep 6.23 / 2.30.
- Flip designs, 40 frames each: card-flip-transition max 0.68%, flip-page-transition max 0.49%, rve-card-flip max 0.40%, rve-blinds-transition max 2.62% (the near-edge-on frames were 4 to 14% before).
- 1752-case audit re-run: 1689 pass / 0 fail / 63 blocked, identical to before (the audit does not measure pixel parity).
- Gallery thumbnails, pixel level, 30 sampled cards of 134: 30 of 30 non-blank, 30 of 30 animate on hover (`harness/thumb-pixels.mjs`).
- Unit tests: `webExportCompat.test.ts` (new helpers), `webExportVariants.test.tsx` (16 tests including a 30-character shatter headline). `npx vitest run src/features/personalization` result is given in the final report of the slice.
- Evidence: `evidence/designs2/` (compare JSON, before/after montages, thumbnail JSON, gzip of the audit raw).

## NOT done, and why

- Samples are 6 frames per design (40 for flips); a frame between samples could still be above 5%.
- 26 designs remain between 1.08% and 3.11% (list in `BROWSER_RENDERER_COMPAT.md`). Residuals of gradient-text-sweep are glyph-edge anti-aliasing. The cause of rve-title-split, scramble-text, rve-cross-dissolve and the other already-below-5% designs was not investigated.
- Flip strips are an approximation of the 3D projection, not an exact draw; the renderer still cannot draw an edge-on 3D plane.
- Thumbnail pixel check covers 30 of 134 overlay cards; intro/outro galleries were checked by DOM only.
- The same 28-character headline caps remain in social-reel, gradient-text-sweep, scene-gradient-text-sweep and floating-bubble-text; `scene-shatter-reveal` keeps its 22-character business-name cap.
- Nothing was pushed and no PR was opened (per the brief).
