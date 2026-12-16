# Export verification

**What was verified:** production `captureCompositionFrame` (renderStillOnWeb) output PNGs for 9 cases, compared with the live preview's DOM text rectangles scaled to export pixels, plus the bounding box of near-white pixels decoded from the PNG (`harness/parity.py`).

`evidence/preview-vs-export-parity.txt`: left/right edges agree within 1–5 px; top differs 6–16 px because the DOM rectangle is the line box while the pixel box is glyph ink; bottom agrees within ~4 px except where the lower line is gradient-filled (not pure white). Visual side-by-side: `evidence/*-after-export.png`.

**Not verified:** MP4/WebM output, audio sync, GIF/WebP, codec/bitrate/resolution options, cancel/cleanup, batch exports. No claim is made for them.

**Acceptance criterion used:** geometry (no run outside the frame; edges within 5 px of the preview) and visual inspection — not a similarity score, which would not catch a misaligned line.
