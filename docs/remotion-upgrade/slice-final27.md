# Slice final27: bidi coverage on every text path, WebP and 2D transitions through the real modal, CAPT-009

Base 4df2222f3. Real Chromium only (Playwright, Chromium from /opt/pw-browsers). No AI or paid calls (every journey logged `ai: []`). Remotion stays at 4.0.540.

## Task A: forced-direction (LRO/RLO) carry on every text path

What was wrong: the override carry (`open`, `realRuns` carry, `openAtLines`) only reached the plain headline path. Word-by-word and per-unit entrance, caption cues and studio captions drew each word or unit as its own atomic box, which ends an override at its own edge.

Changes (all optional, nothing saved changes meaning):
- `PersonalizationComposition.tsx`: `mixedText` is also true when the text holds a forcing override, so word and unit entrance use plain inline spans; each wrapped row starts with its carried controls.
- `MotionText.tsx`: the analysis is taken over the whole text with spaces (it was joined without spaces) and each row gets the carry.
- `OutlineStrokeUnderlay.tsx`: new `visualWordOrder(words, rtl, carry, gaps)` (UAX #9 levels plus rule L2 over words and the gaps between them).
- `preview/studioBidi.ts` (new) and `StudioCaptionLine.tsx`: studio captions place words absolutely, so a page with a forcing override is re-placed in visual order per line; words without a forced character keep the old drawing.
- Caption cues (`CaptionsLayer`) use the same inline spans through `renderWords`.

Verification (real Chromium, hot-px limit 60):
- Browser tables (`evidence/final27/bidi/`): 104 cases 0 wrong, 67 cases 0 wrong, 16 cases 0 wrong, 10 cases 0 wrong (unchanged). New table5 (words, rowwords, rowunits, studio probe modes; Latin, Arabic, Hebrew; LRO, RLO, nested, unterminated; numbers 123-45, 1,234.5, 20%, a<b): 75 rows, 72 right, 3 flagged.
- The 3 flagged rows are Hebrew rowunits with LRO or RLO. The inverted rewrite is identical, the pictures look identical, and the Hebrew no-override control is 0. They differ by 188, 415 and 568 px; my explanation (sub-pixel kerning between per-character boxes) is not proven.
- Existing 31-case check (`final18check` + `final15-verify.py`) rerun on the final code: 31 of 31 pass, 0 failures (`evidence/final27/product/final18-rerun/verify.txt`).
- New product check `final27check.mjs` + `final27-verify.py` (preview Player vs export still, plus word / uword / uchar / uline entrance against the plain render by glyph components): 46 pass, 13 flagged (`evidence/final27/product/final27check.txt`). The flagged ones:
  - `ar-lro-plain` 82 hot px (word, unit and line variants 133 to 134): the same residue class as final18 `h-lro` (72). Glyph positions agree (glyphs-off 0).
  - `studio-he-rlo` 86 hot px: one small digit region, already 83 before this slice.
  - `lat-rlo-uchar` (2 glyphs off) and `lat-rlo-wrap-uchar` (18): per-character spans lose kerning. The no-override controls `ctl-lat-uchar`, `ctl-wrap-uchar`, `ctl-lat-uword`, `ctl-wrap-uword` are flagged too (glyphs-off 3, 7, 2, 4), so per-character drawing is a baseline difference; the RLO wrapped case is worse than its control.
  - `he-wrap-uchar` 305 hot px export vs preview.
- Hebrew is now covered beyond the table: cap-he-*, studio-he-*, he-wrap-* product cases with LRO, RLO and mixed numbers.

## Task B: WebP and 2D transitions through the real modal

Animated WebP (Advanced Mode, "Render and download (no AI)", chip "Animated WebP"), `harness/exportui/adv-render.mjs`:
- Download decoded with libwebp (Pillow's WebPAnimDecoder; webpmux, dwebp and anim_dump are not installed here) and the RIFF read by hand: 63 ANMF frames of 80 ms (5040 ms for the 5.0 s project, MP4 reference 5.000 s, difference 40 ms, under one 12.5 fps step), canvas 480x270, animation flag set, loop count 0 (forever).
- Same project exported as MP4 through the same panel; at frames 10, 30, 50 and 62 the WebP matches the MP4 (resized to 480x270): whole-frame MAD 1.9 to 3.3, text-region ink box within 1 px (frames 50 and 62 have no lettering in either). `evidence/final27/webp/webp-verify.txt`, `harness/webp-verify.py`.
- Capability: `canvasEncodesWebp()` reads `toDataURL('image/webp')`. Without it the chip is greyed out with the message "This browser cannot save WebP pictures ... Choose Animated GIF or MP4." and `exportAnimatedPicture` refuses with reason `unsupported-codec` before taking the render slot. Unit tests: `webpAnim.test.ts`, `gifExport.webpCapability.test.ts`, `exportSettingsAndAdvancedRender.test.tsx`. This was not tried in a real Safari; only the detection logic is tested.
- Batch export wrote .mp4 whatever the export setting said. Fixed in both batch paths: `bulkRenderQueue.ts` (`bulkAnimatedChoice`) and `localAI/batch/overlayVideoBatch.ts` (the Advanced "Batch branded videos" panel). Real Chromium, `journey/batch.mjs` with the export preference set to webp: 5 of 5 done, files `Acme-Plumbing-promo.webp`, `No-Phone-Bakery-promo.webp` and so on, each a 480x270, 63-frame, loop 0 WebP. The two Arabic-named files are saved by Chromium as "download" (suggested file name lost for non-ASCII names; they are valid WebP, renamed in the evidence folder). This was already the case for the MP4 batch and is not changed here.

flip-2d and cube-2d (Simple Mode step 4: pick the opening scene "Logo Burst", select a layer, Timing tab, "Scene transition style", real Play button, scrubber to exact frames, approve, Render branded video at 720p MP4, download). Script `harness/journey/final27-trn.mjs`, checker `harness/final27-trn-verify.py`:
- Play button changed to Pause while playing and the scrubber advanced (frame 75 after 2.5 s).
- Preview frames at before, 25%, mid, 75% and after the 15-frame transition were compared with the exported MP4 frame of the same number (ffmpeg, exact frame), after hiding only the editor handles and masking the editor's floating toolbar.
- Result after the fix below: whole-frame hot px 0.000 to 0.44 percent (limit 1), every region (left, centre, right third) at most 0.81 percent (limit 1.5), picture left and right edge within 1 px, logo, headline and video colour within 6.0 percent (limit 15). flip-2d PASS and cube-2d PASS (`evidence/final27/trn/verify-*.txt`).
- Bug found and fixed: the shade drawn over the turning card had no zIndex. Overlay layers carry zIndex into the thousands, so the preview left the logo and text unshaded while the export darkened them (logo 224 vs 155 at 75 percent, a visible mismatch that the earlier still-frame checks never saw). The shade now has zIndex 1000000 in `SceneTransition.tsx`; test `sceneTransitionShade.test.tsx`.

## Task C: CAPT-009

Verified and extended, not rebuilt. The Caption Studio already used the official `@remotion/captions` (`createTikTokStyleCaptions`, `parseSrt`, `serializeSrt`). The personalization cue reader stays our own because it is a superset (WebVTT inline word times, BOM, CRLF, NOTE blocks), and unit tests show it agrees with the official `parseSrt` and round-trips with `serializeSrt`. New: `captions/officialCaptions.ts` maps plain caption lines to official `Caption[]`, pages them with the official `createTikTokStyleCaptions`, and a button "Draw these lines in the Studio look" (Captions panel) turns plain lines into a Studio caption. Real Chromium: `p2s-en`, `p2s-he`, `p2s-rlo`, `p2s-ar` all 0 hot px, preview vs export.

## Proposed matrix wording (matrix-rows.json not edited)
- Bidi coverage: "Forced-direction (LRO/RLO) carry applies to headline, word and unit entrance, caption cues and studio captions; browser tables 104/67/16/10 at 0 wrong, 31-case product check 31/31, new product check 46 of 59 with the listed residues (Arabic LRO 82 to 134 hot px, Hebrew per-character kerning, per-character drawing baseline)."
- EXP-016 (animated WebP): "Verified through the real modal: 63 frames, 80 ms, loop forever, 480x270, text region within 1 px of the MP4; hidden-with-message where the canvas cannot encode WebP (detection unit-tested, not tried in Safari); batch writes .webp."
- TRN-003 (flip-2d, cube-2d): "Verified through the real modal, preview vs MP4 frames at 5 points of the transition, under 1 percent whole frame and region limits; fixed unshaded overlays in the preview."
- CAPT-009: "Official @remotion/captions is used for paging and SRT; the cue reader is a documented superset; plain lines can be drawn in the Studio look through the official page maker."

## NOT done
- Hebrew per-character kerning residue (3 rows of table5), Arabic LRO residue (82 to 134 hot px), `studio-he-rlo` 86 hot px: documented, not fixed.
- WebP never run in a browser that really lacks WebP encoding; only the detection function is unit tested.
- libwebp command line tools were not available; decoding used Pillow's libwebp binding.
- Chromium saves non-ASCII batch file names as "download" (pre-existing).
- `tsc -p .` was not used (unrelated pre-existing errors); eslint --quiet on changed files clean, `vitest run src/features/personalization` 656 files, 6627 tests pass, `npm run check:docs` up to date.
