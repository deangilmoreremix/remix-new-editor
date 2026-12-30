# Slice parity3: animated WebP, 2D flip/cube transitions, speech clip, matrix rows

Base `f7480b889`, Remotion 4.0.540 (not bumped). Real Chromium 158 runs through the harness (`harness/export2`, `harness/trn2d.mjs`, port 5424). Matrix after this slice: AUDITED 27 -> 25, IMPLEMENTED 8 -> 8, NOT_STARTED 2 -> 0, BLOCKED 2 -> 2 (TRN-003 left, FX-009 joined; CERT-005 stays), BROWSER_VERIFIED +2 net, EXPORT_VERIFIED +2.

## Done
- **EXP-016 animated WebP** (EXPORT_VERIFIED, decoded): no WebP encoder exists in node_modules, so `webpAnim.ts` (no dependency) re-wraps still WebP frames made by `canvas.toBlob('image/webp')` into an animated RIFF (VP8X, ANIM, ANMF). Wired like the GIF: export format choice "Animated WebP" in `exportPrefs.ts` (old stored values load unchanged) and `ExportSettingsPanel.tsx`, `webp` option in `webExport.ts` -> `gifExport.ts` (`animated: 'webp'`), result typed as an image in `DemoPersonalizeProvider.tsx`, batch/extra formats use the same `resolveExportOptions`. Decoded with libwebp: 16:9 4 s -> 480x270, 50 frames x 80 ms = 4000 ms, loop forever; 9:16 3 s -> 480x853, 38 frames. Not clicked through the real UI. ffmpeg 6 cannot decode animated WebP.
- **TRN-003 flip/cube** (BROWSER_VERIFIED): new ids `flip-2d` and `cube-2d` in the existing scene-transition selector (scaleX + skewY + shading overlay, no CSS perspective; official `flip`/`cube` ids are still rejected). Preview vs export still: flip mid 0 px of 2,073,600 differ, cube 6,456 and 9,484 px. It is a 2D look only: the opening scene underneath stays flat.
- **AUD-010** (EXPORT_VERIFIED, scope narrowed in the row title): espeak-ng (installed by apt here) speech plus a drawn mouth driven by the voice envelope, 8.9 s 1080p MP4 through `exportPersonalizedVideo`; audio/video edges within 27 ms (under one frame), same as the source within 5 ms. NOT a human voice or face.
- **TYP-010** (BROWSER_VERIFIED): justified export decoded (line 1 ink 99-1820 px vs 99-1531 left-aligned). Still browser wrapping, not measured rows.
- **FX-009** -> BLOCKED with the reproduced numbers and alternatives.

## NOT done
- The other 24 AUDITED rows are audit/inventory rows (PKG-*, INV-*, BASE-001, CMP-003) or owned by other agents (CAPT-009 captions); they have no end-to-end behaviour to build and stay AUDITED. The 8 IMPLEMENTED rows are tooling/licence/docs rows and stay.
- CERT-005 Safari stays BLOCKED (no Apple device).
- WebP and the 2D transitions were not exercised by clicking the real UI; the WebP export does not work in browsers whose canvas cannot encode WebP (Safari), it fails with a message.
