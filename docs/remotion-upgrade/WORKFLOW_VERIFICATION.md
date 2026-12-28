# Workflow verification (Phase 17: the real user journey, plus batch UI, wide aspects, Firefox/WebKit)

Everything below was run in this container in real Chromium (`/opt/pw-browsers/chromium`, headless, no GPU) against the repo's own vite dev server. Numbers are copied from the files in `evidence/journey/`. Anything not run is listed under "Not verified".

## Re-run on the final code (slice `ui3`, branch `worktree-agent-a03f9e4fec487c6f1`)

The whole journey was run again, in real Chromium (`/opt/pw-browsers/chromium`, headless), against the repo's own vite dev server (`npx vite --port 5333`, worktree HEAD after the ui3 changes: studio caption typography, 1-line captions, SVG text stroke, PiP file upload and poster, cut-list waveform strip, vendored library assets). Scripts and fixtures are the ones described below (`harness/journey/*`); evidence is in `evidence/ui3/journey/` (step JSON with the network log, decoded frames, onset analysis).

**Network assertion in every run: AI/MuAPI requests = 0** (`ai: []` in `journey-simple-short.json`, `journey-advanced-short.json`, `journey-advrender.json`, `batch-journey.json`). Every non-local host is aborted and logged; the only external attempts were `POST https://www.remotion.pro/api/track/register-usage-point` (the Remotion web renderer's usage ping, blocked by the sandbox; not an AI call and the output is unaffected). Page errors: 0 in every run. The app's own `/api/personalization/research-business`, `/discover-assets` and `/business-profiles` were answered from local fixtures (logo, photos, product, source clip); every other `/api/*` call got a 404.

Fixtures: `fixtures/source-click.mp4` (6 s, 1280x720, tone + clicks at 1.0 / 2.5 / 4.0 s), `logo.png`, and `photo1.jpg`, `photo2.jpg`, `product.jpg` (generated gradient stills; the earlier JPG fixtures were git-ignored and were missing from this checkout, so they were regenerated and force-added).

| Step | Simple Mode | Advanced Mode | Batch, 5 recipients |
|---|---|---|---|
| Open the production modal | PASS | PASS | PASS |
| Source video (uploaded clip) | PASS (step 2) | PASS (A3) | PASS (clip uploaded in step 2 of the setup) |
| Business details + asset discovery (stubbed, local fixtures) | PASS (step 1) | PASS (A1: stubbed research + discovery) | PASS |
| Approve assets | PASS (1b, Continue) | PASS (A2: 4 assets assigned across 3 blocks, approve = keep) | PASS |
| Design | PASS (4a, recommended "Animated Bullets" added on top) | PASS (A5/A6, "Picture in Picture" added on top) | n/a (not part of the batch scenario) |
| Auto layout | PASS (3: 5 layout thumbnails, details typed) | PASS (A4: live editor with 3 handles) | PASS |
| Preview | PASS (3b: text boxes measured in the DOM, `outOfFrame: []`) | PASS (B3: edits survive the switch to Simple, `outOfFrame: []`) | n/a |
| Manual adjust (real mouse drag of the Headline) | PASS (4b, moved dx +44.5 px, dy -61.8 px, no workaround) | PASS (A7, moved 17.25 % of frame height; B3 shows the same position after the mode switch) | n/a |
| Quality check + Apply all | PASS (4c: panel opened, "Apply all safe corrections" clicked; status stays "Review required", score 90/100) | PASS (A8: "Fix all safe issues" clicked, 2 to fix -> nothing to fix; B4 check run) | n/a |
| Export without AI | PASS (5: "Render branded video", 0 AI requests) | PASS (B6 after switching to Simple; and A9 from the Advanced "Render and download (no AI)" panel) | PASS (step 4: Start, Cancel mid-run -> "Cancelled, 0 of 5 done, 5 cancelled", Retry -> "Finished, 5 of 5 done"; 10.6 to 11.4 s per file) |
| Decode the download | PASS: H.264 1920x1080, 150 frames, 5.0 s, AAC 48 kHz; clicks at 1.0 / 2.5 / 4.0 s (delta -0.02 / 0.00 / 0.00 ms against the source) | PASS: same container facts; same onsets and deltas; the Advanced-panel render is also H.264 1920x1080 | PASS: all 5 downloads ffprobe H.264 1920x1080, 150 frames, AAC; the frame at 2.0 s of each shows that contact's own name (`batch-sheet.png`: Acme Plumbing, the Arabic name, No Phone Bakery, Zed Roofing & Gutters Ltd., Mueller & Soehne Heizung with its umlauts) |

Batch details: the 5 contacts (one Arabic, one without phone, one with `&` and `.`, one with umlauts) were seeded in `remix_contact_profiles`; naming pattern `{{business_name}}-promo`; "Download all" saved 5 files. Chromium reported two of the five names as `download` (the Arabic one and the umlaut one: non-ASCII names; the panel lists the right file names and the content is right). `harness/journey/batch.mjs` now takes the output folder as its first argument and seeds 5 contacts.

Observations from this re-run (not hidden):
- The Simple final frame at 2.0 s (`final-simple-2s.jpg`) shows the headline overlapping the third bullet of the added "Animated Bullets" design and the business name. The scripted drag moved the headline up and right by design (step 4b), so the overlap is the result of the manual adjustment; "Apply all safe corrections" did not resolve it and the panel still says "Review required". Text stays inside the frame (`outOfFrame: []`), so the step is recorded as PASS, but the picture is not a clean layout.
- In Simple step 1 the panel text read "No logo found yet / No photos found yet" while the stubbed assets were already used (the logo is in the exported frames). This is the stale step-1 panel recorded as item 5 below; still not fixed.
- Firefox and WebKit were not run (only Chromium builds exist here), the source clip is 6 s, and the business lookup is a stub.

## What was mounted

The PRODUCTION modal: `src/features/personalization/mount.jsx` (`openPersonalization`) opens `DemoPersonalizeProvider` + `PersonalizationModal` with the app's own CSS. The page is `harness/journey.html` (a thin shell, no copy of any component). Simple Mode = `guided/SimpleModeWizard` (steps Find your business, Your video, Personalize, Preview and approve). Advanced Mode = the modal's tabs (Client, Assets, Overlays and Create). The final video is made by the production "Render branded video" button (`exportPersonalizedVideo`, in-browser Remotion web renderer, no server, no AI), and downloaded through the "Download video" button (a blob anchor, captured by Playwright's download event).

Source clip (committed: `harness/journey/fixtures/source-click.mp4`): 1280x720, 30 fps, 6.0 s, H.264 moving test pattern; mono AAC 48 kHz, a 1 kHz tone with 3 kHz click bursts at exactly 1.0 s, 2.5 s and 4.0 s.

Network: every request is intercepted (`harness/journey/common.mjs`). Only the app's own `/api/personalization/research-business`, `/discover-assets` and `/business-profiles` are answered, from local fixtures (logo, two photos, a product image). Every other `/api/*` call gets a 404. Every non-local host is aborted and logged. Any URL matching an AI/MuAPI pattern (muapi, openai, anthropic, replicate, elevenlabs, fal, beam, `/functions/v1/muapi-proxy`, ...) is counted. Two non-AI external hosts were also blocked and are not needed: the Remotion web renderer's usage ping (`POST https://www.remotion.pro/api/track/register-usage-point`, blocked by the sandbox) and the on-device background-removal model download (switched off with `smartvideo.bgRemoval.auto=0`).

**Result of the network assertion: AI/MuAPI requests = 0 in all 7 runs** (`ai: []` in every `reports/journey-*.json` and `batch-journey.json`). Page errors = 0.

## Journey results

Scripts: `harness/journey/journey.mjs` (Simple), `adv-journey.mjs` (Advanced then Simple), `analyze.py` (decode), `batch.mjs`, `expres.mjs`. Each step asserts and the run aborts on the first failed assertion; all runs below completed every step.

| Run | Steps passed | Wall time | Output (ffprobe) | Click onsets in MP4 vs source (ms) |
|---|---|---|---|---|
| Simple, short text | 11/11 | 74 s | H.264 1920x1080, 30 fps, 150 frames, 5.0 s; AAC 48 kHz | -0.02 / 0.00 / 0.00 |
| Simple, long text (132-char name, 102-char headline) | 11/11 | 91 s | same | -0.02 / 0.00 / 0.00 |
| Simple, RTL (Arabic) | 11/11 | 97 s | same | -0.02 / 0.00 / 0.00 |
| Advanced then Simple, short | 16/16 | 61 s | same | -0.02 / 0.00 / 0.00 |
| Advanced then Simple, long | 16/16 | 75 s | same | -0.02 / 0.00 / 0.00 |
| Advanced then Simple, RTL | 16/16 | 60 s | same | -0.02 / 0.00 / 0.00 |

Audio sync: the click onset is the first sample above 25 % of the local peak of the high-passed signal, 5 ms envelope, found in both the source file and the downloaded MP4's decoded audio (ffmpeg, 48 kHz mono). All deltas are far inside one frame (33.3 ms). The rendered video is 5.0 s (the project's 150-frame length) so the click at 4.0 s is the last one inside it; all three are inside.

Steps asserted in the Simple runs: modal opens; business name + website entered (short / long / RTL text kept exactly); asset discovery (stubbed) returns READY with Photos count; Continue approves the found assets; source video uploaded (`#guided-video-upload`); automatic layout offers the layout thumbnails and the headline/offer/cta fields take the text; Preview shows the live Remotion player, all text boxes measured in the DOM inside the frame (`outOfFrame: []` in all three text cases; RTL runs read `direction: rtl`); a recommended design is added on top; a manual drag of the Headline moved it (dx 44.5 px, dy -61.8 px in the short run); the layout quality check ran (scores 90 to 92 short, 86 to 88 long, 80 to 82 RTL after "Apply all safe corrections"); Approve; rights checkbox; Render branded video; `finished-video` shown; Download video saved.

The Advanced runs: Advanced Editing > Client "find my brand" (stubbed research + discovery, 4 assets auto-assigned across 3 blocks on the Assets tab) > Create > Source video upload > Overlays (live editor present, 3 handles) > Add a design (Picture in Picture, "add on top") > drag Headline (moved up 17.3 % of frame height) > one-click fixes panel ("Fix all") > switch to Simple Mode > the same video, details and edits are there: after the switch the dragged Headline sits at left 0.0209 / top 0.5627 of the frame against 0.0214 / 0.5628 in Advanced (long: 0.6828 vs 0.6829), the design is still present, and the quality check, approval, no-AI render and download run exactly as in the Simple runs.

Decoded text geometry: for each run `live-measure-*.json` holds the DOM rectangles of the preview text; `analyze.py` maps them to composition pixels (x1920 scale, `rect_px`) and checks in the decoded MP4 frames at 2.0 s and 3.0 s that those rectangles are inside the 1920x1080 frame and contain text-coloured pixels that the source frame does not have (`extreme_luma_px_output` 0.17 to 0.30 of the rect against 0.0 in the source). This shows the text was drawn where the live preview said, not a glyph-level comparison.

## Steps that failed or needed a workaround (found by the journey)

1. **Advanced Mode: on-video overlays were unavailable for an uploaded clip (real bug, fixed).** From the Personalizer entry the source is `prompt-only`; choosing or uploading a video sets only `previewVideo`. The Overlays section and the live preview in Advanced were gated on `source.mediaType === 'video' || 'image'`, so Advanced showed "On-video overlays are available for video and image demos" and "NO PREVIEW / PROMPT-ONLY" with a video chosen. Fix: those four conditions in `PersonalizationModal.tsx` also accept `Boolean(ctxPreviewVideo?.url)`. Re-verified: step A4 of every Advanced run asserts the gate text is absent and the editor has handles.
2. **A design added "on top" swallowed pointer events over the headline (real bug, fixed).** The frame-sized design hit area ("Move Design") sat above the text and picture layers, so the first drag grabbed the design. The journey needed a workaround (select the headline from the layer list first). Fix in `guided/OverlayEditor.tsx`: unselected text/picture layers get `zIndex: 1` above an unselected design. Re-verified: the clean runs report `workaround: null`; the headline top-most element at its centre is "Move Headline".
3. **Fixed in slice `exportui`: layout quality "Apply all safe corrections" could make text worse.** The footage-agnostic "text-contrast-bright" fix recoloured light text near-black; on a dark clip that measures 1.06:1 in exported pixels. It now raises the soft dark band instead and never recolours; designs are now checked with a measured `design-collision` issue. See `slice-exportui.md` (original finding: Simple short run, headline over the business name; Advanced long run, black text on the saturated bars).
4. **Fixed in slice `exportui`: Advanced Mode now has a no-AI "Render and download" control** (`guided/AdvancedRenderPanel.tsx`), proven by `harness/exportui/adv-render.mjs` (Advanced > render > downloaded MP4 decodes, 0 AI requests). See `slice-exportui.md`.
5. **Not fixed, recorded: after Advanced "find my brand", Simple step 1 says "No logo found yet / No photos found yet"** although the Assets tab holds the logo and photos (they are used in the render path in step 4). The step-1 panel reads its own research state.
6. Remotion's usage ping to `remotion.pro` and the model download are blocked by the sandbox; neither is AI and neither affected the output.

## Batch UI (overlay video batch)

`localAI/batch/overlayVideoBatch.ts` had no UI. Added `guided/BatchOverlayVideoPanel.tsx`, rendered by the EXISTING option-panel framework (`PersonalizationOptionPanels`) when the new registry feature "Batch branded videos (one per contact)" (`batch-overlay-video`, local, ready) is ticked in the existing "What to personalize" picker. It is in Advanced > Overlays (Simple step 4 deliberately hides all option panels). No new modal. Controls: naming pattern (`{{business_name}}`, `{{name}}`, `{{n}}`, `{{id}}`; duplicates get `-2`, `-3`), contact count, Start, progress bar + summary, Pause/Resume, Cancel, Retry failed (also re-queues cancelled), Download all, per-job Save, Clear. Records come from saved contacts (`contactStore.listProfiles`) and businesses saved from step 1. Jobs and finished files survive a reload (IndexedDB). One contact with a missing value fails with a clear message instead of rendering a raw `{{token}}`.

Real-browser proof (`batch.mjs`, Chromium, 4 seeded contacts: short, Arabic, no phone, long with `&`; naming pattern `{{business_name}}-promo`): panel appears after ticking the feature; count "4 saved contacts"; Start shows the progress bar at 0 and "Running 0 of 4 done"; Cancel clicked mid-run gives "Cancelled, 0 of 4 done, 4 cancelled"; Retry runs all four to "Finished, 4 of 4 done" (each 9.8 to 11.4 s per 1080p 5 s render); Download all saved 4 MP4s, each ffprobe H.264 1920x1080, 150 frames, with AAC; decoded frame at 2.0 s of each file shows that contact's own business name (`frames/batch-grid.png`). AI requests 0.
Observations: the Arabic file's name was reported by Chromium as `download` (the panel lists `سباكة-النور-promo.mp4`; the content is correct) - not investigated further. The failure path (a render error, a missing token) and retry-of-failed are covered by `batchOverlayVideoPanel.test.tsx` (mocked renderer), not by a real-browser run, because the seeded "No Phone Bakery" contact rendered normally (the offer/CTA text was not on screen at the sampled frame, so token handling was not exercised in the browser).

## Wide aspect ratios (4:3 and 21:9)

How aspects are defined: the `PreviewAspectRatio` union (`preview/types.ts`), composition sizes in `getCompositionDimensions` and the per-aspect tables in `preview/presets.ts` / `imagePresets.ts`, each design's `aspectRatios` list, and `templates/registry.ts` + `recommendations.ts`. Added additively: the union and a new `ALL_PREVIEW_ASPECT_RATIOS`; `PREVIEW_ASPECT_RATIOS` (the four defaults used by the "all shapes" export) is unchanged; 4:3 = 1440x1080, 21:9 = 2520x1080; layout geometry for both; `templates/aspectSupport.ts` infers support for designs that list only the four standard shapes (4:3 needs 16:9 and 1:1; 21:9 needs 16:9) and an explicit list is honoured. The "Video shape" select and the shape export panel list the two new shapes. Saved projects: `normalizePreviewSettings` still returns a saved 16:9, 9:16, 1:1 or 4:5 project unchanged (unit-tested); a saved wide project loads as wide. Behaviour change to know about: `closestAspectRatio` now maps a 4:3 or ultra-wide clip to 4:3 / 21:9 instead of the nearest standard shape.

Evidence:
- Business harness (`harness/biz`, 17 industries x 2 shapes x 2 stages, live Player + export still): 68/68 pass with 0 text outside the frame, 0 images outside, 0 unresolved tokens, 0 text/text overlaps, 0 text-over-image, quality scores 86 to 96; export stills are the composition size in all 68 and agree with the preview (mean abs pixel difference 0.92, max 2.11 of 255). `reports/biz-wide-report.json`. A pass here means the reflow keeps everything in frame at those shapes, in composition pixels (min font 43 comp px at 4:3 for the sampled row).
- Design catalog audit (`audit-templates.mjs --aspects 4:3,21:9`, 146 designs x 2 shapes x 3 text sizes = 876 renders + real export stills): 847 pass, 20 fail, 9 blocked. Every non-pass belongs to a design that already fails or is blocked at the standard shapes with the same message: `shatter-reveal`, `scene-shatter-reveal`, `community-chat` (fail at all four standard shapes), `rve-blinds-transition` (fails at 16:9 and 1:1), and `brito-promo`, `brito-line-chart`, `ink-spread-transition` (declared 16:9-only; blocked at 4:3 only, pass at 21:9). So no design newly fails because of the new shapes; 135 of 146 designs pass at both. `reports/template-audit-wide-nonpass.json`.
- Export at 720p / 1080p (`expres.mjs`, `exportPersonalizedVideo` with `scale: exportScaleForResolution`), decoded with ffprobe: 4:3 1080p = 1440x1080, 720p = 960x720; 21:9 1080p = 2520x1080, 720p = 1680x720; 16:9 control 1920x1080 / 1280x720; all H.264 + AAC, 150 frames. The 21:9 720p frame shows the long business name wrapped inside the frame (`frames/e21.png`).
- Unit tests: `preview/__tests__/wideAspects.test.ts` (7).

Limits: the 720p/1080p choice is an API option (`scale`), there is still no resolution control in the app (the earlier slice said the same). The wide shapes are not in the "export all shapes" bundle on purpose.

## Firefox / WebKit

Not run: only Chromium builds exist in `/opt/pw-browsers`. See `BROWSER_COMPATIBILITY_MATRIX.md`.

## Tests run on the final tree

`npx vitest run src/features/personalization`: 581 files, 5889 passed, 10 skipped, 0 failed (includes the new `batchOverlayVideoPanel` (3), `overlayBatchNaming` (3) and `wideAspects` (7) tests). `npx eslint --quiet` on every changed and new `src` file: clean. `npm run check:docs`: up to date.

## Not verified

Firefox and WebKit; a real (non-stubbed) business lookup; the journey with a real recipient network; text-pixel comparisons beyond the rectangle checks above; the batch failure and retry-of-failed paths in a real browser; Advanced Mode text editing by typing on the video (text was entered in Simple step 3 after the switch); long videos (the source clip is 6 s).

## Reproduce

`npx vite --port 5313` (repo root). Then, from `docs/remotion-upgrade/harness/journey`: `node journey.mjs simple short|long|rtl OUT`, `node adv-journey.mjs short|long|rtl OUT`, `node batch.mjs`, `node expres.mjs`, `python3 -I analyze.py OUT/final-simple-short.mp4 fixtures/source-click.mp4 OUT/live-measure-simple-short.json`. Do not edit `src` while a run is in progress (vite hot reload restarts the page). Wide audit: `ASPECTS=4:3,21:9 BIZ_URL=http://127.0.0.1:5313/docs/remotion-upgrade/harness/biz.html node biz/biz.mjs OUT wide` and `AUDIT_URL=http://127.0.0.1:5313/docs/remotion-upgrade/harness/index.html node audit-templates.mjs OUT --aspects 4:3,21:9`. The scripts take `CHROMIUM_PATH` and `BASE`.
