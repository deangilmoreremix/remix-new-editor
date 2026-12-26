# Slice final6: justified mixed-direction stroke, lift on mixed stagger, end-card cross-dissolve correction, real severe warning

Remotion stays 4.0.540. No AI calls, no server rendering. Real Chromium throughout. Evidence: `evidence/final6/`. Matrix files not touched.
Harness note: the layers vite config caches into `/tmp/pz-harness-vite` unless `PZ_VITE_CACHE` is set; two agents sharing that folder made every export fail with "Cannot read properties of null (reading 'collectAssets')" until I gave mine its own cache.

## 1. Mixed-direction text with JUSTIFIED alignment: true SVG stroke (done)

Probe (real Chromium, `Range`/`getBoundingClientRect` on both copies): the previous note that this "cannot be reproduced in an SVG copy" was wrong. The browser's own line breaks and justified word positions do not have to be read back at all: the stroke copy is the same text in the same plain inline spans, so the browser justifies and bidi-orders it identically. Measured on a 30-word justified Arabic/Latin paragraph (`MIX_JUST_AR`): all 30 word spans of the stroke copy sit at exactly the same left/top as the real text (0 differences, 3 lines).
How: each word of the stroke copy is a `position: relative` plain INLINE span (never an inline-block, which is atomic and reverses Latin words in an Arabic line) holding an absolutely positioned SVG with that word (`UnitStroke inline`; box = the font content area, baseline = ascent; direction per word).
Bug found on the way: a Latin word inside the right-to-left paragraph inherited `direction: rtl` into its SVG, flipping `text-anchor: start` to the right edge (the stroke sat one word-width to the left). The SVG now sets `direction="ltr"` for such words.
Measured (`stroke2check.mjs` + `stroke2-verify.py`, preview = live Player, export = export-still path), all pass:

| case | whole-frame MAD (limit 1.0) | text-region MAD (limit 6) | stroke p95 (requested 3.2 px) | beyond r+3 |
|---|---|---|---|---|
| mixed-just@90 (Latin + Arabic, justified) | 0.589 | 3.40 | 3.61 | 0 |
| mixed-just-ar@90 (Arabic + HVAC + Smart Home) | 0.606 | 3.43 | 3.61 | 0 |
| mixed-just-word @5 / @12 / @90 (slide-up word entrance) | 0.199 / 0.468 / 0.606 | 3.26 / 3.52 / 3.43 | 3.61 (@90) | 0 |
| mixed-just-stag @5 / @12 / @90 (word stagger) | 0.100 / 0.159 / 0.631 | 5.01 / 2.30 / 3.64 | 3.61 (@90) | 0 |
| mixed-just-grad@90 (gradient fill) | 0.522 | 2.95 | 3.61 | 0 |
| mixed-just-shadow@90 (outline + shadow) | 0.598 | 3.45 | 3.61 | 0 |

Before (old ring), the same two cases gave MAD 0.709 / 0.788 and no SVG stroke. Edited: `OutlineStrokeUnderlay.tsx` (`strokeUnitEligible` accepts mixed only when justified, `mixed` prop, `inline` UnitStroke), `PersonalizationComposition.tsx`, `OverlayEditor.tsx` (the stage uses the same eligibility), `MotionText.tsx`.
Limit: a punctuation mark attached to a word of the other direction ("Home," inside Arabic) is stroked inside that word's own SVG, so its position follows the word's direction, not the paragraph's neutral-character rule. Not seen in the fixtures; not measured.

## 2. Lift on mixed-direction stagger units (done); blur and sideways travel are NOT drawn

