---
name: Crop a found photo to the video's shape
area: personalization
status: beta
added: 2026-12-11
pr: deangilmoreremix/OpenHiggsBolt#339
route: Personalization window > Find business > open a photo
code:
  - src/shared/personalization/cropAsset.ts
  - src/shared/personalization/imageFit.ts
  - src/shared/personalization/DiscoveredAssetGrid.tsx
  - src/shared/personalization/DemoPersonalizeProvider.tsx
---

## What it does
Open a found photo full screen and press "Crop to 9:16" (or 16:9, 1:1, 4:5, whichever shape the chosen video has). The photo is cut to that shape on your device, centred, and saved as an edit on that photo. "Restore Original" puts the untouched photo back. Nothing is uploaded and nothing is generated, so it uses no credits.

## Limits
The video already fits photos into their slots without stretching, so this is only needed when a saved copy at an exact shape is wanted (for example as an input for an AI image tool). If the photo already has that shape it says so and changes nothing. The crop is centred; there is no way to move the crop yet. It is not offered on a photo whose background was removed (that photo has its own Restore Original), nor on a photo edited with AI (Restore Original would then drop the AI edit too), and not for signed-out visitors, who cannot store files. Automatic background removal leaves a cropped photo alone; a manual "Remove Background" on a cropped photo works on the cropped copy. A site that blocks reading its images can make the crop fail with a message instead of changing anything.

Status: built and unit-tested (the crop maths and the viewer button), not tried in a real browser.

If the video's shape changes later, cropping again starts from the untouched original, not from the earlier crop, so nothing is cut twice. If the original already has the new shape, the earlier crop is simply taken back. Closing the viewer, or moving to another photo, while a crop is still working stops it and saves nothing, and no error is shown for a crop you walked away from.
