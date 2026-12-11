---
name: Business plan preview and image fit
area: personalization
status: beta
added: 2026-12-11
pr: deangilmoreremix/OpenHiggsBolt#339
route: Personalization window > Find a business > bulk review > Preview on video
code:
  - src/features/personalization/shared/personalization/businessPreview.ts
  - src/features/personalization/shared/personalization/guided/BusinessPreview.tsx
  - src/features/personalization/shared/personalization/BulkDiscoveryPanel.tsx
  - src/features/personalization/shared/personalization/imageFit.ts
tests:
  - src/features/personalization/shared/personalization/__tests__/businessPreview.test.ts
  - src/features/personalization/shared/personalization/__tests__/imageFit.test.ts
---

# Business plan preview and image fit

## Plan preview (bulk review)

**Where:** Find step and the Find a business page, in the bulk review list. Each business with photos has a **Preview on video** button.

**What it does:** draws the approved source video with that business's own logo, product and service photos, opening and closing frames, headline, offer, phone and CTA, using the same free in-browser preview as the preview step. Text layers from the current project are cleared for this preview, and so are its captions and the text of its library animations (such as a lower third), so a headline, spoken line or name written for another customer is never drawn on this business. A slot with no photo stays empty; it never borrows another business's photo.

**What it is not:** a finished video. Nothing renders on a server and no credits are used. It follows the photos and text in the plan, so a swap in the review list shows up the next time the preview is opened.

**Source:** `businessPreview.ts` (pure), `guided/BusinessPreview.tsx`, `BulkDiscoveryPanel.tsx` (`renderPreview`). **Tests:** `__tests__/businessPreview.test.ts`.

**Verification:** unit-tested and syntax-checked. Not yet viewed in a real browser session with a real source video.

## Image fit (crop and resize to a ratio)

**What it does:** `imageFit.ts` plans the largest crop of a target ratio inside a photo, centred on an optional focus point, and `cropToAspect` draws it on the device and returns a new data URL. The original is never changed.

**Why it exists:** previews and exports already fit every photo into its slot with cover or contain, so nothing is stretched. This is for a saved copy at an exact ratio, for example an input for an AI image tool.

**Not wired yet:** no button calls `cropToAspect` today. It is a tested building block, not a customer feature.

**Tests:** `__tests__/imageFit.test.ts`.
