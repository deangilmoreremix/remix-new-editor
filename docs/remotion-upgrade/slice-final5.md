# Slice final5: shatter designs, library animation FAILs and WEAKs

Branch `worktree-agent-ad3b3371280feb8b3` (from `claude/remotion-upgrade-phase2-179740952425031` at 09489d377). Remotion 4.0.540, real Chromium, port 5362.
Evidence: `docs/remotion-upgrade/evidence/final5/` (sweep reports `sweep-*.json`, shatter before/after JSON, one difference image).

## 1. shatter-reveal / scene-shatter-reveal (worst of 12 frames, `tplfix-compare.mjs --n 12 --span full`)

| design | before worst | after worst | settled frames before | settled frames after |
|---|---|---|---|---|
| shatter-reveal | 1.09 (frame 43) | 1.09 (frame 43) | 0.49 | 0.02 |
| scene-shatter-reveal | 1.27 (frame 34) | 1.27 (frame 34) | 0.37 to 0.61 | 0.37 to 0.45 |

Both are still ABOVE 1.0 at their worst frame. NOT solved.

Found and fixed: the renderer draws text with a `text-shadow` TWICE (once with the shadow, once plain), so glyph edges come out heavier than a browser's single draw. In export, once the title has settled (`progress >= 1`), `ShatterReveal.tsx` now draws the shadow as a separate blurred, offset copy behind a shadow-free title (`useWebExportCompat`, preview untouched). The settled frames went from 0.49 to 0.02 (removing the shadow alone gave the same 0.02, so the shadow double draw was the whole settled difference).

Not fixed (worst frames, during motion): glyph-edge outlines inside the rotating, `overflow: hidden` fragment windows. Tried and reverted, each measured: rounding fragment offsets to integers (1.30 to 1.61, worse), `text-rendering: geometricPrecision` (no change), dropping the group marker earlier (no change), separate shadow copy during motion (1.09 to 1.11). A bilinear sub-pixel shift search gives no gain; the export edge is slightly softer (for example 209/243 against 225/247). I could not isolate a renderer cause, so this stays documented as an anti-aliasing limit of the canvas re-implementation, not proven.

## 2. Library animations (665 ids), counts

Before: PASS 578, WEAK 85, FAIL 2. After (this sweep): **PASS 603, WEAK 62, FAIL 0**.

| kind | total | PASS | WEAK | FAIL |
|---|---|---|---|---|
| mg | 232 | 211 | 21 | 0 |
| rui | 168 | 152 | 16 | 0 |
| tpl | 118 | 113 | 5 | 0 |
| hf | 147 | 127 | 20 | 0 |

Coverage, stated exactly: 253 ids were re-measured with the final code (all 87 previously non-PASS ids, 13 mg that use affected CSS, all 113 previously-PASS hf, 40 random previously-PASS ids of mg/rui/tpl, plus a final re-run of the svg-using ids after the last fix). The other 412 rows are carried over unchanged from the previous report (`carried: true` in the JSON and the markdown). Of the 166 previously-PASS ids re-measured: 166 PASS (one, `caret-swap`, is borderline: 2.6% mismatch, it measured WEAK in one run and PASS in two with identical pixel counts). One real regression was found by the sweep (`lt-neon-border`, 0 to 3.9%) and fixed (below), then re-measured PASS (0 px). Three ids pass only through the new 1 px position tolerance (`lt-kicker-name`, `mg:49756343`, `mg:63ea06e3`); the strict (no shift) figure is stored per row (`mismatchPx0`).

### FAILs, root causes
- `mg:17a91a44` (blank export): `applyVisibilityCompat` wrote `visibility` and later restored a stale inline `visibility: hidden` onto a React-owned element; React never rewrites an unchanged prop, so the element stayed hidden for good. It now only touches opacity and restores only if the element still has our value. Now WEAK (not FAIL): a one-pixel baseline shift of one text line (about 5.6k px, identical by eye; best shift 0.5 px, so the whole-pixel tolerance does not pass it).
- `mg:c8675840` (tainted canvas): the renderer serializes an inline `<svg>` into an image and a `<foreignObject>` in it taints the canvas. `applyForeignObjectCompat` moves the foreignObject HTML into an HTML overlay (viewBox scale, x/y/size, opacity). The dot-grid background (sized tile plus background colour) was also lost; the new tile bake fixes it. Now PASS, 0 px. (The old hand override for it was removed.)

