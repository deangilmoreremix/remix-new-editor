---
name: Match lips to the spoken line
area: personalization
status: beta
added: 2026-12-11
pr: deangilmoreremix/OpenHiggsBolt#339
route: Personalization window > Personalize > Spoken personalization > Match lips to this speech
code:
  - src/features/personalization/shared/personalization/lipSyncJob.ts
  - src/features/personalization/shared/personalization/guided/LipSyncPanel.tsx
  - src/features/personalization/shared/personalization/guided/SpokenPersonalizationPanel.tsx
tests:
  - src/features/personalization/shared/personalization/__tests__/lipSyncJob.test.ts
  - src/features/personalization/shared/personalization/guided/__tests__/lipSyncPanel.test.tsx
  - src/features/personalization/shared/personalization/guided/__tests__/spokenPersonalization.test.tsx
---

## What it does
After you preview a spoken line, "Match lips to this speech" sends that speech and your video to the premium lip-sync model on your MuAPI account. The result replaces the video in the preview, and "Use the original video" puts the old one back.

## What it costs and uploads
It uses credits on your MuAPI account; the provider sets the price and no price is shown here. Your speech audio is uploaded to the provider and a copy is kept in your Asset Library. Nothing starts until you read the note, tick the confirmation and press Start.

## When it will not start
- the speech used sample data, or the script or business details changed after it was made
- the video only exists in your browser (upload it to the Asset Library first; the provider has to fetch it)
- no MuAPI key is set

If the speech is longer than the video it says so, because only the part that fits can be matched.

## Speech that starts later or is trimmed in the audio mix
When the speech comes from a voiceover in the Audio mix, it is sent as the video plays it: silence for any start delay, the file from its trim point, for its length, cut at the end of the video. That way the lips match the speech you hear in the preview and export. A speech line that plays its whole file from the first frame is sent as it is. Changing the start, trim or length prepares the audio again. Fades and volume do not affect it.

## Limits
"Stop waiting" stops this page waiting; a job the provider already accepted may still finish and be charged. Only video-to-video models are offered here. Lip sync is made from the whole original video, so it is blocked while the preview trims the start of the video or plays it at another speed (reset both in Your video first); if the trim or speed is changed while the lips are being matched, the result is not applied. Dubbing into another language is a separate step below this one (see "Dub the video into another language"): the local voices are English only. The synthetic voice is not a clone of anyone.

## How to test
With a hosted video chosen and a previewed line, open the panel, confirm and press Start; the preview should show the new video. Press "Use the original video" to go back.

Status: the flow is unit-tested with a stand-in provider. It has not been run against the real MuAPI models or in a browser, so the real result and price are unverified.
