# Slice final15: RTL brackets in captions and the CTA label, blur-in in a real MP4, full N1/N2

Base `de5bcb740`, Remotion stays 4.0.540, no package change, no new renderer, no change to `hyperframes` / `renderCompat`. Evidence in `docs/remotion-upgrade/evidence/final15/`. Harness (all real Chromium, port 5403): `harness/final15check.mjs` + `final15-verify.py` (captions / CTA, live Player vs `renderStillOnWeb` still), `harness/blurmp4.mjs` + `blurmp4-verify.py` (real MP4 through `exportPersonalizedVideo`, frames decoded with ffmpeg), `harness/bidiprobe.{html,tsx,mjs}` + `mkbidicases.py` (browser-truth table for N0/N1/N2).

## 1. Captions and the CTA label: brackets were exported unmirrored

Measured first (`evidence/final15/before/`, `cap-ar-pair.png`, `cta-ar-pair.png`: top preview, bottom export). The export drew `خدمات )التدفئة( والتبريد «الموثوقة»` as `)التدفئة(` with `«`/`»` swapped; the CTA pill showed `)عرض(`. Region MAD hides it (0.7 to 1.3, glyphs are small), so the verifier now also counts strongly different pixels after a light blur ("hot px", limit 60).

Before: 12 of 12 cases fail (hot px 75 to 665). After: 12 of 12 pass, hot px 0, whole-frame MAD 0.11 to 0.25, text-region MAD 0.40 to 1.15 (limit 6). Cases: Arabic, Arabic with Latin in brackets, Hebrew (round, square, straight quotes), Latin with an Arabic span, karaoke highlight Arabic (2 cues) and Hebrew, caption box, caption outline, CTA Arabic / Hebrew / Arabic with outline.

Fix: no second helper. `analyzeRuns` / `pieceStarts` / `realRuns` from final10 are applied to the caption words (`CaptionsLayer`: analysed once over the whole cue with the cue's script direction, passed through the new optional `paragraphRtl` argument; each word, including the highlighted and karaoke word, is written through `realRuns`) and to the CTA label rows (both the plain and the outlined `StrokedCtaLabel` rows, in `PersonalizationComposition`). Karaoke's `background-clip: text` gradient still covers the mirrored glyph spans (measured, hot px 0).

Studio captions (`StudioCaptionLine`, each word its own absolutely placed span): measured, no mirroring defect. Arabic and Hebrew studio pages 0 hot px; Arabic with Latin in brackets 107 hot px that are sub-pixel edge shifts of the Latin words (visually identical in `evidence/final15/studio/zoom.png`), not changed.

## 2. Blur-in in a real MP4

`exportPersonalizedVideo` (the production path, 1920x1080, 30 fps, 150 frames, H.264) with a blur-in headline; frames 0, 2, 4, 6, 8, 10, 12, 15, 20, 45 decoded with ffmpeg, scaled to 960x540 and compared with the live Player frame at the same index (6 cases x 10 frames = 60 comparisons, `evidence/final15/blurmp4b/verify.txt`).

| case | worst whole MAD (limit 1.5) | worst region MAD (limit 6) | min red IoU (limit 0.6) |
| --- | --- | --- | --- |
| Latin block blur-in | 1.206 | 3.54 | - |
| Latin block blur-in, outline | 1.281 | 4.30 | 0.768 |
| Latin char stagger, outline | 1.029 | 2.03 | 0.787 |
| mixed AR/Latin block | 1.279 | 3.48 | - |
| mixed AR/Latin word stagger, outline | 1.309 | 3.51 | 0.754 |
| mixed AR/Latin block, outline | 1.403 | 4.41 | 0.748 |

60 of 60 pass; nothing needed fixing. The video baseline is higher than the still path (final10 stills: whole 0.08 to 0.46) because H.264 compression and chroma subsampling add about 1.2 to whole-frame MAD and up to about 4 to the region MAD on a thin red outline; the SETTLED frame 45 of the same video shows the same numbers (e.g. block outline 4.12, mixed block outline 4.00), so the blur window adds nothing beyond compression. The red-mask IoU (0.75 to 0.80) is lower than the stills' (0.82 to 0.94) for the same reason (red edge pixels bleed in 4:2:0).

## 3. Unpaired mirrored characters: the simplified N1/N2 was wrong, now the full rule

The final10 rule ("nearest strong character or digit on each side") is NOT equivalent to the browser. Browser-truth table (`bidiprobe`: the browser draws the original string; the same string is rewritten as the exporter would draw it, mirrored characters as their counterpart and unmirrored ones as themselves in a left-to-right isolate; pixels compared, 104 strings, left-to-right and right-to-left paragraphs):

| rule | wrong decisions (glyph error 600 to 3100 px each) | evidence |
| --- | --- | --- |
| simplified (final10) | 14 of 104 | `bidiprobe-simplified-rule.txt` |
| full UAX #9 (this slice) | 0 of 104 (18 sub-pixel residues of 30 to 120 px: kerning lost at the isolate edge) | `bidiprobe-full-rule.txt` |

Typical real failure: `Step 1) بدء العمل` / `Item 2) خدمات`: the digit after Latin is Latin (W7), so the `)` is left to right and unmirrored, the simplified rule counted the digit as right to left and exported a mirrored `(`. Also `ب A(12)` (a pair around a W7 number), `a 1,2) ب`, `a 5) 6 ب`.

Implementation (`OutlineStrokeUnderlay.tsx`): `bidiClassOf` (classes L R AL EN AN ES ET CS NSM WS ON), `weakTypes` (W1 to W7), `analyzeParagraph` (weak types, isolates, BD16 pairing, N0 with the resolved classes), `resolveNeutrals` (N0, then N1 / N2 over every run of neutrals, numbers count as R). `resolveBrackets` keeps its contract (its numbers-inside-a-pair case now follows W7: `A(12)` in an RTL paragraph is left to right). `analyzeRuns` passes the whole sequence, white space included (it separates numbers), and an isolate as one neutral.

## Tests
`exporterParity.test.tsx` (now 12 table rows of N1/N2, class table, explicit direction) and `captionsLayer.test.tsx` (Arabic / Hebrew caption brackets mirrored word by word, Latin and phone number untouched, highlighted word keeps them). `npx eslint --quiet` on the 5 changed ts/tsx: clean.

## Proposed matrix row changes (not applied)
- Captions (`CaptionsLayer`) and CTA label, RTL brackets / guillemets: export unmirrored -> Done (12 real Chromium cases, hot px 75..665 -> 0).
- Blur-in entrance, real MP4: verified on stills only -> Done (60 decoded-frame comparisons, region MAD <= 4.41, red IoU >= 0.748, same as the settled frame).
- Unpaired mirrored characters: simplified N1/N2 (14 of 104 wrong vs the browser) -> full W1 to W7 + N0 to N2 (0 of 104).

## Not done
- Studio captions with Latin in brackets: 107 hot px of sub-pixel word placement (unchanged, not a mirroring defect).
- Characters outside the mirrored table (math symbols), explicit embeddings/overrides (LRE/RLE/LRO/RLO), and rule W1's isolate-adjacent NSM details are not modelled; the 104-string table has none.
- Per-glyph mirroring of Arabic harakat/presentation forms and Firefox/WebKit were not measured.
- The 4:2:0 H.264 baseline (whole MAD about 1.2) is compression, not a defect; no attempt to remove it.
