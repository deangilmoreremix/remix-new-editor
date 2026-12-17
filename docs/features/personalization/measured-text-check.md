---
name: Measured text in the layout check
area: personalization
status: beta
added: 2026-12-17
pr: deangilmoreremix/OpenHiggsBolt#339
route: Personalization window > Preview and approve > Layout quality
code:
  - src/features/personalization/shared/personalization/preview/placement/measuredText.ts
  - src/features/personalization/shared/personalization/preview/placement/quality.ts
  - src/features/personalization/shared/personalization/guided/useMeasuredText.ts
  - scripts/check-measured-text.mts
---

## What it does
The layout quality check used to judge text from an estimate (characters times a width ratio). It now also measures the real text with Remotion Layout Utils once the fonts are ready, so a wide brand font that wraps onto an extra line, or a one-line text that runs wider than the video, is reported ("wraps onto 5 lines (measured)", "is wider than the video when drawn (measured)"). Where measuring is not possible the check falls back to the estimate.

## Where in the app
Personalization window > Preview and approve > Layout quality (the same list as the other layout issues; the same one-click fixes apply).

## Depends on
`@remotion/layout-utils` (already a dependency in both apps). Nothing server-side.

## Limits
- It only feeds the CHECK. How text is sized and drawn in the preview and the export is unchanged and still shared, so the two cannot disagree because of this.
- Measuring uses the layer's real font, weight, style and letter spacing, but not text shadow or the browser's "balanced" line breaking, so a boundary case can differ by one line.
- A layer is left to the estimate when no browser layout exists (for example in tests) or its font is not loaded yet.

Status: built and unit-tested (10 tests with a fake measuring function). Real Chromium: `scripts/check-measured-text.mts` shows the library's measurement plus our wrapping gives the same line counts as the browser for six texts (including a word wider than the box and wide capitals), using the browser's generic sans-serif, not a brand font. Not tried in the live app.
