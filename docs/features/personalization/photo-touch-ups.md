---
name: Free photo touch-ups (colour, outline, brand background, logo mark, save as PNG/JPG/WebP)
area: personalization
status: beta
added: 2026-12-17
pr: deangilmoreremix/OpenHiggsBolt#339
route: Personalization window > Personalize > Your pictures in the video
code:
  - src/features/personalization/shared/personalization/preview/photoFixes.ts
  - src/features/personalization/shared/personalization/preview/photoFixesCanvas.ts
  - src/features/personalization/shared/personalization/guided/PhotoFixes.tsx
  - src/features/personalization/shared/personalization/guided/AssetUsagePanel.tsx
  - scripts/check-photo-fixes.mts
---

## What it does
Each picture in "Your pictures in the video" has a "Touch up (free, on this device)" row:
- **Fix colours** removes a colour cast (grey-world white balance) and stretches a flat, washed-out brightness range. A picture that already looks balanced is left alone and the panel says so.
- **Outline** draws a solid white outline around a see-through cutout (a product or person whose background was removed). Without a cutout it says "Remove the background first".
- **Cut out an object** lets you click an object in the picture (click again to add a missed part, or choose "Leave out" and click what should not be included). A small free model (SlimSAM, about 15 MB, Apache-2.0) outlines it on your device and the cut-out is added as a new transparent PNG. The one-time model download is asked about first.
- **On brand colour** puts a cutout on the business's main brand colour.
- **On brand gradient** puts a cutout on a gradient from the main to the accent brand colour (shown only when the business has both).
- **On another picture** puts a cutout on one of the other pictures in the library, scaled to cover the frame (cropped, never stretched).
- **Add logo mark** places the business's main logo as a small mark in the bottom-right corner of a product photo.
- **Save as PNG / JPG / WebP** adds a copy in that format. A see-through picture saved as JPG is filled with white (JPEG has no transparency) and the note says so.

Every touch-up ADDS a new picture next to the original; the original is never changed. Nothing is uploaded and no AI credits are used: it is plain pixel arithmetic in the browser, with no model and no new dependency.

## Where in the app
Personalization window > Personalize > "Your pictures in the video" (the same panel as "Trace to SVG" and "Sharpen 2x"). Logos get "Fix colours" and the format buttons only; vector (SVG) pictures get none.

## Depends on
Nothing server-side. Reads the picture through the existing image loader (so a website that blocks reading its images fails with a plain message), draws it on a canvas (scaled to at most 2048 px on the longest side), and encodes with the browser's own PNG/JPEG/WebP encoder.

## Limits
- Pictures larger than 2048 px are scaled down before the touch-up, so the added copy can be smaller than the original.
- Colour correction is deliberately gentle (a channel is never scaled by more than 1.25 or less than 0.8) so a deliberately warm or dark photo is nudged, not flattened. It is not OpenCV and does not do perspective correction.
- Not built: perspective correction (needs OpenCV.js, which is not installed), drop shadows and masking as buttons (shadow and shape already exist as layer styles).
- Object cut-out follows what the model thinks is "the object": a click on a bottle's glass may leave out its cap until you click the cap too (checked on a real photo, see below). It needs the picture to be readable by the browser, and the model needs a one-time download. Large pictures are cut from a 2048 px copy; the model itself sees at most 1024 px.
- Object cut-out has no box-drag and no "select by name" in this panel (the model supports a box; the panel only offers clicks).

Status: built and unit-tested (20 pixel tests, 14 touch-up panel tests, 10 cut-out mask tests, 9 cut-out panel tests); run in real headless Chromium on generated pictures by `scripts/check-photo-fixes.mts`, with the result files decoded again (real PNG, JPEG and WebP signatures, pixel checks), evidence in `docs/personalization/evidence/photo-fixes/`. The object cut-out was also run with the REAL SlimSAM model in Node (`scripts/check-object-cutout.mts`, same call sequence as the worker) on a real stock photo: one click on a serum bottle gave a cut-out of the bottle's glass (model score 0.92, 9.9% of the photo), corners transparent, cropped to the object; evidence in `docs/personalization/evidence/object-cutout/`. That run is Node, not a browser worker, so speed and memory are not what a visitor sees. Pictures in the browser check were synthetic, so this proves the code paths and file formats, not how pleasing the result is on a customer's real photo. Not tried in the live app.