Real text: the plain inline units now lift with `position: relative; top: <translateY>` (no transform, no inline-block, so the bidi order stays). Stroke: the single row `<text>` gets a `dy` on each unit's tspan equal to the CHANGE of lift from the previous unit (`liftShift`; a `dy` moves everything after it).
Measured in the live DOM (`probe3`, char / word / line stagger at frames 4, 8, 12, 90, units lifted up to 48.6 px at 108 px type): the real unit's top minus the stroke glyph's top is the same -0.4 px at every unit and frame, so the stroke follows the glyphs through the whole entrance.
Preview vs export (`mixed-lift-*`, slide-up): char @5/@12/@90 MAD 0.194/0.363/0.478, text-region 2.98/1.54/2.11; line @5/@12/@90 0.318/0.557/0.496, region 4.08/3.12/2.14; word @12 0.227 / 2.61. Thickness at @90: p95 6.40 px for 6.5 requested, 0 beyond r+3. Full stroke2check run: 158 of 167 checks pass; the 9 non-passes are gradient-only cases with no outline (the script's generic "SVG stroke" check does not apply, same as in final4); all mixed cases pass.
NOT done: `blur-in` (an inline box cannot take `filter`) and left/right travel on mixed units: they fade and lift only. A text-shadow blur emulation was not tried.

## 3. End-card cross-dissolve: correction for what the customer placed (done, with a sampling limit)

Decision: count a card piece against what lies beneath it when BOTH are at least `JOINT_VISIBLE = 0.3` visible at the same moment (beneath = own opacity x (1 - card opacity); card piece = its own effective opacity); only for things the CUSTOMER placed (a layer's text or picture), because a design's own text cannot be moved and the ghost lasts a few frames. The planner and Move it / Undo are the existing joint-move machinery. Card pieces are measured only while the card is between 2% and 90% opaque, and never become permanent obstacles.
Why not the alternative "card fade starts after collisions clear": it would delay the closing scene for every video, and the ghost is one to three frames.
Measured in the real modal (`harness/journey/final6-card.mjs`, real mouse, `evidence/final6/card/` and `card-export/`), frame by frame with exact frames (mouse click + arrow keys): card opacity 0.349 / 0.488 / 0.606 / 0.704 at frames 107 / 108 / 109 / 110. The card's text pieces enter after the fade (none at 0.3 visibility inside the window); its logo picture is the only ghost: at frame 109 picture visibility 0.47, beneath 0.394, joint 0.39 (same 0.394 as the analytic peak of final4). The headline was dragged onto the logo's box: hits at frame 109 "Fast, / friendly / repairs x picture" 74% / 100% / 82%, joint 0.39; the panel lists three issues "While the end card fades in, ... still shows through a picture (... both at least 30% visible)". (The drag target also overlapped the design's own bullet, so the older design collision was reported at frames 105 to 108 as well.)
Apply all: preview shown, nothing moved before "Move it"; headline 387 to 293 (stage px, up 9%); after, 0 hits at all 16 sampled frames (60 to 140). Undo: restored exactly to 387; collisions back; Apply again: 0 hits at 106, 108, 110, 112, 140. Real UI export 1920x1080, 150 frames, `card-export/final6-export.mp4`; decoded frames 106, 109, 112, 140 in `export-frames-sheet.png`: at 109 the headline sits above the card's logo ghost, clear of it.
Sampling limit (NOT solved): the check only sees frames the preview shows (scrub or play; the hook polls every 600 ms). The ghost window above 0.3 joint is one frame (109) at 30 fps, so in plain playback it can be missed; scrubbing onto it finds it. A deterministic pre-check from the card's settled geometry plus layer timing was not built. In the same frame the design's own text still ghosts through the logo (not corrected, not customer-owned).
Unit tests (`designCollision.test.ts`): joint rule (both visible, either faint, design text excluded, two card pieces excluded, no overlap), MIN_VISIBLE still applies to ordinary pairs, issue text and move, DOM measure at card 0.5/0.6/0.7/0.85, analytic peak > JOINT_VISIBLE.

## 4. SevereExportWarning in the real modal (done)

Forced a real unfixable severe issue: a headline of private-use and Egyptian hieroglyph characters (`HEADLINE=...` in `final6-severe.mjs`, real Chromium glyph probe). Production modal, Step 4: Render is held; the warning shows "1 layout problem may show in the finished video: Text has 4 characters the font cannot draw (...); they would show as empty boxes. (no safe automatic correction)" and two buttons. Real click on "Apply all safe corrections": the warning stays open, the issue is still listed, and the note appears: "1 of 1 could not be fixed automatically: ... Change it by hand, or choose Render anyway."; no render started. "Render anyway" then closes it and the render starts. Screenshots: `evidence/final6/severe/S3-warning.png`, `S4-warning-after-apply-all.png` (the glyphs themselves print as blank boxes, which is the issue), `S5-after-render-anyway.png`; step log `final6-severe-short.json`.

## Checks run
`npx eslint --quiet` on all changed ts/tsx: clean. `npm run check:docs`: up to date. Vitest: `preview/__tests__/outlineStroke.test.ts` 30 passed (new: justified mixed eligibility, `liftShift`, inline per-word stroke with explicit ltr/rtl, MotionText lift), `designCollision.test.ts` 14+ (new joint tests), `src/features/personalization` full run: 613 files, 6154 passed, 10 skipped.

## Proposed matrix row changes (not applied)
- TYP-002/TYP-004: mixed-direction true stroke now covers JUSTIFIED text (plain-inline per-word SVG, 6 cases + 3 entrance cases, MAD 0.10 to 0.63) and lift on character / word / line stagger (MAD 0.19 to 0.56, stroke tracks glyphs at -0.4 px constant). Remaining: blur-in and sideways travel on mixed units.
- COL-008: end-card cross-dissolve is corrected for customer layers when a frame in the window is shown (JOINT_VISIBLE 0.3; peak joint 0.394 at frame 109; headline moved 387 to 293, 0 hits after, undo exact, export frame decoded). Open: one-frame window is found only by scrubbing or when playback polls it; design-owned text is not corrected.
- Quality UI: severe warning "Apply all" stays open and names the unfixable issue is now verified in real Chromium (was jsdom only).
- New defect row, fixed: Latin word SVG inherited `direction: rtl` in a right-to-left paragraph (stroke one word-width off).

## NOT done
Blur and sideways travel for mixed units; deterministic (non-sampled) detection of the one-frame ghost; correction of design-owned text under the card logo; the neutral-punctuation-at-word-edge case in justified mixed text; Firefox / WebKit; human review.
