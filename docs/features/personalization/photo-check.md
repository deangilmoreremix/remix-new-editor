---
name: Check photos on this device
area: personalization
status: beta
added: 2026-12-13
pr: deangilmoreremix/remix-new-editor#502
route: Personalization window > Simple mode > Find your business > Photos
code:
  - src/features/personalization/shared/personalization/localAI/vision/LocalImageClassifier.ts
  - src/features/personalization/shared/personalization/guided/PhotoCheck.tsx
  - src/features/personalization/shared/personalization/guided/StepFindBusiness.tsx
---

## What it does
An optional second opinion on what each found photo shows. A small model runs in the browser, reads every photo (up to 40) and lists the ones it sorts differently from the website's page context, for example "Sorted as a product; this looks like a logo (82% sure)". Each line has its own Change button. Nothing changes until a button is pressed. Photos already placed in a video slot, rejected photos and photos it agrees on are left alone, and a photo the website protects from the browser is skipped and counted as "could not be read".

The first use asks before a one-time download of about 90 MB (OpenAI CLIP, MIT licence). It is free per use and the photos stay on the device. It needs a signed-in visitor, like the rest of the photo library.

## Limits
Tested with a stand-in model; the real model has not been run in the build environment, so how well it sorts real photos is unmeasured. The worker still sorts photos from page context and that is what feeds the Asset Finder.

## Depends on
Transformers.js, already in the app. No AI credits.

Status: built and unit-tested, not live-verified.
