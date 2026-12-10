---
name: Changing the video keeps your choices
area: personalization
status: beta
added: 2026-12-11
pr: deangilmoreremix/OpenHiggsBolt#339
route: Personalization window > Personalize (after choosing a different video)
code:
  - src/features/personalization/shared/personalization/roleSuggestions.ts
  - src/features/personalization/shared/personalization/guided/VideoChangeNotice.tsx
  - src/features/personalization/shared/personalization/guided/PrepareFromWebsite.tsx
  - src/features/personalization/shared/personalization/guided/StepChooseVideo.tsx
tests:
  - src/features/personalization/shared/personalization/guided/__tests__/videoChangeNotice.test.tsx
  - src/features/personalization/shared/personalization/__tests__/roleSuggestions.test.ts
---

## What it does
Simple and Advanced mode share one chosen video. If you pick a different video after filling things in, a short notice says which of your choices the new video has no place for (for example a product photo when the video has no product slot) and which new slots it adds (for example an end card). Your choices are not removed or changed: they stay in your assets and business details, and the new video just does not show the ones it has no slot for.

## Advanced mode
Advanced mode has a "Source video" section that is the same picker as Simple mode's "Your video" step, over the same state. It leaves out the recast option because Advanced already has its own Full Body Recast tab.

## Limits
It compares the slots the two videos have, not their pictures. It only reports; it does not move a choice to another slot.

Status: unit-tested. Not seen in a browser.
