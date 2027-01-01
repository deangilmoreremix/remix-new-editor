# Slice final51: Phase 11 shape gaps (masks, badge, labelled charts, motion-path boxes) and batch / cancel verification gaps

Real Chromium (`/opt/pw-browsers/chromium`, headless, software GL). Every non-local request is aborted and logged: AI / MuAPI requests = 0 in every run, page errors 0 (the only external attempt is the Remotion licence ping, blocked by the sandbox). Evidence: `docs/remotion-upgrade/evidence/final51/`. The machine was shared by four agents and ran at load 15 to 70 for long stretches, so absolute times are not comparable with earlier slices.

## 1. Phase 11 shapes (all new fields optional; saved projects load unchanged)

| Gap (slice-final45 section 4) | Result |
|---|---|
| Shape-based masks | Done. `maskTarget` (id of a video layer or Lottie clip) on any outline shape. The shape is not drawn; the target gets `clip-path: path('...')` built from the shape's own geometry (`buildShapeGeometry`), moved / rotated about the shape centre, united when several shapes name one target. The shape's draw-in (`drawIn`) is the animated reveal (the outline grows from its centre); the mask is inactive outside the shape's start / end window (target unclipped). |
| Badge kind | Done. `badge` with `badgeText`, `badgeStyle` (pill, ribbon, seal), `textColor`. Text fitted by `layoutText` (shared measurer): one line shrinks to 35 % then is cut with an ellipsis; the seal wraps to up to 3 lines. |
| Labelled charts | Done. `labels` (category labels), `showValues`, `showAxis` (0 / 50 / 100 ticks with a measured gutter), `suffix`, `fontSize`, `textColor` on `bar-chart`, new `line-chart` and `donut-chart` (slice shares, legend with colour dots). Every label is measured and fitted into its slot by `layoutText`; chart growth, line draw and donut sweep are frame-driven, labels fade in at the end. |
| Collision checks and stage boxes use the motion path | Done. `shapeSweepBox` samples the motion path (with the oriented extent when `orient` is on) and unions the box over the trip; `OverlayItem.sweep` carries it; `itemRect` (placement collision input, align / distribute box) returns it; the stage shows a dotted box for the selected moving shape in addition to its own drag box (dragging still uses the base box). |

