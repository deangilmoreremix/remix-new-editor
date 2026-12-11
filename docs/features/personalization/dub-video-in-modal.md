---
name: Dub the video into another language
area: personalization
status: beta
added: 2026-12-11
pr: deangilmoreremix/remix-new-editor#502
route: Personalization window > Personalize > Spoken personalization > Dub this video into another language
code:
  - src/features/personalization/shared/personalization/dubJob.ts
  - src/features/personalization/shared/personalization/guided/DubPanel.tsx
  - src/features/personalization/shared/personalization/guided/SpokenPersonalizationPanel.tsx
tests:
  - src/features/personalization/shared/personalization/guided/__tests__/dubPanel.test.tsx
---

## What it does
"Dub this video into another language" sends your chosen video to the premium translate model on your MuAPI account (`heygen-video-translate`, the same one the video tools use). It translates the speech, clones the voice and matches the lips in one step, for any of the 178 languages the provider lists. The dubbed video replaces the one in the preview, and "Use the original video" puts the old one back.

## What it costs and uploads
It uses credits on your MuAPI account. When the provider can price the job first, the note shows its estimate for the language you picked; otherwise it says the provider sets the price. No price is invented. The provider fetches your video from its public address. Nothing starts until you read the note, tick the confirmation and press Start.

## When it will not start
- the video only exists in your browser (upload it to the Asset Library first; the provider has to fetch it)
- the video is longer than 120 seconds, the provider's limit
- no MuAPI key is set

## Limits
"Stop waiting" stops this page waiting; a job the provider already accepted may still finish and be charged. A result for a video you changed while it ran is not applied. Listen to the dub before you approve it: names, numbers and pronunciation can be wrong. The free local translation of overlay and caption text is in the Translate panel; the local voices are English only, so spoken dubbing is always a provider job.

## How to test
With a hosted video chosen, open the panel, pick a language, confirm and press Start; the preview should show the dubbed video. Press "Use the original video" to go back.

Status: the flow is unit-tested with a stand-in provider, and the language list and request shape were checked against the real provider definitions in the repo. It has not been run against the real MuAPI model or in a browser, so the real result and price are unverified.
