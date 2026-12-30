# Headline fit check: why a weight 900 + italic + paragraph spacing 80% headline is drawn smaller, and the layout-gate stop

Real Chromium (Playwright, `/opt/pw-browsers/chromium-1243`), real app on a local vite dev server from this worktree, same modal flow as `FORMAT_EXPORT_CHECK.md` (Advanced Editing -> find my brand stub -> source video -> Overlays editor -> Simple Mode -> Step 3 -> Step 4 -> approve -> "Render branded video"). No network beyond localhost, no AI call, no credentials. Business name is the 127-character one. The headline is typed in the Overlays editor as three paragraphs (`Fast, friendly repairs` / `Call us today` / `Book this week`); the Headline layer is empty by default ("Headline - add your text"), so the 127-character name is the Business name layer (2 lines) and the 3-line headline is that typed text. Drivers: `harness/journey/hl61-flow.mjs` (modal, export, decoded frames), `harness/hl61.{html,tsx,mjs}` (calls `layerTextLayout`, `layerBoxMetrics`, `renderedLayerGeometry` in Chromium). Frames: `evidence/hl61/`; numbers: `evidence/hl61/measured-step4-rows.json`.

## Measured (1920x1080 composition pixels, Step 4 preview DOM and the decoded 1.5 s frame of the downloaded MP4)

| Run | Drawn font size (Step 4 DOM) | Line pitch | Line 1 ink in the exported frame | Last line ink bottom (frame) | Gate |
|---|---|---|---|---|---|
| baseline (3 paragraphs) | 40 px (requested 49) | 43 px (= 1.08 x 40) | x 41 to 431 = 391 px wide | y 1051 | stopped: "Text runs past the edge" |
| weight 900 + italic + paragraph spacing 80% | 26.95 px | 50.5 px (= 1.08 x 26.95 + 0.8 x 26.95 = 50.7) | x 40 to 309 = 270 px wide | y 1061 | stopped, same message |
| same typography, layer dragged up by about 7% of the frame height | 44 px | n/a | line 1 x 681 to 788 (first word) | y 1059 box edge | the "off-frame" issue is gone (only a low-contrast adjust is left; the render still stopped on that) |

Line 1 is 270 / 391 = 0.69 of the baseline width, the same ratio the format check saw (215 / 312 = 0.69). The preview and the export agree (the Step 4 DOM rows and the decoded frame have the same size and positions).

## (1) Why the size shrinks: intended fit-to-room, no double counting

`layerTextLayout` (`preview/presets.ts`) passes `maxHeightPx = max(0.12 x H, 0.96 x H - y x H + fontPx / 2)` to `layoutText` (`preview/textLayout.ts`): the block may use only the room below the layer's top, and `layoutText` bisects the font size down (never below 55% of the request) until `lines x size x lineHeight + paragraphStarts x gap x size` fits. This headline sits low (y about 0.89), so the room is the 12% floor, 129.6 px.

- Baseline: 3 lines need 3 x 1.08 = 3.24 em, so 129.6 / 3.24 = 40.0 px. The baseline is already shrunk from the 49 px request (the "312 px" line was not at full size either).
- Paragraph spacing 80% adds two gaps of 0.8 em: 4.84 em tall, 129.6 / 4.84 = 26.78 px, which is under the 55% floor (26.95 px), so the size sits on the floor and the block still overflows the room by 0.8 px (`overflow` true, warning `text-exceeds-line-or-height-limit`).
- The gap is counted once (DOM `margin-top` 0.8 x font size on lines 2 and 3 only; row pitch above), weight 900 widens text 1.7% and italic 0.8% (not a size driver for a height-limited block), `maxLines` is not set, the width factor is 1 for the bundled face. So it is none of: width factor, maxLines, double counting.
- Position decides it: at y 0.7 the same typography keeps the full 49 px; dragging the layer up gave 44 px in the real flow. This is intended behaviour ("fit to the room below the layer"), documented here, not changed.

Related, measured but not changed: the Overlays editor draws this layer at 29.6 px (its `clampLayerToBounds` first moves the layer up to 0.8604 and lays out again) while Step 4 and the export draw 26.95 px at the stored y (`toBox` in the composition does not clamp). Preview in the editor stage and the export therefore differ by about 10% for a layer that lies beyond the safe area. Changing the composition to clamp would move every such layer in saved projects, so it is left as a finding.

## (2) The layout gate: not a false positive, but the wording overstated it

`evaluateLayoutQuality` (`preview/placement/quality.ts`) tests the layout box (line boxes, including leading and descender space) against the 2% safe margin (`outsideSafeArea`, bottom limit 1059.4 px at 1080), at the stored y, not the clamped one.

- Baseline: box bottom estimated at about 1060 px (from the ink and the engine, not read from a pixel), which would put it 1 to 2 px beyond the margin; the ink ends at y 1051 (7 px inside the margin, 29 px inside the video edge). The text is not cut off: the exported frame is whole.
- Typography: the last line's ink ends at y 1061, 2 px past the margin and 19 px inside the edge; the layout box bottom is estimated at about 1075 px.
- So the stop is a real (small) safe-margin breach for the layout box, not a false positive, but the message "runs past the edge of the video / cut off by the edge" was wrong for a layer that is still fully inside the frame. Fixed: when the box is inside the frame the message is now "<Layer> is closer to the edge of the video than the safe margin." (`evidence/hl61/4-layout-gate-wording-after.png`); "runs past the edge of the video" is kept for a box that really leaves the frame; the help text says "cut off by the edge of the video, or sits inside the 2% safe margin along it". Severity and blocking are unchanged.
- "Apply all safe corrections" clicked once did not move the layer (it has a manual placement after the typography edit); moving it by hand did clear the issue.

## Tests

`src/features/personalization/shared/personalization/preview/__tests__/headlineFit.test.ts` (7 tests, deterministic measurer): 49 -> 40 px baseline (129.6 px block), 26.95 px with the typography (block 3 x 1.08 x s + 2 x 0.8 x s, overflow flagged), weight/italic alone leave 40 px, line 1 ratio 0.66 to 0.72, y 0.7 keeps 49 px, and the gate wording for a box 2 px inside the margin versus a box off the frame.

## Caveats

- One run per row; fixture clip and logo; Google Fonts blocked, so the face is the local fallback (widths differ from Inter, heights do not).
- The gate text for the "moved up" run listed a low-contrast adjust that also stops the render; the off-frame issue was absent.
- The drag also changed the horizontal alignment of the headline (it ended centred); only its size and the gate were compared.
- Ink bands come from white pixels in the frame (threshold 235 on all channels); the box bottoms are computed from the Step 4 row positions and the engine, not read from a pixel.
