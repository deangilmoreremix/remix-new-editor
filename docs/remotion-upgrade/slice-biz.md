# Slice `biz`: business personalization layout, layout quality, industry test projects

Remotion stays at 4.0.540. All new fields are optional; saved projects load unchanged. Nothing here calls a paid or AI service.

## 1. Field-to-layer audit and what changed
The map is code (`BUSINESS_FIELD_MAP` in `preview/businessLayout.ts`) so this cannot drift. Summary: business name, headline, tagline, offer (multi-line kept) and CTA have layers; website, phone, email/handle, opening hours reach the end card contact lines or CTA suggestions; logo and product/service pictures use image layers. Owner/first name, prices, testimonial, products and services have **no fixed layer**: they appear only as text the customer types (offer/headline/design slots) or as pictures.

Implemented (`preview/businessLayout.ts`, pure, 19 unit tests):
- **Missing fields**: empty, `undefined`/`null`/`NaN`/`N/A`/`TBD`/lorem, `[object Object]` and raw placeholders (`{{x}}`, `[[x]]`, `%X%`, `<<x>>`) draw nothing. Wired into the shared `resolveLayerText` (composition, editor, placement engine and checks all use it), the end card, and `buildPreviewInput`. A CTA that lost its object ("Call") is hidden. A phone with no digits is treated as missing.
- **Duplicates**: the end-card contact line no longer repeats the phone or website the CTA already says (the default CTA is "Visit <site>"); an offer that falls back to the headline or the name is not drawn twice. (Headline/tagline-vs-name dedupe already existed in the composition.)
- **Long values**: website shown as a person reads it (no scheme, www, tracking params), default CTA uses it. In `textLayout.ts`, a web address that still does not fit at the minimum size wraps at `/ ? & = # _ - @` and before `.label` instead of being cut mid-word (a single label wider than the box is still cut, last resort). Phones are tidied, never reformatted.
- **Logo shapes**: the end-card logo box follows the logo aspect (`endCardLogoBox`; square/unknown keeps the historical box exactly). Missing logo draws nothing.
- **Export bug found and fixed**: `rasterizeSvgImages` (SVG logos become PNGs for export) dropped `settings.imageHints`, so the exported logo was styled differently from the preview. Hints now carry over (`applyConvertedImages`, test added). Before the fix the export still showed the old sliver logo while the preview showed the new box.

## 2. Layout quality
Already present before this slice: low contrast from sampled footage with scrim credit, off-frame, excessive lines (`text-overflow`), collisions, adaptive scrim (strength follows measured footage luminance), worst-case contrast, reading speed, Fix/Fix all, block only on critical rendering failures.
Added (`preview/placement/layoutQa.ts`, 11 tests; UI tests 4):
- Detectors: `text-too-small` (below 2.2% of the shorter side, 24 px at 1080), `missing-glyphs` (canvas probe against a code point no font has), `platform-safe-area` (only for the platform chosen in the existing Safe zones tool).
- Each issue shows severity, layer, explanation and suggested fix (`issueHelp`). **Apply correction** per issue (text size up, text colour white/near-black chosen by measured contrast incl. scrim, move inside platform safe area) and **Apply all safe corrections** (one correction per layer, then the placement engine for the rest). Locked and hand-placed layers are never changed (tested).
- 0-100 score (critical 35, adjust 10, review 2; repeats on one layer count once) shown in the bar and the panel. The weights are a heuristic, not calibrated.
- Before export: unreadable/cut-off text or a critical issue shows a warning with "Apply all safe corrections" and "Render anyway". It does not block.

## 3. Safe areas and aspect ratios
TikTok, Reels, Shorts, square, 4:5, LinkedIn and landscape zones already existed (`intelligence/safeZones.ts`, estimates, adjustable). They now also feed the quality check. **4:3 and 21:9 are not done: the app supports only 16:9, 9:16, 1:1, 4:5** (`PREVIEW_ASPECT_RATIOS`), and adding a ratio touches every preset, export and UI; not attempted.

## 4. Industry test projects (measured in real Chromium)
`harness/biz/industries.mjs` (17 projects: restaurants, real estate, automotive, fitness, beauty, medical, dental, roofing, plumbing, HVAC, landscaping, ecommerce, retail, financial, professional services, agencies, local services) with accents, emoji, RTL Arabic/Hebrew, CJK, one-word and very long names, long URLs with tracking, international phones, multi-line offers, big prices, raw tokens and junk values, and wide/extreme-wide/tall/extreme-tall/transparent/missing logos, landscape/portrait/missing product pictures. `harness/biz.html`, `biz/biz-main.tsx`, `biz/biz.mjs` (runner), `biz/biz-verify.py`, `biz/glyph.mjs`.

