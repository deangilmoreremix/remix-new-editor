---
name: Footage inside the video
area: personalization
status: beta
added: 2026-12-17
pr: deangilmoreremix/OpenHiggsBolt#339
route: Personalization window > Find your business > Videos tab
code:
  - src/features/personalization/shared/personalization/preview/clipLayers.ts
  - src/features/personalization/shared/personalization/preview/ClipLayers.tsx
  - src/features/personalization/shared/personalization/guided/ClipsPanel.tsx
  - src/features/personalization/shared/personalization/guided/DiscoveredVideosPanel.tsx
  - src/features/personalization/shared/personalization/videoImport.ts
tests:
  - src/features/personalization/shared/personalization/__tests__/clipLayers.test.ts
  - src/features/personalization/shared/personalization/guided/__tests__/footageClips.test.tsx
---

## What it does
A business video found on the website no longer has to replace the whole source video. Each playable video has three more buttons, enabled after the person ticks that they have the right to use it: **Add as picture-in-picture** (a small inset in a corner), **Add as window** (a framed window in the middle) and **Add as cut-in** (full-frame footage that replaces the picture for a few seconds, behind the logo, photo and words). A video holds up to six clips.

The "Footage in your video" list (shown once a clip exists) has plain controls for each one: how it is shown, its corner, its size, when it appears, how long it stays, where in the clip it starts, and its sound (off by default). Remove takes it out. Settings are saved with the project; the file is not, so after a reload the list says "Bring it in again" and brings it back from the website address in one press.

An inset floats over the photos, logo and words, and a cut-in sits behind them. The preview and the exported file stack them the same way: the export stacks by drawing order and the preview by z-index, so the composition draws cut-ins before the layers (with no z-index of their own) and insets after them (with a z-index above every layer). `scripts/check-preview-vs-export.mts` compares the browser preview with the exported frame at the same instant and caught a cut-in that came out darker in the export than in the preview; after the fix, four frames (no clips, an inset, a cut-in, a product showcase) differ by under 2.1 grey levels on average and by at most 0.02% of pixels. Clips fade in and out over six frames, and a clip is never longer than its own file or the video.

A **Background footage** filter lists workshop, premises and other business footage. After a clip comes in, the page asks the browser's Media Capabilities API whether it can decode that size smoothly, and only says something when the answer is no or "may play unevenly in the preview"; the exported file is not affected.

## What it does not do
It does not bypass a site that does not allow its video to be copied (use Upload instead), does not play embedded YouTube or Vimeo videos (they stay reference-only), and does not create any video or spend AI credits.

## Depends on
The discovery worker's video list, the saved project, and the existing Remotion composition and web export. No new service or dependency.

Status: built and unit-tested (clip geometry, settings, controls, import); export-verified by `scripts/check-footage-export.mts`, which exports real MP4 files in headless Chromium with a picture-in-picture, a window, a cut-in and two clips at once and reads the frames back (evidence in `docs/personalization/evidence/footage/`; flat-colour fixture clips, component level, not a customer's export).
