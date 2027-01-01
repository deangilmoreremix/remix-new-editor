# Slice final52: Hebrew word entrance, Japanese MP4 frame, grapheme-aware typewriters

Base `2fdebc7d8`, Remotion 4.0.540, no package change, real Chromium (vite on port 5543: 5523 was already held by a process this session could not see), gate unchanged (<= 60 hot px, blur 1, channel difference > 90). No AI or paid calls. Evidence in `evidence/final52/` (text results only).

## 1. Hebrew `abc, (d) abc 1,234.5` in word entrance: 1415 -> 0 hot px

Bisect (`harness/final43check.mjs` with a case file): `שלום abc, abc` alone failed (202 hot px), `שלום עולם abc,` passed. The white fill was identical to the plain headline (fillText list compared, 0 differing white pixels); only the red stroke differed. The stroke is one SVG `<text>` with one `<tspan>` per WORD (`rowWords`), and the renderer's image of the SVG keeps no shaping across tspan boundaries (same mechanism as final43 item 1, which fixed it only for per-character units). Fix: `mergeWordRuns` (`OutlineStrokeUnderlay.tsx`) writes neighbouring words with the same fade as one tspan with the spaces inside; words whose fades differ (entrance in progress) stay apart as before.

Result: `abc, (d) abc 1,234.5` word 1415 -> 0; the nine bisect strings: word and per-word 0 on all (`evidence/final52/hebrew-word-entrance-bisect.txt`). Regression: final36 suite 56 of 56, final27 suite 59 of 59 (`final36-56cases.txt`, `final27-59cases.txt`). Found and left: `שלום עולם 1,234.5` in PER-WORD entrance is 187 hot px (not in this brief, unchanged by this fix).

## 2. Japanese 9:16 overlay + caption MP4 frame: 79 -> 1 hot px (a real defect)

Not the metric and not a fade: the first caption line was darkened in the PREVIEW. The business-introduction headline layer has a text scrim (a band gradient, peak 0.42, z-index of its text layer, up to 6599) and the caption layer sat at z 900, so in the browser the scrim painted OVER the caption (pixel brightness of the line 188 at its top rising to 255; measured at the scrim's own alpha). The export paints the captions after the layers and drew them white. Captions are the thing that must stay legible, so the preview was changed to match: `CAPTION_Z = 9000` (above every overlay layer and scrim, below the end card at 10000) for both the line and the studio caption. Real MP4 (`final43mp4.mjs`, production `exportPersonalizedVideo`, ffmpeg frame at 2.0 s): ja 9:16 79 -> 1, ar 16:9 0, emoji 1:1 0, hi 4:5 26 (`mp4-frames.txt`).

## 3. Upstream typewriters are grapheme-aware

`rve-typewriter-subtitle/TypewriterSubtitle.tsx` and `rve-logo-typewriter/LogoTypewriter.tsx` cut by UTF-16 unit. There is no adapter hook for the cut (the component owns it), so the files were edited (they were already edited copies with a deviation record) to use the product's `splitGraphemes` (`preview/textUnits.ts`, `Intl.Segmenter`) and their pins in `starfieldUpstreamIntegrity.test.tsx` were RE-PINNED ON PURPOSE (comment per entry). ASCII text types exactly as before. Verified by rendering at every frame 0..80 with an emoji / ZWJ family / combining mark / flag / VS16 string: always a whole-grapheme prefix, the full text at the end (`templates/__tests__/graphemeUnits.test.tsx`). Not re-run in a browser export (the unit test renders the real component; the product's own headline typewriter was already export-verified in final43).

## 4. Audit of every other character / typewriter / stagger effect

Real UTF-16 splits found and fixed (same re-pin treatment for the upstream files, which lost their `upstream` body hash because the body changed): `wave-text`, `rve-bubble-pop-text`, `rve-animated-text`, `rve-popping-text`, `rve-pulsing-text`, `scramble-text` (`text.split("")` -> graphemes); `social/animatedText.ts` typewriter overlay on the exported canvas (`slice` by code unit -> graphemes, with a test that no frame draws a partial cluster); `truncateText` (`designs/shared.tsx`) and `cutWord` (`batch3b/shared.tsx`) cut at a code unit; four monograms used `charAt(0)` (LogoMaskWipe, LogoReveal, CommunityChat, batch3g shared) -> `firstGrapheme`. Checked and fine: headline/caption stagger (`textUnits`), `MotionText`, `CaptionsLayer` (`[...text]` only maps layout offsets), OutlineStrokeUnderlay (code points for bidi analysis), hex-colour `split('')`, `kpi-counter` (digits), `typewriter` upstream keyboard rows (fixed ASCII), `pixel-typewriter-quote` (5x7 bitmap glyph font, no emoji). NOT changed: `social-reel` upstream `brandName.charAt(0)` (one upstream monogram, left as is).

## 5. RTL / mixed direction, six ratios, 96 frames

`final43lang.mjs`: 8 scripts (Arabic, Hebrew, Hindi, Japanese, Chinese, Korean, Thai, emoji) x 6 ratios x overlay + caption, preview vs export still: 96 of 96 within the gate, worst 26 (`lang-96cases.txt`). No regression in Arabic or Hebrew.

## Checks
vitest preview + captions + templates + social folders: 191 files, 2596 tests pass. Full `src/features/personalization` run under machine load (load average 20 to 70) had timeouts in unrelated discovery/browser tests; `catalog`, `catalogBatch3b`, `captionBackgroundTools`, `libraryAnimationsPanel` re-run pass. `npm run check:docs` up to date.
Unit tests: `templates/__tests__/graphemeUnits.test.tsx` (10), `preview/__tests__/final52.test.ts` (3), `preview/__tests__/final52caption.test.tsx` (2), one added in `social/__tests__/audioText.test.ts`. `npx eslint --quiet` clean on every changed `src` file. Chromium only; fonts of this machine only.
