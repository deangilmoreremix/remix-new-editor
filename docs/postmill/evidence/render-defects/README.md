# Render defects: before / after (remix-new-editor)

Real renderer (`exportPersonalizedVideo`, `@remotion/web-renderer`) in headless Chromium, driven by
`tools/postmill-render-harness/run-defects.mjs` (a copy of `run.mjs` that uses its own asset folder and port) through
`buildFactoryProjects` + `createBulkRenderQueue`, product-showcase layout, the same 10 deterministic businesses
(assets in `/tmp/rh-assets`). Contact sheets are cut by `contact-defects.mjs` (frame at 2.0 s on the top row, end card at
4.5 s on the bottom row). I looked at every sheet listed here. MP4s are not committed.

## Defects found in the "before" frames (HEAD before this change)

1. 9:16 end card: "(555) 010-0101 ·" then "brightsmile.example" on the next line. The middle dot was left dangling at
   the end of the first line (`before-remix-9x16.png`, bottom row).
2. End card, all aspects: the logo is an opaque tile in the brand colour on an end card whose background is the brand
   colour, so the tile (and its "BS" mark) nearly disappears (`before-remix-9x16.png`, `before-remix-1x1.png`, bottom row).
3. 1:1 product showcase: the headline sat directly under the logo with a few pixels of gap and touched the logo's
   corner dot (`before-remix-1x1.png`, top row).

## Fixes

- `preview/endCard.ts` `contactRows()` + `PersonalizationComposition.tsx`: phone and website share one row with a dot only
  when the estimated width fits (88% of the frame); otherwise each goes on its own row with no separator.
- `preview/logoPlate.ts` + `preview/useLogoPlate.ts`: the end card measures the logo's dominant visible colour (48 px
  canvas, once per URL, held with `useDelayRender` so the export waits). When it is within 72 RGB units of the card colour,
  the logo gets a light rounded plate with a soft shadow. Unreadable pixels (tainted canvas, jsdom) mean no plate: the
  logo is drawn as before.
- `preview/presets.ts` (geometry only): 1:1 product/service/intro stacked layout headline 0.18 -> 0.22, tagline/offer
  0.31 -> 0.35, image 0.66 -> 0.68. 16:9, 9:16 and 4:5 geometry untouched.
- Tests: `preview/__tests__/endCardLayoutDefects.test.tsx` (12). The 1:1 geometry is pinned explicitly in that test
  (headline top edge at least 2% of the frame below the logo's bottom edge); it fails on the old 0.18 value.

## After (re-rendered with the real renderer)

- 16:9, 10 rows: 10/10 MP4 rendered, 0 failed, 0 paid-generation requests (`after-remix-16x9-report.json`,
  `after-remix-16x9.png`). Opening frames unchanged; end cards now show the plate. No layout regression seen.
- 9:16, 3 rows: 3/3 (`after-remix-9x16.png`). Contact details on two clean rows, no dot; logo tile outlined.
- 1:1, 3 rows: 3/3 (`after-remix-1x1.png`). Headline clears the logo; offer and image shifted down accordingly.

## Credits in the MP4 (Openverse provenance work)

`credits-metadata-remix-report.json`: one real render with `assetProvenance` on the footage URL carries the credit text in
the MP4 description atom (`(c)des`): `Credits:\n"QA Song" by QA Creator, CC BY 4.0 https://openverse.org/audio/qa-1`. The
same render without provenance has no description atom. `ffprobe` does not surface that atom (it only lists
`comment: Made with Remotion`), so the report reads the `ilst` box directly. Run with
`tools/postmill-render-harness/run-credits-defects.mjs`.

## Honest remaining issues

- The logo plate on these test logos reads as a white outline around the tile, not as a big plate: the tile nearly fills it.
  It fixes the vanishing tile but is a design choice, not a measured-contrast guarantee. The 72-unit RGB distance threshold
  is a heuristic tuned on 10 synthetic logos only.
- A logo whose main colour matches the card but is not dominant (e.g. a thin outline mark) is not detected.
- The dangling-dot rule estimates text width (0.6 em per character); it is not measured. A very long website on one row
  can still wrap inside its own row (it breaks within the word, no separator involved).
- The credits description is written for the first render pass only: a video with library animations (second pass) loses
  it. Players differ in whether they show the iTunes-style description atom.
- The first 9:16 frames still show the footage-driven dark band behind the headline, and the headline repeats the
  business name (data choice). Not changed.
- Test inputs are synthetic (generated logos, product photos and footage); no real customer assets were rendered.


## Tests (jsdom)

`npx vitest run src/features/personalization src/cinegen/components/edit`: 547 files passed, 5587 tests passed, 10 skipped,
0 failed (includes the new `provenanceWiring` 13, `endCardLayoutDefects` 12, `webExport.credits` 3 and
`PersonalizationModalProvenance` 6 tests). No pre-existing failures in this run.
