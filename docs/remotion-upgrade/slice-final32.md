# Slice final32 (sweep j): sweep-order dependence and a stratified re-verification

Base `e35e8d77b`. Measured with `harness/libverify.mjs` (STABLE=1, ITEM_TIMEOUT_MS=500000), data in `evidence/final31/sweep-j.json` (161 ids; each row says which run produced it).
Hardware note: two other agents were running, runs were 3 to 5 times slower than in earlier sweeps; no id timed out.

## 1. The sweep-order dependence (code-scroll, rui:variable-font-morph)

Reproduced first: the same 20 ids as sweep-i in one page (`BATCH=0`): code-scroll WEAK (2.4 s: 36160 px), rui:variable-font-morph WEAK (4289 / 6292 / 4149 px). Two different causes, neither is in the compat passes (those are export-only and idempotent: `patched` flags, `data-hf*` markers undone on every run):

### code-scroll: product bug in the editor preview (BlockClip), fixed
- The block builds itself inside `document.fonts.ready.then(...)` and measures `line.getBoundingClientRect()` to tween the scroll by that distance. `BlockClip` already suspends the Player's `scale(k)` while a block's scripts run (`withoutAncestorScale`, final8), but only for the synchronous script. When a font is still loading as the script returns, `fonts.ready` resolves AFTER the scale came back and the block measures k-times-too-small rects.
- Evidence (probe `harness/f32probe-prev.mjs`, `getBoundingClientRect` wrapped by an init script): first build in a fresh preview frame: `#surface` rect width 1357 for offsetWidth 1378 (scale ~1); second build in the same persistent frame (after another block was shown): 679 of 1378, three transformed ancestors. The scroll distance was half as long (line 0 top 75.8 px against 34 px at 2.4 s; 69.2 against 21 at 2.9 s). Whether a font is still pending depends on what the persistent preview frame loaded before, hence the sweep order. The export (no Player scale) was always right (8 px difference before / after other exports).
- Fix: `runScriptsAtUnitScale` in `BlockClip.jsx` keeps the transforms suspended until `document.fonts.ready` has resolved (bounded, 3 s), so callbacks the block queued on that promise run unscaled. Same probe with 4 preceding blocks: 28658 px -> 0 px. This is a real preview fix (the editor preview is always scaled); it affects any block that builds in a `fonts.ready` callback.
- Test: `__tests__/blockClipFontsScale.test.js` (jsdom, 2 tests).

### rui:variable-font-morph: persistent export runner, harness fix
- The export runner iframe lives for the whole page. `registerGoogleFont` (TimelineComposition.jsx) keeps `registered` / `registeredDone` and `@remotion/fonts` adds `FontFace` objects to `document.fonts`. After `rui:feature-list` the runner holds `Inter 400/500/600/700` static faces (read through Playwright frames: before: only `Personalization Sans`). The morph's `wght` 200 then resolves to the 400 face instead of the system Inter: light letters visibly heavier, 4907 px against the first export of the same id in the same page (probe `harness/f32probe.mjs`: rui:variable-font-morph, preludes lower-third + feature-list).
- Not fixed in the product: removing registered faces at the end of an export would also change what the next export of the same fonts costs and has no effect on a user without system Inter; it is a harness problem. libverify now (a) opens fresh export / preview / full-size pages every `BATCH` ids (default 8, `BATCH=0` old behaviour) and (b) opens fresh pages before the ids in `FRESH_IDS` (default `rui:variable-font-morph`). Other ids that depend on an exact registered font set would need adding to `FRESH_IDS`.

## 2. Stratified re-verification (161 ids)

Sample: the 6 previously weak ids, 19 ids touched by the final14-22 passes (ids named in the slice-final14..22 notes plus the ids of the text-shadow / tabular / backdrop passes), and a seeded random sample (seed 32) of 34 per kind from the 665 verified ids. Fresh pages per batch of 8. Result by kind (strict status): mg 40 PASS / 1 WEAK, rui 44 / 1, tpl 38 / 1, hf 35 / 1. Strict 157 PASS, 4 WEAK; with the two reference rules 159 PASS, 2 WEAK.