### Shared causes fixed (all in `renderCompat.js`, export only, runs in `codeLayer`/`RemotionUiClip`/`BlockClip`)
- Per-frame compat for HyperFrames blocks (`BlockClip.jsx`): it ran only at mount.
- `applySvgStyleCompat`: the renderer serializes each inline svg alone, so stylesheet rules and CSS variables are lost for shapes inside; computed paint is inlined (not `visibility`, not templates a `<use>` instantiates). Fixed 5 of the 8 `hw-*` blocks, the maps, charts.
- `applyBoxShadowSpreadCompat`: spread is ignored by the renderer; replaced by a ghost element with a border as wide as the spread (`mg:442ab610` PASS).
- Paint order: an in-flow `position: relative` child with z-index above an absolute one (`mg:8a36f4ee` PASS).
- Sized background tile bake (grids, dots; several layers sharing one size): `mg:c8675840`, `mg:9e649199` PASS.
- Heavy items, see below.

### The two heavy mg items (`2063446e`, `5293af51`; 469 s and 547 s for 3 s)
Measured by bisecting the template code (6 frames, 1080p): 27 s with the texture, 2 s with the 1050 small rotated translucent divs (fibres, scratches, specks) removed; removing the backdrop-filter, the blurs, the opacity, the rotation or the radius saved nothing; turning the compat passes off saved nothing. So the cost is the renderer's per-element overhead (about 4 ms per element and frame), not compat. `applySwarmCompat` draws a swarm of at least 150 plain absolutely positioned boxes ONCE into one canvas picture and hides the boxes. 6 frames: 27 s to 3.2 s. Both ids re-measured by the sweep: PASS, 56 s and 58 s total in the harness (export plus compare), 636 and 706 px mismatch. Other slow items (`dde936b2` 326 s, `82cf935e` 321 s, `30ff329c` 263 s, all PASS) were NOT profiled.

### WEAK items still open (62), what is known
- `hw-title`: export is correct; the preview positions the block about 165 px off (cause inferred from numbers, not proven).
- `hw-path-text`: svg `<text>` uses a CSS `@font-face` font (Caveat); the renderer embeds only Remotion-registered fonts, so it falls back to serif. Not fixed.
- `aurora-drift`, `thread-message-stack`, `camera-dolly-zoom`: blurred or radial gradient blobs missing in the export; cause not isolated.
- `mg:kb-cream-window`: mask-image plus dot grid with a non-zero background-position (the tile bake handles only 0 0); `mg:17a91a44`: see above. `rui:cursor-path` was not re-attacked and stays a few px off.
- The rest (about 50) were not analysed in this slice.

## 3. logo-blur-reveal sqrt(2)
Looked at the renderer source (`setFilter` assigns `ctx.filter` unchanged; `filterRequiresPrecompositing` only handles `drop-shadow`) and found no sqrt(2) in the filter path. The factor stays empirical, as documented in `BROWSER_RENDERER_COMPAT.md` (probes `f2-blur-*`: isolated opacity, isolation and group marker all give equal edge widths). No new probe was run; no cause found.

## Proposed matrix row changes (not applied; `matrix-rows.json` and `REMOTION_FEATURE_MATRIX.*` untouched)
- Library animation verification: 578/85/2 becomes 603/62/0 (PASS/WEAK/FAIL); 412 rows carried, 253 re-measured.
- Inline svg stylesheet and CSS-variable paint: unsupported by the renderer, now worked around (`applySvgStyleCompat`), except svg text with a CSS `@font-face` font (still unsupported).
- `<foreignObject>` in an inline svg: unsupported (taints the canvas), worked around (`applyForeignObjectCompat`).
- `box-shadow` spread: still ignored by the renderer; library path worked around (`applyBoxShadowSpreadCompat`).
- `background-size` / sized tiles: ignored by the renderer; library path baked (0 0 position only).
- Large numbers of simple boxes: cost about 4 ms per element and frame; library path worked around (`applySwarmCompat`).
- `text-shadow` on text: drawn twice by the renderer (heavier glyph edges); shatter-reveal settled frames 0.49 to 0.02 with a separate shadow copy. Worst frames of shatter-reveal 1.09 and scene-shatter-reveal 1.27 stay above 1.0.

## Tests and checks
`npx vitest run src/lib/editor/remotion/hyperframes`: 57 passed. `starfieldUpstreamIntegrity` (shatter-reveal pin hash updated) and `catalogBatch3a`: 168 passed, 3 skipped. `npx eslint --quiet` on the changed files: clean. `npm run check:docs`: up to date. Not unit tested: the sized-tile bake and the swarm picture (need a real canvas; covered by the sweep).