Code: `preview/shapes.ts` (fields, normalization, badge path), new `preview/shapeExtras.ts` (label fitting, chart / badge layout, donut path, mask path, sweep box), `preview/ShapesLayer.tsx` (chart and badge bodies, mask guide), `VideoLayersLayer.tsx` and `LottieLayer.tsx` (apply the clip), `PersonalizationComposition.tsx` (passes `settings.shapes`), `preview/overlayItems.ts`, `guided/editor/OverlayItemBoxes.tsx`, `guided/ShapesPanel.tsx` (Advanced inspector: badge text / form / colour, chart values / labels / numbers / axis / suffix / label size / colour, "Use as a mask" select listing the project's clips and animations, reveal time).

Tests: `preview/__tests__/shapesFinal51.test.ts` (14 + 1), `guided/__tests__/shapesFinal51Panel.test.tsx` (4, UI to saved patch), `guided/editor/__tests__/overlayItemBoxesSweep.test.tsx` (1), `shapes.test.ts` updated for the new kinds. Old shapes: tests prove no new keys are added to them.

Chromium verification (`harness/final51-shapes.mjs`, `final51-compare.py`, `evidence/final51/compare.json`): badges (3 forms + a text too long for its pill), bar + line + donut charts with labels / values / axis, two video layers clipped by a revealing star and a rotated heart; at 16:9, 9:16, 1:1, live Player screenshot vs decoded frame of the real exported MP4 (H.264, exact frame counts). Mean absolute difference 1.2 to 1.9 of 255; 0.12 to 1.16 % of pixels differ by more than 40 levels (codec edge noise). Visual inspection of the MP4 frames: no clipped, displaced or overlapping label. Defect found by the harness and fixed: donut slice 1 and 2 had the same colour (palette repeated the fill); `chartColors` now never repeats it.

Defects found while building (fixed): `layoutText` with `maxLines: 1` does not shrink an unbreakable run (it returned 2 lines at full size for "50%"), so single-line labels use `fitOneLine` (measures width with the layout engine at several sizes, then an ellipsis).

NOT done / limits:
* Mask targets are video layers and Lottie clips. The main picture / product image layer is NOT a mask target (it is not an overlay layer; not built). The editor still stage shows a mask as a dashed outline but does not clip the clip's poster picture; the clip is clipped in the Player and the export.
* Mask keyframes / entrance animations are ignored (only draw-in and motion path move a mask); several masks are united with the nonzero rule (opposite winding could cancel).
* Chart: values 0 to 100 only, at most 8; no negative values, no second series, no stacked bars; donut has no centre text. Labels longer than their slot are shortened with an ellipsis (shown in the 16:9 chart: "Wedn...").
* A badge text too long for a pill is shrunk to 35 % and cut (readable but small); the seal wraps at 3 lines.
* The sweep box samples the path 48 times and ignores keyframes. The Chromium check of the stage sweep box is a jsdom test (`overlayItemBoxesSweep.test.tsx`); it was not clicked through the full OverlayEditor in a browser.
* Only Chromium was run.

## 2. Batch and cancel verification gaps (from slice-final48)

### 2a. 100-video batch through the real batch panel
Harness: `harness/journey/batch48.mjs` (new `SRC` env for the source clip), production modal, source clip 640x360 2.0 s with audio, 12 name shapes cycled (short, 135 characters, accented, Cyrillic, Hebrew, Arabic, Japanese, Chinese, `&`, no phone, one letter), export preference "Same as the project" (so the files are the project size, 1920x1080, 2.0 s: heavier than 640x360). Dev server (unminified). Evidence: `evidence/final51/batch100/`.

| | Result |
|---|---|
| Done / failed | **100 / 0** ("Finished, 100 of 100 done") |
| Total time | 2004.5 s (machine at load 15 to 70) |
| Per video | min 9.9 s, median 16.1 s, max 115.7 s, mean 19.7 s; about 1.18 MB each |
| Peak RSS (/proc tree of the browser) | 2400 MB (starts about 880 MB; 2123 MB after 2 min; end 1699 MB after Clear) |
| Blob URLs | created 201, revoked 200, **live 1** after Clear (the uploaded source clip), `maxRunning` 1 |
| AI / MuAPI requests | 0; page errors 0; 9 stubbed local API calls |

A first attempt failed honestly: chrome was OOM-killed by the shared container memory limit at video 65 (dmesg: `Memory cgroup out of memory`, RSS of the tree had been flat around 2.3 to 2.5 GB, growth about 190 MB over 60 videos, other agents' processes were using the rest of the 16 GB). It was re-run after the other load fell and completed. RSS grows about 3 MB per video after warm-up; no runaway. Downloads were not exercised (`DL=0`); file naming was covered in slice-final48.

### 2b. Single-render cancel, re-proved mid-render
New `harness/journey/cancel51.mjs`: Simple step 4, CDP `Emulation.setCPUThrottlingRate` (x3), the 1280x720 `source-click.mp4` fixture (5 s project, 1920x1080 output), instrumented `URL.createObjectURL`, `Worker`. Cancel clicked while the button read "Rendering... 15 %" (`evidence/final51/cancel/before-cancel-15pct.png`, `cancel-throttle3-15pct.json`).
* Cancel button present, stop took 4.3 s; no finished video, no download, "Render branded video" enabled again.
* Resources: workers created 2, alive during the render 2, **terminated 2 / alive 0 after the cancel**; blob URLs live 3 during, **1 after** (the source clip); heap 258 MB during, 174 MB after.
* Next render (CPU throttle off) finished in 25.9 s, `finished-video` shown, download `personalized-*.mp4` saved (1.85 MB); workers 4 created / 4 terminated, 0 alive. The file was not ffprobed (deleted before decode).
* An earlier x6 run (`cancel-throttle6-run1.json`) cancelled at "Rendering... 43 %" (its progress reader looked at the wrong element and logged 0; the screenshot shows 43 %): same release of workers (2/2) and URLs (live 1), next render worked. A x2 run finished before the click, so no cancel (not cited).

### 2c. Web-font fetches across a 25-video batch
Brand fonts are embedded modules (`lib/captionStudio/fonts/data/*.js` with a data-URI face), not network web fonts: a "fetch" is a request for one of those modules plus a FontFace added to `document.fonts`. The batch processor calls `ensureBrandFonts` once per video. Driving brand fonts through the Simple flow was not possible (the only UI to set them is the plan panel on a real website analysis; the stubbed discovery does not show it, and a pre-seeded saved state is overwritten on open), so this is measured by calling the exact function the processor calls, 25 times, with two alternating font pairs, in real Chromium (`harness/journey/fontcount51.mjs`, `evidence/final51/fonts/fontcount.json`): 25 calls = **2 loads + 23 cache hits**; module requests **5 in total, each family once** (Anton, Montserrat, Bebas Neue, Inter, plus the default IBM Plex Sans); FontFaces added 10, all `loaded`; no font-file or Google Fonts request; AI requests 0. Not measured: the same count through the panel's own 25-video render with a brand font applied.

### 2d. Missing logo
The batch panel has no per-recipient logo (`mediaFor` is not passed; contacts have no logo field), so a recipient "without a logo" is the template with `brand.logoUrl = null` (or a `mediaFor` override to null). Unit test `__tests__/batchMissingLogo.test.ts` (prepareRecipientInput: no throw, same layers and finite positions, override affects one recipient only, template not mutated). Chromium (`harness/final51-logo.mjs`, `evidence/final51/logo/`): 16:9, 9:16, 1:1, main frame and end card, with and without a logo, plus the decoded MP4 frame of the no-logo project: **0 broken images, 0 empty image boxes**; the logo layer draws nothing (the corner stays empty, text layers keep their positions), the end card re-centres name and call-to-action (name moves up 92 px at 1080p 16:9). No defect found; layout leaves the logo corner empty on purpose (no reflow of text into it).

## 3. Matrix rows to add / update (matrix-rows.json untouched; coordinator applies)

| id | name | files | tests | evidence | limitations |
|---|---|---|---|---|---|
| SHP-105 | Shape masks for video layers and Lottie clips (clip-path from the shape, draw-in reveal) | shapes.ts, shapeExtras.ts, ShapesLayer.tsx, VideoLayersLayer.tsx, LottieLayer.tsx, ShapesPanel.tsx | shapesFinal51.test.ts, shapesFinal51Panel.test.tsx | evidence/final51/mask-{16x9,9x16,1x1}-mp4f12.png, compare.json | no main-picture target; no mask keyframes; Chromium only |
| SHP-106 | Badge (pill, ribbon, seal) with layout-engine fitted text | same | same | badges-*-mp4f20.png | long text shrinks to 35 % then ellipsis |
| SHP-107 | Labelled bar / line / donut charts (category, value, axis labels) | same | same | charts-*-mp4f40.png | values 0 to 100, max 8, one series |
| SHP-108 | Motion-path shape: union box for selection and collision | overlayItems.ts, OverlayItemBoxes.tsx | shapesFinal51.test.ts, overlayItemBoxesSweep.test.tsx | unit only | sampled 48 points, ignores keyframes |
| SHP-104 (update) | Bar chart shape | | | | labels / axis now supported |
| BAT-100 | 100-video batch via the real panel | none | | batch100/ | 1920x1080 2 s, dev server, load 15 to 70; first attempt OOM-killed by shared memory |
| EXP-cancel (update) | Single render cancel mid-render | cancel51.mjs | | cancel/ | x3 throttle; next file not decoded |
| BAT-font | Shared font cache across 25 videos | fontcount51.mjs | overlayVideoBatch.test.ts (existing) | fonts/fontcount.json | measured through ensureBrandFonts, not the panel |
| BAT-logo | Recipient without a logo | final51-logo.mjs | batchMissingLogo.test.ts | logo/ | the panel has no per-recipient logo state |
