---
name: Dub the video into another language
area: personalization
status: beta
added: 2026-12-11
pr: deangilmoreremix/OpenHiggsBolt#339
route: Personalization window > Personalize > Spoken personalization > Dub this video into another language
code:
  - src/features/personalization/shared/personalization/dubJob.ts
  - src/features/personalization/shared/personalization/localAI/audio/muxAudio.ts
  - src/features/personalization/shared/personalization/guided/DubPanel.tsx
  - src/features/personalization/shared/personalization/guided/SpokenPersonalizationPanel.tsx
  - src/features/personalization/shared/personalization/guided/DubFromMix.tsx
  - src/features/personalization/shared/personalization/guided/useMixSpeech.ts
tests:
  - src/features/personalization/shared/personalization/guided/__tests__/dubPanel.test.tsx
  - src/features/personalization/shared/personalization/guided/__tests__/dubPersonalizedVideo.test.tsx
  - src/features/personalization/shared/personalization/guided/__tests__/dubFromMix.test.tsx
---

## What it does
"Dub this video into another language" sends your chosen video to the premium translate model on your MuAPI account (`heygen-video-translate`, the same one the video tools use). It translates the speech, clones the voice and matches the lips in one step, for any of the 178 languages the provider lists. The dubbed video replaces the one in the preview, and "Use the original video" puts the old one back.

## What it costs and uploads
It uses credits on your MuAPI account. When the provider can price the job first, the note shows its estimate for the language you picked; otherwise it says the provider sets the price. No price is invented. The provider fetches your video from its public address. Nothing starts until you read the note, tick the confirmation and press Start.

## Dub with my personalized speech (the supported way to dub personalized words)
In this app the speech comes from the voiceover in the audio mix (Smart Speech adds the spoken line there), prepared as the video plays it. The dubbing model cannot be given a script: it only takes a video and a language and translates whatever it hears. So once you have previewed the personalized speech (Kokoro, free, in your browser), the panel offers **"With my personalized speech on it"**. Press Start and, in order: the speech is put on your video's sound track in your browser (free; the picture is copied through untouched, only the sound changes, via mediabunny), the prepared video is uploaded, and that video is dubbed. The business name, product and offer travel inside the video. A video that only exists in your browser is fine on this route, because it is read locally and uploaded after the speech is on it.
Differences from "the video as it is": it needs real, current speech (sample data or a changed script blocks it with the reason), the speech must not run past the picture, and the note says the provider translates what it hears, so **names and numbers must be checked in the result**. This is *not* script-controlled dubbing; that is not possible with this provider model.
Real-browser evidence: `scripts/check-mux-audio.mjs` runs the mux in headless Chromium and proves the picture is kept (H.264, same size and length), the sound is replaced (440 Hz source tone to 881 Hz speech stand-in) and the file decodes cleanly (`docs/personalization/evidence/mux-audio.json`). Headless Chromium has no AAC encoder, so that run used Opus in the MP4; a visitor's Chrome or Edge may use AAC. No provider was called.

## When it will not start
- the video only exists in your browser (upload it to the Asset Library first; the provider has to fetch it)
- the video is longer than 120 seconds, the provider's limit
- no MuAPI key is set

## Limits
"Stop waiting" stops this page waiting; a job the provider already accepted may still finish and be charged. A result for a video you changed while it ran is not applied. Listen to the dub before you approve it: names, numbers and pronunciation can be wrong. The free local translation of overlay and caption text is in the Translate panel; the local voices are English only, so spoken dubbing is always a provider job.

## How to test
With a hosted video chosen, open the panel, pick a language, confirm and press Start; the preview should show the dubbed video. Press "Use the original video" to go back.

Status: the personalized route's mux is verified in a real browser (above); both routes' provider calls are unit-tested with a stand-in provider, and the language list and request shape were checked against the real provider definitions in the repo. It has not been run against the real MuAPI model or in a browser, so the real result and price are unverified.
