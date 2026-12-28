# Slice final4: mixed-direction stagger stroke, gradient descenders, end-card fade window, severe-warning Apply all

Remotion stays 4.0.540. No AI calls, no server rendering. Real Chromium throughout. Evidence: `evidence/final4/`. Matrix files not touched.

## 1. Mixed-direction text with character / word / line stagger: true SVG stroke (done); justified (NOT done)

Reproduced first (`stroke2check.mjs` new cases `mixed-stag-*`, `mixed-just*`). Besides the old ring, the stagger case had a **text bug of its own**: units were inline-blocks (atomic in the Unicode bidi algorithm), so the Latin words of an Arabic line came out reversed ("Home Smart" instead of "Smart Home") in both preview and export.
Fix: for mixed text the stagger units are plain inline spans that only fade (`MotionText plain`), the same rule the word entrance already used for mixed text; the stroke is ONE svg `<text>` per row with a `<tspan>` per unit carrying fill/stroke opacity (`OutlineStrokeUnderlay rowUnits`, `strokeUnderlayEligible` accepts mixed + unitMode). Cost: mixed text has no lift/blur during stagger, only the fade.
Measured (real Chromium, live Player vs export still, `stroke2-verify.py`, 15 of 15 checks pass): char/word/line stagger at entrance frame 5 and settled frame 90: whole-frame MAD 0.13 to 0.50 (limit 1.0), text-region MAD 2.1 to 3.2 (limit 6), stroke p95 6.40 px vs 6.5 requested, 0 pixels beyond r+3, 0 holes. Settled frames show the words in the right order.
NOT done: mixed text with **justified** alignment still uses the ring. Reason: for justified text the layout engine's rows are not used (`drawLines` is null, the browser wraps and justifies), and an SVG `<text>` cannot justify; reproducing it would need the browser's own line breaks read back from the DOM plus per-row word-spacing. That is a layout feature, not proven impossible with the renderer; I did not build or probe it.

## 2. Mixed gradient outline thickness check (found and fixed)

The failing check (`mixed-grad@90`: p95 7.0 px, 702 red pixels beyond r+3) was not a measurement artifact. Measured: the far pixels all lie in rows 617 to 625 (the descender tails of the last Arabic line). `background-clip: text` only paints inside the element's box, so tails hanging below a tight line box lost their gradient and showed the outline colour. Same on the non-mixed `rtl-ar-grad` and Latin descenders.
Fix: gradient text boxes get bottom padding of 0.35 em cancelled by an equal negative margin (text does not move), and the gradient image is stretched by the same amount (`gradientOverflowCss` in `textTypography.ts`; also on the per-unit gradient spans of staggered text, `unitGradient.ts`).
After: `mixed-grad@90` p95 6.71 px, beyond r+3: 0 (was 702); `rtl-ar-grad` and `grad-word` also 0. A wider regression run of all 43 stroke2check cases: 118 of 129 checks pass; the 11 non-passes are 9 gradient-only cases that have no outline (the script's generic "SVG stroke" check does not apply) and the 2 justified mixed cases (item 1, still ring; their preview==export check passes). `gradstagger-verify.py`: 8/8. `gs-char-outline@90` had 39 beyond-r+3 pixels from the same descender cause and now passes.

## 3. Simple Mode: the end-card cross-fade (detector fixed; not a layer correction)

Measured frame by frame (`harness/journey/final4-fade.mjs`, real modal, real mouse, headline dragged onto the design as in final3; scrubbing gives 4 distinct card opacities across the 15 fade frames: 0.187, 0.606, 0.848, 0.963):
- Old rule (card counted as covering only from 90% opacity): at card opacity 0.606 and 0.848 the detector still reported 2 collisions, although the layers beneath are seen at only 39% and 15% there (24 of 36 sampled frames reported hits vs 18 now). New rule: a thing beneath the card counts at its own opacity times (1 - card opacity) against the same 0.4 visibility limit (`MIN_VISIBLE`), so from 0.606 on nothing beneath is measured (0 items), at 0.187 it still is (2 real hits, 81% visible).
- What about the card's own pieces overlapping what fades out? Measured joint visibility (min of the beneath item's and the card piece's visibility): peak 0.394 at the 4th fade frame in the DOM; the same number from Remotion's own spring/interpolate/`itemEntrance` (`evidence/final4/fade-analytic.json`, peak 0.394, frame 4). It is below the 0.4 limit at every frame, so the card's pieces never need measuring and no layer can be asked to move for a ghost that never reaches the visibility the detector uses. Locked by a unit test (`designCollision.test.ts`, "end card cross-dissolve").
- Full real-UI run (`final3-simple.mjs` re-run, `evidence/final4/simple/final3-simple-short.json`): before: collisions at 0.15 to 0.65, none at 0.75 to 0.95 (0.75 was 2 to 3 before the fix, card at 0.85 there); Apply all, "Move it" moves the headline 662 to 567; after: 0 collisions and 0 off-frame at all seven times; Undo restores the box exactly; Apply again clears it; Logo dragged onto the bullets: 2 collisions at 0.15 to 0.65, preview then Move it (430,257 to 714,308), 0 at all seven times, Undo restores, Apply again clears. Real UI export 1920x1080, 5.0 s, 150 frames; decoded frames 0.5, 3.2, 3.3, 3.45, 3.6, 4.2 s in `export-frames-fade-sheet.png` (the card cross-fades in; nothing changes in the composition, only what is measured).
- Planner: it only receives collisions the detector measured, so it no longer plans moves for text that is already (almost) covered by the card.
Not done: no correction exists for the cross-dissolve itself (it is the card's design, about 0.1 s above 0.3 joint visibility); Firefox and WebKit not run.

## 4. Pre-export warning: Apply all no longer closes it

`guided/SevereExportWarning.tsx` (shared by Step 4 and the Advanced render panel): "Apply all safe corrections" keeps the warning open; it is shown for as long as a severe issue is left (parent gate unchanged), each issue with no safe correction is marked "(no safe automatic correction)", and after the click a note says "N of M could not be fixed automatically: ... Change it by hand, or choose Render anyway." Fixable issues drop out of the list when the report updates. Test: `guided/__tests__/severeExportWarning.test.tsx` (4 tests). Real modal: NOT re-verified. I re-ran the final3 severe scenario (`final3-severe.mjs` with the click expectation changed), but this time the exotic headline did not produce a severe issue (no warning appeared, score 90), so the open-warning behaviour is covered by the jsdom tests only, not by a real-Chromium run.

## Checks run
`npx eslint --quiet` on all changed ts/tsx: clean. `npx vitest run src/features/personalization`: 613 files, 6146 passed, 10 skipped. `npm run check:docs`: up to date. Existing assertion updated: `textTypography.test.ts` gradient background height now includes the 0.35 em overflow (120 to 155 px at 100 px).

## Proposed matrix row changes (not applied)
- TYP-002/TYP-004: mixed-direction true stroke now also covers character/word/line stagger (fade only, 15/15); justified mixed still ring.
- New defect row, fixed: gradient text lost its fill on descenders below a tight line box (696 to 0 stray outline pixels); also fixes reversed Latin word order of mixed text with stagger.
- COL-008: detector measures what is visible during the end-card fade (visibility = opacity x (1 - card)), joint card-vs-beneath peak 0.394 < 0.4.
- Quality UI: severe warning stays open after Apply all and names unfixable issues.

## NOT done
Mixed + justified true stroke; lift/blur on mixed stagger units; correction of the end-card cross-dissolve itself; Firefox/WebKit; human review.