Each project is rendered at 16:9, 9:16, 1:1, 4:5, at a mid-video frame and at the end card (17 x 4 x 2 = 136 renders) in the production Player and through the production export still (`captureCompositionFrame`). Measured per render from real DOM geometry: text outside frame, pictures outside frame, raw tokens/`undefined`/`null` in drawn text, text-over-text (ink band, 0.8 em per line) and text-over-picture overlaps.

| | text outside frame | raw tokens | text overlaps | text over picture | renders passing all |
|---|---|---|---|---|---|
| base commit (before) | 0 | 8 | 0 | 0 | 128 / 136 |
| this slice (after) | 0 | 0 | 0 | 0 | **136 / 136** |

- Export: all 136 stills decode at the composition size (0 wrong size, 0 blank); mean absolute difference between export and preview screenshot 0.93 (max 2.61) of 255 after the SVG-hint fix.
- Before-run failures were all the ecommerce project's `{{firstname}}`, `null`, `Call undefined` showing as text. The layout (outside/overlap) results were already clean before this slice, so these metrics do not discriminate for them; the visible improvements are below.
- End-card logo box (composition px, img box): extreme-wide 10:1 on 9:16 was 194x194 (visible 194x24, an unreadable sliver) and is now 475x40; extreme-tall 1:8 on 9:16 194x194 (visible 24x194) now 49x388.
- Mid-word URL breaks in the end card: 7 before, 3 after (the 3 left are one 53-letter host label wider than the card; it has no break point).
- Layout quality in the harness (68 mid-video renders): scores 96 (53) and 86 (15); issues seen were subject-unknown / contrast-unverified (no footage markers or samples in a still), missing-media (no logo/product), text-overflow (7). `text-too-small` and `missing-glyphs` never fired on the project data (this machine has CJK/Arabic/Hebrew fonts).
- Missing-glyph probe in real Chromium (`glyph.mjs`): 10 / 10 as expected (A, é, 東, م, א, emoji, $ drawn; three unassigned code points reported missing).
- Evidence: `evidence/biz/` has before/after exports for the 5 worst cases (`real-estate-9x16-endcard`, `roofing-9x16-endcard`, `landscaping-9x16-endcard`, `ecommerce-9x16-endcard`, `ecommerce-16x9-video`) and both full JSON reports. The runs use a synthetic still as the "footage" and SVG data-URI logos/pictures.

Reproduce: `cd docs/remotion-upgrade/harness && PORT=5307 npx vite --config vite.config.mjs --port 5307`, then `PORT=5307 CHROMIUM_PATH=/opt/pw-browsers/chromium node biz/biz.mjs <outDir> after` and `python3 biz/biz-verify.py <outDir> after`.

## Tests
New: `businessLayout.test.ts` 19, `layoutQa.test.ts` 11, `layoutQualityScore.test.tsx` 4, `buildPreviewInputBusiness.test.ts` 3, `svgExport.test.ts` +1. `npx vitest run src/features/personalization`: 548 files passed, 5683 tests passed, 10 skipped. eslint --quiet clean on changed files; `npm run check:docs` up to date.

## NOT done / limitations
- 4:3 and 21:9 (see above).
- No video footage in the industry run: the sampled low-contrast path, adaptive scrim and subject checks were covered by unit tests only, not by the real-Chromium project run.
- The new UI (score, Apply correction, Apply all safe, pre-export warning) is verified in jsdom only, not clicked in a real browser.
- Text-over-picture and text overlaps are measured on the preview DOM of the same composition the export draws (export pixels agree within 2.6/255 mean), not by reading text out of the exported pixels.
- Dedupe covers name/headline/tagline/offer and the end-card contact line; email/handle vs. offer text is not compared. The contact line can still break before its " · " separator.
- Transparent or light logos on the coloured end card are not recoloured; no new logo-contrast check.
- A website host label wider than the card is still cut mid-word; a phone number is never re-wrapped other than at its spaces.
- Owner name, testimonial and product/service names have no dedicated layer; only raw-token protection applies to them.
- `missing-glyphs` is not auto-fixable and cannot tell in jsdom or when no canvas exists (it then reports nothing, never a false alarm).
- `npm run build` was not run in this slice (no PR opened).
