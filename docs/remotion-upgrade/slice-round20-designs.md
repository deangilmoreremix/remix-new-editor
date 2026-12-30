# Slice round20 designs (des61): remaining preview-vs-export differences re-measured, no code change

Port 5561, private vite cache (deleted afterwards), real Chromium (`/opt/pw-browsers/chromium`), `harness/q33-cmp.mjs` / `q35-cmp.mjs` (preview DOM screenshot vs canvas export, mismatch = summed RGB diff > 40), unscaled preview unless stated. Evidence: `evidence/des61/`. Source untouched: nothing moved, so no regression sweep beyond the gate re-run below.

## State of each case (measured again today, before any change)
| case | task text | now |
|---|---|---|
| camera-shake 21:9 frame 40 | 1.13 | **0.68** (37: 0.57, 43: 0.64; text 1448 px). Already fixed in final50. 16:9 worst 0.48. |
| card border + shadow (`cardbs`) 1:1 / 4:5 / 4:3 | 1.1-1.3 | **0.71 / 0.44 / 0.61** (worst of frames 21/30/60); 16:9 0.58, 9:16 0.36, 21:9 0.63. Fixed in final50. |
| dashed / dotted borders on cards (`dash`) | rounded and square boxes | 0.23-0.48 at all six ratios. Dotted rule fixed in final50/53. |
| card's own `mix-blend-mode` (`cardblend`) | needs backdrop | 0.28-0.85 at six ratios through the existing DOM fallback (`fallbacks=["mix-blend-mode screen on the card itself"]`). Not canvas-drawn on purpose: the blend needs the page backdrop, which a per-card canvas does not have. |
| rve-masonry-gallery default scene | gate | 16:9 0.91, 9:16 0.66, 1:1 0.95, 4:5 0.85, 4:3 0.90, 21:9 0.93 (`gate-before.txt`, frames 12-60). |
| `url()` card background (`urlbg`) | 1:1 1.14 | **still above 1 at 1:1 and 4:3**, see below. |

## urlbg: reproduced, not fixed
Unscaled (the honest preview), worst of frames 21/30/60: 1:1 **1.43** (21: 1.43, 30: 1.26, 60: 0.82), 4:3 **1.31** (1.31 / 1.27 / 0.83), 4:5 0.58, 16:9 0.55, 9:16 0.45, 21:9 0.42 (`cards-six-ratios.txt`). The earlier 1.14 was the 0.8 layer-scale run (reproduced: 0.96 / 1.11 / 1.14). Only the entrance frames (cards still scaling 0.999-1.019) are over 1; the settled frame is 0.82. The DOM fallback is not an option (`norich`: 63 %, web-renderer cannot paint `background-image: url()`).

Regions (frame 21, 1:1, `urlbg-1x1-f21-regions.txt`): 16664 hot px; 14639 (88 %) lie on 29 hot rows and 24 hot columns of 1 px: card edges, checker cell edges of the cover picture and the contain tile; 2025 px are the rest.

Card edge coverage under the entrance scale (all six cards, middle of each side, preview P vs export E, coverage 0..1 of the edge pixel):
- card 1 (scale 0.9991): top / bottom P .62 E .75; left / right P .74 E .86
- card 3 (1.0036): top .64 / .65 vs .75; left / right .28 vs .53
- card 4 (1.0189): left / right .61 vs .78; top / bottom .07 vs 0 / 1 (the export is a whole pixel off at the bottom)
- card 5 (1.0090): .50 / .50 / .33 / .33 vs .50 / .50 / .32 / .32 (matches)
- card 6 (1.0148): .26 / .26 / .03 / .03 vs .50 / .50 / .17 / .17
So the export edge is up to a half pixel too wide on 5 of 6 cards, and a whole pixel too tall on one.

What was ruled out (standalone `q61-edge.mjs`, in-page mutations `q61-mut.mjs`, geometry `q61-geom.mjs`, `q61-sty.mjs`):
- The card is `overflow:hidden; border-radius:14px; opacity .995; transform: scale(s)` about its centre, layout box 294.125 x 388.609 at (82.797, 108.203), snapped local box 83,108 294 x 389. Setting `border-radius:0` in the live page moves the left edge coverage from .74 to .87, i.e. from the preview value to the export value (the export draws the straight edge at the single-AA value); removing opacity, ancestor transforms / overflow, children or the picture changes nothing.
- Squaring the single-pixel coverage of the snapped, transformed box (clip AA times picture AA) fits card 1 left / right (.75 vs .74 / .75), card 3 left / right (.28 vs .28) and card 4 (.61 vs .61), but not card 5 (.33 observed, .11 predicted) or the vertical edges of cards 1 and 3 (.62 and .64 observed, .68 and .73 predicted; the unsnapped transformed box fits those two: .621 and .653). No single rule fits all 24 edges.
- A clone of the card with the same CSS and picture, placed at the same fractional position in a plain page, paints the left edge at .96, not .74, so the rule depends on the paint offset accumulated through the flex layout, which a standalone page does not reproduce.
Not reproduced, no code change. Same limitation as EXP-020; this round adds the 4:3 and unscaled numbers and the per-card table.

## Dotted bw 5 top row
`q50-dotcmp.mjs` (300x200 r14; the patched copy was not kept): bw 4 0 px, bw 6 0 px, bw 5 126 px (96 dots). Forcing `willReadFrequently: true` on every canvas (software raster) changed nothing (126 px), so the one-row asymmetry is not the GPU/software split. Left as documented (whole-frame effect about 0.005 %).

## Checks
Only docs, evidence and four harness files (`q61-*.mjs`, not lint-clean like the other `q*` scripts) changed, no `src` change. vitest (personalization): 7397 pass, 9 fail, all on files missing from this sparse worktree (public/media excluded for disk). `npm run lint`: the eslint-src step was OOM-killed twice (shared memory), the remaining steps (timeline-page, check:docs, check:ask-index, check:netlify) pass.
