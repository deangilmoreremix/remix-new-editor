---
name: Pick the photo for each part of the video
area: personalization
status: beta
added: 2026-12-13
pr: deangilmoreremix/remix-new-editor#502
route: Personalization window > "For this video"
code:
  - src/features/personalization/shared/personalization/roleSuggestions.ts
  - src/features/personalization/shared/personalization/VideoRolesPanel.tsx
---

## What it does
Each photo part of the chosen video (logo, product, service, background, closing scene) already shows the best photo the website offers. It now also lists the next best photos in a small picker, best first, with the suggested one marked. Choosing another photo and pressing Use places that one instead. Nothing changes until Use is pressed. The parts come from the video's layers, not from looking at the footage.

## Depends on
The existing photo ranking. No AI credits.

Status: built and unit-tested, not live-verified.
