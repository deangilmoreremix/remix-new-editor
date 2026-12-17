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
- **On brand colour** puts a cutout on the business's main brand colour.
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
- Not built: perspective correction (needs OpenCV.js, which is not installed), object segmentation with Transformers.js (only classification is used), drop shadows and masking as buttons (shadow and shape already exist as layer styles).
- The brand-colour background uses the main brand colour only; there is no colour picker or gradient button yet (the gradient and "another picture" backdrops exist in the code and are tested but are not offered in the panel).

Status: built and unit-tested (20 pixel tests, 11 panel tests); run in real headless Chromium on generated pictures by `scripts/check-photo-fixes.mts`, with the result files decoded again (real PNG, JPEG and WebP signatures, pixel checks), evidence in `docs/personalization/evidence/photo-fixes/`. Pictures were synthetic, so this proves the code paths and file formats, not how pleasing the result is on a customer's real photo. Not tried in the live app.