| id | strict | effective | cause |
|---|---|---|---|
| mg:c6508fa2 | WEAK | PASS (full-size-preview rule) | Chrome backdrop-filter under scale(.5) preview artefact (slice-final20) |
| tpl:free:lower-third-glass-card | WEAK | PASS (codec-roundtrip rule) | strict metric on an H.264 coverage edge (slice-final20) |
| rui:neon-flicker-text | WEAK | WEAK | only 0.8 s: 3153 px (9 %). The letter "g" is lit pink in the export and dark in the preview at that frame (the flicker is a deterministic function of the frame, `noise()` with `Math.floor(frame/3)`); 1.6 s and 2.4 s are 0 px. Reproduced alone twice and with the whole final20-23 chain on. Cause not isolated (probably the frame the MP4 sample lands on, one frame off). |
| camcorder-hud | WEAK | WEAK | export lacks the battery's inner bar (`::before`) and nub (`::after`, vmin units, `currentcolor`), 385 px (7 %) at every sample time. It was PASS in final5 (`evidence/final5/sweep-first-1.json`: 4566 / 4650 / 4784 export px, 0 mismatch). Still WEAK with the final13-23 chain disabled, so not caused by those passes; cause not isolated. |

All 6 previously weak ids: code-scroll PASS, rui:variable-font-morph PASS, hw-title PASS, mg:53dd0f34 PASS, the other two as in the table.

### Regression found and fixed: mg:17a91a44 (new `renderCompatFinal23.js`)
WEAK in the sweep (5600 / 5144 px at 1.6 / 2.4 s, 7 %, the same 1 px baseline shift that final20 fixed); alone it was WEAK too. Bisect by removing hooks: without `applyRenderCompatFinal21` 0 / 0 px (PASS), without only final22 still WEAK. Cause: final21's transparent reach box-shadow is added to EVERY text element with a text-shadow, including text that is not in a precomposed layer, where it only makes the renderer treat the element as a box (the text lands 1 to 2 device px off). It had gone unnoticed because the final25 / final28 regression samples did not contain this id. `renderCompatFinal23.applyReachScopeCompat` (one call added at the end of `applyRenderCompatFinal20`) takes the reach shadow off elements that have no filter / backdrop-filter / mask / opacity < 1 / blend mode in their chain and are not blurred copies. Result: mg:17a91a44 0 / 0 / 0 px (PASS), mg:53dd0f34 (the glow it was made for) still PASS (0 px). A first idea (round the shadow radius to whole device px) did not help and was dropped. Tests: `__tests__/renderCompatFinal23.test.js` (jsdom, 4).
Not re-run after final23: the other 159 ids ran before it. final23 only removes a shadow that was added after the earlier sweeps' PASS ids were measured, so it should not change them, but that was not re-measured.

## Moves I would make (nothing edited: `libraryAnimationVerification.json`, `matrix-rows.json`)
- Move out of verified into weak: `rui:neon-flicker-text`, `camcorder-hud` (strict WEAK, reproduced alone). That makes the file's 665 verified 663.
- Everything else of the 161 stays verified. mg:c6508fa2 and tpl:free:lower-third-glass-card stay "effective PASS" only.
- The other ~504 ids were not re-run; the 665 claim is therefore not re-confirmed as a whole.

## Verification
`npx eslint --quiet src/lib/editor/remotion/hyperframes` clean; `npx vitest run src/lib/editor/remotion` 32 files / 224 tests green; `npm run check:docs` see final message. Harness additions: `libverify.mjs` (BATCH, FRESH_IDS), `f32probe.mjs` (export-side prelude probe), `f32probe-prev.mjs` (preview-side probe with rect logging, `LOG_RECTS=1`), `vite.f32.config.mjs` (own vite cache dir; the shared `vite.agent.config.mjs` cache dir is used by every agent and made dynamic imports fail with "Failed to fetch dynamically imported module" in a concurrent run).

## Not done
- neon-flicker-text 0.8 s and camcorder-hud causes.
- The export runner's FontFace registry is not reset by the product.
- A full 665-id re-run; the 159 other ids not re-measured after final23.
