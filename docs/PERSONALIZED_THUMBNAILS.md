# Personalized Thumbnail Engine (remix-new-editor)

Free, in-browser personalized thumbnails built **on top of the existing Social Publishing thumbnail designer**. No new studio, editor, GIF encoder or backend.

Code: `src/features/personalization/components/social-publishing/thumbnail/designer/personalized/` (pure, tested) plus `PersonalizePanel.tsx` and `QualityPanel.tsx` (the **Personalize** tab and the quality block in **Checks**).

## Audit inventory (Phase 1)

| Capability | Status | Where |
|---|---|---|
| Layer model, Canvas renderer, undo/redo, snap/safe-area, text fitting, shadows, outlines, filters, blur, opacity, rotation, reorder | Already implemented and working | `designer/model.ts`, `render.ts`, `ThumbnailDesigner.tsx` |
| Design checks (clipped text, contrast, crowding, safe area, platform crop zones) | Already implemented | `model.ts` `designChecks` |
| Free cut-out of a person, enhance, sharpen | Already implemented | `designer/pictureTools.ts` (`FREE_TOOLS`) |
| PNG / JPEG export | Already implemented | `designer/exportImage.ts` |
| Outreach thumbnail designer (website shot, logo, play button, duration badge, GIF/still) | Already implemented | `src/components/outreach/ThumbnailDesigner.js`, `src/lib/outreach/thumbnail.js` |
| GIF encoding (gifenc, worker, size fallback 12→8 fps→128 colours, first-frame JPEG still for Outlook) | Already implemented | `src/lib/outreach/gifEncode.js`, `gif.worker.js`, `thumbnail.js` |
| Best-moment suggestion (sharpness, exposure, contrast) | Partially implemented (no faces, no duplicate rejection, 3 results, 8 frames) | `src/lib/outreach/thumbnailPick.js` |
| Canonical token resolver | Already implemented | `src/components/personalize/tokenSchema.js` |
| AI thumbnail templates (prompt recipes for paid generation) | Already implemented, different purpose | `src/lib/thumbnailTemplateRegistry.js` |
| `@mediapipe/tasks-vision`, `gifenc`, `qrcode` | Already installed | `package.json` |
| Konva / react-konva / OpenCV.js | Not added (the existing Canvas designer covers editing; OpenCV is not needed for the checks) | n/a |
| Circle / rounded picture frames | Missing → **added** (`ImageLayer.mask`, optional, backward compatible) | `model.ts`, `render.ts` |
| Data-driven personalized templates (30) | Missing → **added** | `personalized/templates.ts`, `compile.ts` |
| Contact → thumbnail data adapter with no invented fields | Missing → **added** | `personalized/data.ts` |
| Quality score with reasons | Partially (warnings only) → **added** score | `personalized/quality.ts` |
| Rule-based recommendations | Missing → **added** | `personalized/recommend.ts` |
| Email linked-image HTML, escaped, URL-validated | Missing → **added** | `personalized/emailHtml.ts` |
| A/B assignment and honest result reporting | Missing → **added** (logic only) | `personalized/abTest.ts` |
| Bounded, cancellable, resumable batch runner | Missing → **added** (logic only) | `personalized/batchQueue.ts` |
| Email GIF size budget (2 MB, 600×338, 3 s, 8 fps defaults) | Missing → **added** (plan only) | `personalized/gifPlan.ts` |

## How it works

`template (data) + contact data + size → compileThumbnail() → DesignProject → renderProject()`

The same project is previewed, edited (Layers tab) and exported, so preview and export match by construction. 30 templates are data over 8 shared layout families, and each one has its own composition (`personalized/looks.ts`: browser, laptop and phone mockups, whiteboard, coupon, listing card, story ring, QR card and more) built from the same shared shapes and fonts, so no two look alike. Each template lists its wordings from most to least personal; the first wording whose `{{tokens}}` all resolve is used, so a missing name falls back to a shorter line and **no token or placeholder can reach an export**. Stand-in boxes appear only in template previews, never in an applied design.

## How the personalization works (plain words)

1. **One video, many contacts.** The video never changes. Each contact gets a thumbnail (still or GIF) whose text and pictures come from that contact.
2. **Data in.** `toThumbData()` reads a contact or business through the same `tokenSchema` resolver the Personalization Modal uses (first name, business name, website, industry, city, offer, call to action, brand colour and font, logo, screenshot, photos, landing link). Nothing is renamed or invented.
3. **A layout decides what to show.** Each of the 30 templates lists its wordings from most to least personal ("{{firstName}}, I looked at {{domain}}" before "Hello!"). The first wording whose fields are all present is used, so a missing name gives a general line, never a blank or a `{{token}}`.
4. **Pictures are slots.** A slot (screenshot, presenter, logo, photo, contact photo, before/after, QR) is drawn only when a picture exists. A missing one is left off. A logo, screenshot or name is never made up.
5. **Brand colour and text contrast.** The brand colour tints the template's own palette (so a layout keeps its identity) and supplies the accent when it reads well on the background; the text colour is chosen from luminance so it stays readable. Display fonts (Anton, DM Serif Display, Caveat, Permanent Marker; open licences in `public/thumbnail-fonts/LICENSES.txt`) are bundled and loaded through the browser's FontFace API, so the preview and every export draw the same letters with no font-service call.
6. **One renderer.** The compiled `DesignProject` is previewed, edited in Layers and exported by the same `renderProject()`, so what you see is what you download.
7. **Suggestions are rules, not AI.** `recommendTemplates()` scores layouts by industry, the pictures you have, the channel and the shape. No model, no credits.

The explanations in the designer's "?" tooltips, the demo page and this section share one source: `personalized/tips.ts`.

## Tooltips, demo page and deep-dive video

- **Tooltips.** A small "?" (`Hint` in `designerUi.tsx`) sits beside the Personalize fields and picture uploads, Size and shape, the GIF controls, Video frames and Design quality. It opens on hover, keyboard focus or tap, closes on Escape, flips to the left near the screen edge, and is read by screen readers (`role="tooltip"`, `aria-describedby`). It sits outside the `<label>` so the label still points at its input.
- **Demo page** `#/thumbnail-demo` (`src/components/ThumbnailDemoPage.js`, `src/components/thumbnail-demo/ThumbnailDemo.tsx`): how it works in four steps, a live preview with sample contacts and a layout picker, switches that show what is left off when information is missing, one layout for six contacts, every field with its tip, the free designer opened in place, and the deep-dive video. The sample contacts are made up and labelled as samples; the pictures are the app's own demo images (a synthetic stock portrait, a product photo, the app window standing in for a prospect's site).
- **Deep-dive video** (`public/thumbnail-tour/tour.mp4`, poster and `tour.vtt` captions): recorded from the real demo page and designer with `node tests/e2e/thumbnail-demo/record.mjs --publish` (needs `npm run dev`; nothing is generated, saved or sent). It is silent with burned-in captions and a matching caption file, like the other tour videos; a voiceover is a later step. The page shows the video only when the file is deployed.

## Find pictures (inside the designer)

The Contact details view has a **Find pictures** section, so a business's logo and pictures can be brought in without leaving the designer.

- **Website search.** It starts from the website typed in the fields, runs the same signed-in `personalization-discovery` job the Personalization Hub's "Discover from website" uses (`personalized/websiteDiscovery.ts`), and lists the logos, products, brand and page pictures it finds. It asks for a fresh session token on every request, because a job can outlive a short-lived token; Cancel stops the search in the designer straight away and asks the server to cancel the job, best effort: if no session token is available the request is skipped, and a worker that has already started may run on until it returns (its result is discarded). A cold-start or busy answer (429/5xx) while polling is retried a few times; a job the engine reports as failed after finding some pictures still shows them.
- **Asset library.** Pictures already saved in the user's asset library (Hub, Asset Finder) are listed next to the results, up to the latest 60. The list is re-read every few seconds and again when a picture is used, so a sign-out or a switch of account hides the previous account's pictures.
- **Choosing the slot.** Pick a picture, then choose Website screenshot, Presenter photo, Business logo, Business photo or Contact photo. The likely slot is highlighted (a logo for Business logo, a product for Business photo). Nothing is placed until a slot is chosen.
- **Export-safe.** A picture the browser may read is used as it is. One the site will not share is fetched by the app's own download route (`/api/personalization/download-image`, the one the Personalization Modal uses, which refuses private addresses) and used as a copy. A copy from the public, signed-out route is refused here, because it could end up inside a saved design. If no safe copy can be made the picture is named as not usable and the slot stays unchanged (an existing logo stays, an empty slot stays empty); nothing is faked.
- **Cost and limits.** Searching uses the person's sign-in and spends no credits. It needs a signed-in session (signed out it says so and sends nothing). The 60 pictures kept from a search are the ones the discovery job found, not a live screenshot: a browser cannot screenshot another site, so for an exact page picture upload one or pick the closest page picture. People must only use pictures they have the right to use; the section says so.

## What was added (all free, in the browser)

- **Social Publishing Thumbnail Designer**: Personalize tab, which a new design opens on (a reopened saved design opens on Layers). It has two views: **1. Choose a layout** (search, categories, rule-based suggestions and all 30 templates in a box that scrolls on its own, so the page does not grow) and **2. Contact details** (fields, **Find pictures** (search a business's website, or pick from your asset library, then choose which slot each picture goes in), picture uploads, landing-link QR code, brand font upload; what is typed is kept when you switch views), Video frames tab (12-30 sampled frames, best six, rejects dark/blurry/flat/duplicate, face framing when a detector is available, manual scrubber), Layers (play button size and style), Checks (0-100 design-quality score, not a click predictor), Export (8 sizes plus custom, PNG/JPEG/WebP, email-ready animated GIF with size limit, auto-reduce, still JPEG fallback, real video frames moving behind the design).
- **Thumbnail Studio modal** (`TemplateThumbnailModal.jsx`, the panel every studio opens): a free "Design it yourself" card on the first step opens the same designer (compact, stacked layout for the narrow panel) as a three-step Brief, Design, Saved flow. The design is saved through the same `ThumbnailService.saveToStorage` path as an AI thumbnail (Storage plus library, with a "saved on this device only" fallback: if the cloud save fails the picture is kept in memory for this session only and handed to the studio, so it is not persisted anywhere and is gone when the page closes) and "Done" applies it to the studio the same way. It never calls an AI model and is labelled as using no AI credits. The AI path (Start from a design, Explore, Generate) is unchanged. Only the panel layout is covered; the older centred-dialog layout (`layout: 'modal'`) has no free card, but every studio in the app opens the panel layout.
- **Video Outreach Studio**: the existing thumbnail designer has a Look selector (classic or one of 29 templates; the QR code card is left out here because it needs the contact's landing link, which exists only in the Social Publishing designer) that drives both the live preview and every prospect's rendered still or GIF; Compare two looks (fixed split by contact id, counts and sample size, no predicted rates); bulk actions keep going past a failed prospect, Retry failed, Make the missing, Download all thumbnails (.zip); thumbnail file names are random.
- **Pictures in the designer**: frame shape (square, rounded, circle), drop shadow, border, and brightness, contrast, saturation and blur sliders, all drawn by the same renderer for preview and export.
- **Export history**: the last 50 GIF and still downloads are listed by size and time in this browser's IndexedDB (metadata only, memory fallback); it is per browser, not a server record.
- **Email and landing page**: the copied linked picture now has per-contact alt text, and updating a landing page refreshes its cover picture when a new still exists.
- **Saved designs**: name and save a design, reopen earlier versions (up to 10 revisions per name, 30 in all). The browser copy (IndexedDB) is always written first and works signed out. When signed in, each design is also synced to the owner-only `thumbnail_designs` table (migration `20261211120000_thumbnail_designs.sql`): designs made on another device appear, deletes travel as tombstones, a design over about 2.8 MB (large embedded pictures) stays on the device and the panel says so, and a failed sync leaves the browser copy untouched and shows why. The table allows 200 live designs per user and an older write never overwrites a newer one. Checked against the real database inside a rolled-back transaction: another user sees 0 rows and cannot insert, change or delete yours, and the anon role is refused. Not yet exercised end to end through a real signed-in browser session.
- **Lead Finder and research data**: saved Lead Finder prospects are already importable in the Outreach contact step; each contact's website, logo, and approved industry and city now feed the template (a missing value leaves that element out).
- **Look comparison**: per look, how many opened their page, played the video, clicked the button and left details, with the sample size. Counts only.
- Reused, not rebuilt: the Canvas renderer, `gifenc` worker encoder, `tokenSchema` resolver, the MediaPipe cutout tool, `zipStore`, the email/ShareModal builders, landing pages and per-contact engagement stats.

## Measured in real Chromium (headless, this container)

| Run | Result |
| --- | --- |
| Best-frame search, 14 s WebM | 12 frames sampled, best 6 picked, ~1 s |
| 10 / 100 / 1,000 template stills (960x540 JPEG) | 107 ms / 0.72 s / 8.4 s (about 8 ms each, about 40 KB each, heap steady) |
| 10 / 100 template GIFs (600x338, 8 frames) | 1.2 s / 12.4 s (about 125 ms each, about 170 KB each) |
| Designer end to end (Playwright): apply template, upload pictures, find frames, create GIF, download GIF and still, resize to square, export PNG | passed, no page errors |

Rendering time only. Uploads, website discovery and hosting are not included and have their own cost.

## Browser support

| Feature | Chromium (tested) | Firefox 155 and WebKit (tested, see below); real Safari and Edge (not tested) |
| --- | --- | --- |
| Canvas rendering, PNG/JPEG export | works | expected to work |
| WebP export | works | Safari may fall back to PNG |
| Picture adjustments (`ctx.filter`) | works | skipped where unsupported (Safari) |
| GIF encoding in a Web Worker | works | falls back to the main thread if no worker |
| Face detection | native detector or MediaPipe | MediaPipe only; frames ranked without faces if it cannot load |
| Brand font upload (FontFace) | works | expected to work |
| EXIF-rotated photos | upright natively (checked) | upright in current releases |

Production build (`vite build`) passes. The wider test run has two failures that also fail on the starting commit.

## Firefox and WebKit, run through the real designer

The same real-browser scripts in `tests/e2e/thumbnail-demo/` now run in three engines. Pick one with `BROWSER=chromium|firefox|webkit` (Chromium is the default), for example `BROWSER=firefox node tests/e2e/thumbnail-demo/canvas.mjs --out /some/dir`. The engines are Playwright's own builds: **Firefox 155**, and **WebKit** (the engine Safari is built on, reporting a Safari 26 user agent). WebKit is **not Safari**: Safari has its own release schedule, media stack and settings, so this is engine evidence, not a Safari sign-off. Edge was not run (it is Chromium-based).

| Script (what it checks) | Chromium | Firefox 155 | WebKit |
| --- | --- | --- | --- |
| `engine.mjs`: Outreach and Designer parity, render worker, GIF (valid, loops, first frame), no hang | pass | pass | pass |
| `engine-prod.mjs`: the **production build's** render worker draws the same pixels as the page (5 templates, 1280x720) | pass (tiny anti-aliasing differences, mean 0.05 or less) | pass, 0 differing pixels | pass, 0 differing pixels |
| `templates.mjs` (custom templates, bulk, library) | 40/40 | 40/40 | 40/40 |
| `templates30.mjs` (all 30 layouts, 5 wordings, no clipped text) | 8/8 | 8/8 | 8/8 |
| `frames.mjs` (best-frame picker, first and last frame) | 33/33 | 33/33 | 33/33 |
| `gifremote.mjs` (GIF through the real UI with remote pictures) | 22/22 | 22/22 | 22/22 |
| `canvas.mjs` (selection, groups, snapping, zoom, pan, shortcuts, export holds no editor controls) | 61/61 | 54/54 | 54/54 |
| `assets.mjs` (website pictures and facts, crop, roles, approve and reject) | 40/40 | 40/40 | 40/40 |
| `brand.mjs` (branding modes, palette, presets) | 51/51 | 51/51 | 51/51 |
| `annotate.mjs` (device frames, arrows, scrolling and pulsing GIFs) | 43/43 | 43/43 | 43/43 |
| `email.mjs` (snippet, click opens that contact's own page, hostile names escaped) | pass | pass | pass |
| `credits.mjs` (30 templates and email GIFs with no hosted or AI request) | 1/1 | 1/1 | 1/1 |
| `bulk.mjs` (6, 10 and 100 contacts, retry, bounded concurrency) | pass, 100 in 0.87 s | pass, 100 in 0.8 s | pass, 100 in 1.69 s |
| `cutout.mjs` (free background removal, no outside request) | 1/1 | **not run: no WebGL here** (see below) | 1/1 |

What these runs found and what changed because of them:

- **Safari-engine video frames were blank.** A `<video>` that is not in the page draws as all-zero pixels onto a canvas in WebKit, so the GIF's video frames were all the same picture. The frame grabbers now keep their off-screen video in the page, hidden (`attachHidden` in `src/lib/thumbnailCore/video.js`, used by the Outreach grabber and by the Designer's best-frame scan) and remove it when done. After the change the real GIF has six different frames in all three engines.
- **No WebGL means no cut-out and no face checks, and the page now says so plainly.** MediaPipe's browser runtime draws through WebGL even with its CPU delegate. Headless Firefox in this container has no WebGL, so the presenter cut-out cannot run there. The Designer now shows "The cut-out needs WebGL, which this browser has turned off or does not offer. Turn on hardware acceleration in the browser settings, or use Chrome, Edge or Safari." instead of the runtime's internal error, and the button works again afterwards. When every face check fails the best-frame scan says "Face checks are not available in this browser: frames were ranked by sharpness, light and contrast" instead of presenting picks as if faces had been checked. `cutout.mjs` and the cut-out step of `assets.mjs` check exactly this in a browser without WebGL and print a `SKIP`/`NOTE` line; the background removal itself was **not** verified in Firefox.
- **Test-only gaps, not product defects.** WebKit reports a worker script error from the Vite dev server's unstripped TypeScript worker as a page error; the production build strips it, and `engine-prod.mjs` runs that build. WebKit's `ImageDecoder` reports a loop-forever GIF as repetition count -1 (the GIF's own bytes say loop forever; the test accepts -1 in WebKit only). The first-visit product tour overlay swallowed the email test's click in a fresh WebKit profile (the test now switches the tour off the way the others do). The pan check in Firefox started with the view already scrolled to its bottom edge, so it could not move further down; the test now allows for that and still checks the horizontal move exactly. The scrolling-website GIF check ignores a few stray pixels from palette rounding.
- **Not run outside Chromium:** the touch-gesture section of `canvas.mjs` (it drives the Chrome DevTools Protocol, which only Chromium offers), the signed-in, Supabase-backed flows, and anything needing a real phone.

## WebKit engine check (WebKitGTK, not Safari)

`tests/e2e/thumbnail-demo/webkit.mjs` drives WebKitGTK 2.52 (the WebKit engine Safari is built on; installed from the Ubuntu archive with `webkit2gtk-driver`) through WebKitWebDriver under a virtual display. It is **not Safari**: Safari has its own media stack, codecs and release schedule, so this is engine evidence only.

- **Passes:** all 30 templates exported as valid JPEG and PNG (checked by file signature); a valid GIF89a email GIF, 600x338, 24 frames, 741 KB, with its JPEG first-frame still; images load; Workers, OffscreenCanvas, `createImageBitmap`, `requestVideoFrameCallback`, FontFace, IndexedDB are present; best-frame search on a 12 s WebM made from a real photo with camera motion sampled 12 frames and picked the best 6.
- **Pass gate:** the script passes only when the stills, the GIF (valid, more than one frame, fits its size limit, JPEG first-frame still), the browser features (Workers, OffscreenCanvas, `createImageBitmap`) and a best-frame run that extracted frames all succeed. Run it with `PROBE_VIDEO=<a WebM this browser can play>`: with the default MP4 tour it correctly reports FAIL here, because this build cannot play H.264.
- **WebP is not produced** by this engine; the app falls back to JPEG, names the file `.jpg` and tells the person ("this browser cannot make WebP, so a JPEG was made"). All 30 fell back this way.
- **H.264 MP4 does not play** in this WebKitGTK build (no codec plugins in the container), so the app says "Try an MP4 or WebM". WebM plays. Apple's Safari plays H.264 natively, so this is a limit of the test build, not a finding about Safari.
- **Not covered in WebKit:** tooltips, drag-and-drop canvas editing, downloads through the browser's download UI, mobile layouts and bulk generation were run in Chromium only.

## Saved-design sync against the live database (real signed-in session)

Run with the repo's QA test account on smartvid.app (emailed-code sign-in, then the app's own `supabase-token` exchange, the same path `src/lib/supabase.js` uses), against the production `thumbnail_designs` table. 16 of 16 checks passed, and every row was removed afterwards (verified: 0 rows left):

- the new account starts with no rows; two designs saved and listed back, and a plain list with no filter returns only that account's rows (row-level security);
- a write naming a different owner is refused (HTTP 403), a read of another owner's rows returns nothing, and the anon key alone gets HTTP 401;
- a delete saved as a tombstone is accepted; a late, older write to the same design is ignored by the database guard and the tombstone stays; a client clock 10 days ahead is stored capped at one day ahead;
- the 200-live-design limit: 200 live designs were created, the 201st was refused ("limit of 200 saved designs reached"), and a tombstone was still accepted at the limit.

This proves the table, its policies, its guard trigger and the sign-in exchange work for a real signed-in account. It does **not** exercise the designer's sync screen: the production app does not contain this code until the PR is merged, and the Netlify preview cannot be signed in with the production account. No sign-in code, token or session was printed or saved; the script lived outside the repo.

## Deployed website discovery: a production bug found and fixed

Checking the deployed discovery service (`personalization-discovery`, the website asset finder that feeds logos, screenshots and brand colours into the thumbnail templates) with the QA account, as a signed-in call against the real site, every start request failed with HTTP 502: `Function returned an unsupported value. Accepted types are 'Response' or 'undefined'` (6 attempts over a minute; the exchange for the database token worked, so sign-in was fine). Cause: the function file had `export default handler;` next to its named `handler`. Netlify runs a function with a default export as a request/response function and rejects this handler's `{ statusCode, headers, body }` reply. Every other classic handler in the repo exports `handler` only. The default export is removed in both repositories (remix-new-editor and OpenHiggsBolt) and a test now fails if it comes back. This is verified only by the unit tests: the fix is not live until it is deployed, so discovery against the real site has not been re-run and the thumbnail adapter has not been fed live discovery results yet.


## Known limits

- **Firefox 155 and Playwright's WebKit** ran the real-designer scripts (section above); **real Safari, Edge and real phones were not tested**. WebKitGTK was also checked earlier with a separate harness (WebKit section below). Headless Firefox here has no WebGL, so the presenter cut-out and the face checks could not run in it. Chromium phone and tablet widths were checked by emulation.
- OPFS, WebCodecs and OpenCV.js were not added: canvas, `requestVideoFrameCallback`-free seeking and MediaPipe cover the need, and the spec says to use them only where required.
- Export history lives in this browser only. Saved designs sync to the account in remix-new-editor; OpenHiggsBolt has no signed-in Supabase client in the designer, so there they stay in the browser.
- Each prospect's link shows their own thumbnail as the landing page's video cover. This reuses the existing per-contact `image` value (stored on the contact's own row, picture only, no name or email), so no database change was needed. The page's social-share preview (page-meta) stays generic for personal links by design.
- Revisions are per name (10) and per library (30 on a device, 200 in the account). The cloud copy of a design is the latest save of each revision; no separate server-side revision history table was added.
- OpenHiggsBolt received the same engine (designer and bundled Video Outreach app); see its `docs/features/personalization/personalized-thumbnails.md`.
- The A/B comparison needs no extra event fields: each prospect has their own recipient token, so the existing `video-events` pipeline already records that prospect's page open, play, button click and lead, and the card adds them up per look with the sample size. The per-look button-click count comes from the video statistics only: a click on the call-to-action of an Outreach landing page is recorded as a landing-page event (`landing_page_events`), which this comparison does not read, so that count can show zero after a CTA click on such a page. What cannot be told apart is a click on the thumbnail image itself from a link preview or image proxy opening the page; the card says so and shows counts only.
- Direct thumbnail publishing exists only where the existing integration supports it (YouTube thumbnail, Instagram video cover); others are download and manual.
- Face detection uses the browser's own detector when present, otherwise the app's MediaPipe model after the usual download prompt; if neither is available frames are ranked without faces and the panel says so.
- The bulk screen is the Outreach step. Contacts come from CSV, the phone's contacts, or the existing "Add from Lead Finder" picker (saved leads with an email). Industry and city are filled only from the research data the person approves in the Research panel, never guessed from a business name; website pictures, logos and brand colours come from Asset Finder and Brand DNA through the same research data.
- Free vs hosted: rendering is free; screenshots, discovery, storage and delivery have their own costs.

## Template designs, quality checker and measured results (this update)

- **Distinct compositions.** The design model gained gradient fills, shadows, corner radius, a starburst shape and a picture focus point; pill labels size to their text and a dark fade sits under the words on photo layouts. Tall and square canvases get their own arrangement (a stage on top and the words below, or a larger centred stage for card layouts).
- **Quality checker.** Text contrast is judged against what is really under the text: its own box, then every card, panel or tint drawn beneath it (blended in order), then the page. When a picture is under the text the colour is unknown and nothing is judged. It is a design-quality heuristic, not a click-through predictor.
- **All 30 templates exported from real pictures** (the repo's own images, 1280x720): PNG, JPEG and WebP all valid at the requested size, and an email GIF of 600x338, 16 frames at 130 ms, looping forever, 271 KB to 1.2 MB (all under 2 MB), whose first frame matches the still JPEG. Mean quality score 98 (lowest 93) with the sample contact; with every optional picture missing the lowest is 88 and no template shows a placeholder or an unresolved token.
- **Bulk, real Chromium, real engine** (`tests/e2e/thumbnail-demo/bulk.mjs`): 6, 10, 100 and 1,000 contacts at 600x338 JPEG, at most 2 jobs at once, images loaded once and reused (8 loads for the whole run), heap steady (about 60 MB to 74 MB peak at 1,000). Two jobs per run were made to fail and Retry finished them; a cancel at 41 of 100 left 59 cancelled, none started afterwards, and resuming finished all 100. No contact received another contact's pictures, no unresolved tokens, and two contacts only got the same image when everything visible was identical.
- **Email links, real browser** (`tests/e2e/thumbnail-demo/email.mjs`): the thumbnail and landing URLs are answered by test intercepts, so the landing page is a stub and the real landing-page app was not opened. This checks the generated link only: the engine's thumbnail loads in the snippet, clicking it goes to that contact's own landing URL, a name containing script is escaped and runs nothing, and http, javascript:, relative and data: URLs are refused.
- **GIF with a remote picture, real Chromium** (`tests/e2e/thumbnail-demo/gifremote.mjs`): the Animated presenter layout with its logo, website picture and presenter on a second origin that sends no CORS headers, driven through the Export panel. The same-origin `POST /api/personalization/download-image` route is stubbed in Playwright (it stands in for the real server route, which was not run). Checks GIF89a, 600x338, 24 frames, loops forever, 0.94 MB of 2 MB, the GIF and still-JPEG download buttons, PNG / JPEG / WebP exports, remote pixels in frame 0, the presenter moving and the play button pulsing frame to frame, and the GIF as email HTML.
- **Bulk at 1,000 contacts, real Chromium, through the Bulk tab** (`tests/e2e/thumbnail-demo/bulkui.mjs`): 1,000 contacts (each with its own logo and website picture), cancel at 303, Generate again (continues from 303), reload at 600 and Resume, finish, zip. Measured: 217 s of generation (about 4.6 pictures a second, 2 at a time), JS heap flat at 36 MB, Chromium memory 0.95 GB to 3.3 GB (the pictures are held as files in memory), zip 965 MB with 1,001 entries built in 6.7 s. After the reload 124 of the 600 made were brought back (the 120 MB keep-limit; the rest are made again).
- **Personalized image to thumbnail, real Chromium** (`tests/e2e/thumbnail-demo/personalizedimage.mjs`): the real result screen's "Design a thumbnail" opens the shared designer on the picture, a headline is typed, "Use this thumbnail" saves through the app's upload code, and the screen shows "Thumbnail saved". Stand-ins: the picture is a test image on a test host (nothing was generated) and storage is a stub.

Per-template results (needs, optional assets, static and GIF export sizes, quality scores with and without optional assets) are in [PERSONALIZED_THUMBNAIL_TEMPLATES.md](PERSONALIZED_THUMBNAIL_TEMPLATES.md). The deep-dive video was re-recorded on a production build after the redesign: 146 s, 17 chapters, burned-in captions plus `tour.vtt`, no voiceover (no AI voice credits were spent).

## Free-processing and background-removal checks (real Chromium)

- **No hosted or AI calls** (`tests/e2e/thumbnail-demo/credits.mjs`): all 30 templates were rendered as JPEG stills and three as email GIFs (with their JPEG first-frame still) through the real engine, while every network request the page made was recorded. 78 requests during the work: all to the local server (page code and the repo's own pictures), none to a function, API, storage or AI host, no non-GET request, no page error. This is a request check, not a read of the credit ledger.
- **Presenter background removal** (`tests/e2e/thumbnail-demo/cutout.mjs`): the existing free cut-out tool (MediaPipe, model and runtime shipped under `/mediapipe/`) removed the background from a real 1024x1024 portrait in about 0.6 s. Both top corners and both sides are fully transparent (the bottom-right corner is opaque because the person's shoulder reaches the bottom edge of this portrait, so the check does not require it), the subject is fully opaque, about 49% of pixels clear and 50% solid. It was placed on a website picture and on a colour with no fringe. MediaPipe's engine tries to send a small usage-log request (a 140-byte protobuf POST, no picture) to `odml.pa.googleapis.com`; the app now answers that one host locally (`localAI/mediapipeTelemetry.ts`, called before MediaPipe loads in the cut-out and face loaders), so a cut-out makes no request outside this site. The check fails if any outside request (other than the page's web fonts) appears.
- **Walkthrough plays inside the app** (production build served locally): the `#/thumbnail-demo` page loaded `/thumbnail-tour/tour.mp4` (H.264, 146 s, 1280x720) with its captions track, playback started and advanced past 2 s, and no request failed. The deployed Netlify preview was not reachable from here, so playback there is not checked.


**Phone and tablet widths (Chromium emulation, real stylesheet, production build):** the demo page and the designer were opened at 390, 360 and 768 px wide. Content stacks into one column and the designer toolbar wraps; nothing inside the thumbnail pages overflows. At 390 and 360 px the whole app page scrolls sideways by 7 px because two fixed app-shell containers (`#timeline-modal-root`, `#alert-service-root`) are wider than the viewport. That comes from the shell, not these pages (the home page does not show it), and was left alone. Real phones and Safari/Firefox were not tested.

## Bulk tab in the designer (one thumbnail per contact)

The designer has a **Bulk** tab next to Personalize. Pick a layout in Personalize, then paste or upload a `.csv` or `.tsv` list (one contact per row, header row first). Columns are matched by their usual names (name, business, website, logo, screenshot, brand colour, headline, offer, call to action, landing page) and can be changed in **Match columns**.

- **Nothing is made up.** A blank cell stays blank and that spot is left off. A picture link that does not start with `https://` (or is not a data or blob address) is ignored, with a warning on that row. A row with no name and no business is held back ("Needs a name"); a repeated contact is flagged.
- **Each contact gets only their own pictures.** Only the campaign wording (headline, subtitle, offer, call to action), the presenter and the sender's font carry over from the open design, and only where the row is empty.
- **Controlled work.** At most two thumbnails are drawn at a time; a picture shared by address is loaded once. Cancel stops the run, Retry redoes the failed rows, and each row has Edit, Download and Make again. The first 50 rows show a preview; all rows are generated.
- **Output.** PNG, JPEG or WebP at the open design's size (kept under 2 MB each). **Download .zip** holds one file per contact plus `manifest.csv` (row, contact, business, file, status, note, size, landing page link); the manifest escapes cells that would run as spreadsheet formulas.
- **Wording with fields.** Under **Wording for everyone** write a headline or subtitle once and use **Insert field** (first name, business name, website and so on, from the existing token list). Each contact gets their own; a contact missing a field falls back to the layout's own wording, never a blank or a {{token}}. A headline column in the list wins over it.
- **Free.** Drawn in the browser with the same renderer as the preview and export. No AI call and no credits.
- **Kept across a reload, zip built from the pictures themselves.** The batch is saved in this browser while it runs (at most 8 seconds behind) and again when it stops; see "resume a bulk batch" below. The zip is made from the finished pictures without joining them into one big array and refuses past the 4 GB limit of the zip format, with a message to download in smaller lists. A 1,000-contact PNG batch is about 1 GB, so for that many choose JPEG or split the list.

Code: `designer/BulkPanel.tsx` (screen) and `designer/personalized/bulk.ts` (table reading, column match, per-contact values, manifest; tests in `personalized/__tests__/bulk.test.ts`). Browser-checked in Chromium with 12 rows: all made in about 1 s, 12 different files, each with its own name, logo and colour.

## Favorites and recently used layouts

Every layout card in Personalize has a star. Starred layouts appear under **Your favorites** and the last six used under **Recently used**, above the suggestions (not while searching or filtering). They are kept in this browser only (template ids, nothing about contacts).

## Copy, paste, align, flip and zoom

In the Layers tab each layer has a copy button; "Paste copied layer" (or Ctrl/Cmd+V on the canvas) puts a nudged copy on top, and it also pastes into another design opened in the same tab. The layer's Align buttons snap it to an edge or the middle of the canvas. A picture can be flipped left-right or top-bottom (text and shapes are not mirrored). The Fit / 150% / 200% buttons under the canvas enlarge it inside a scrolling box; dragging still lands where you point. Tick the box on two or more layers to align them to each other, spread three or more out evenly, or delete them together. Grouping so they move as one, drag-selecting on the canvas and pan are not built yet.

## Brand colour from the logo and saved contacts in Bulk

In Personalize > Details, once a business logo is set, "Use the logo's colour" picks the logo's main colour (ignoring white, black and see-through areas) and fills the brand colour. It is read in your browser. If the logo comes from another site that does not allow pixel reading you get a message and can pick the colour by hand. In the Bulk tab, "My Outreach contacts" fills the list from the contacts saved in Video Outreach, including Lead Finder results you added to a campaign.

## Designing a thumbnail from Video Pages, and annotating screenshots

In the Video Pages editor, the picture field of the video slot now has "Design a thumbnail" (or "Edit / redesign thumbnail" when the picture was made here). It opens the same designer in a window, saves the picture to your account with the app's normal upload, and puts its address in the field. If it cannot be saved, the window stays open with a message so nothing is lost.

In the designer, "Annotate a website screenshot" adds highlight boxes and circles, arrows, numbered markers, an underline, a spotlight that dims everything except one region, callout text and the website address. Each is a layer you can move, resize, turn and recolour.

## Compare two saved versions, and resume a bulk batch after a reload

- **Compare**: in Saved designs, tick any two versions and press "Compare ticked versions". They are drawn side by side (older on the left) with a plain-words list of what changed (wording, colours, pictures, moved or resized layers, added or removed layers, background, size, layer order). The list is read from the saved data, not guessed. Each side has "Restore this version": it saves that version again as the newest revision and opens it, so nothing in the history is overwritten. Layers that were renamed-by-reapplying a layout are paired by name so they are not reported as removed and added.
- **Bulk resume**: the batch you are working on (contact list, column match, wording, per-row edits, finished and failed rows) is kept in this browser. After a reload the Bulk tab offers "Resume"; finished thumbnails stay available and Generate only makes the rest. One batch is kept, up to 120 MB; if it is larger, the oldest finished pictures are dropped and made again on request. Previews on screen are capped at 50; the zip always contains every row.

## Whose brand: theirs, yours or both

Under Contact details, "Whose brand?" has three choices. **Their brand** (default) uses the contact's logo and colour. **My brand** uses only your logo and colour; if you have not added a logo the layout shows none (the contact's logo is never shown as if it were yours). **Both brands** keeps the contact's logo and colour and adds your logo on a small plate in the bottom-left corner. **Apply business branding** takes the colour from the logo when none is set, then redraws the layout you used last with the chosen brand. Layers you locked are kept, and Undo reverses it.

## Approve, hide and give roles to found pictures

In "Find pictures", pick a picture and choose where it goes: business logo, your logo, website screenshot, presenter, contact photo, or a business, product, service, storefront or team photo. The role is remembered and shown on the picture. Product and service photos are handed to the layouts as products and services, so industry layouts pick the right one. "Not this one: hide it" hides a picture from every later search; "Hidden pictures" brings it back. These choices are saved in this browser only.

## Select, group and move around the canvas

- **Select several layers**: drag a box on empty canvas (anything it touches is selected, turned layers by their turned outline), Shift-click to add, Ctrl or Cmd-click to toggle, Escape to clear. Locked and hidden layers are not selected by the box. This is the same selection as the ticks in Layers.
- **Groups**: with two or more selected, Group (under the canvas) makes a named group. Clicking any member selects the whole group; dragging moves it, the corner squares scale it with its proportions (text size scales too) and the round knob turns it as one. Duplicate, Lock, Hide, Forward, Backward, To front and To back act on the whole group; Ungroup frees the layers; the name can be changed. Groups are one level: no groups inside groups.
- **Snapping guides**: while you drag a layer or a group, its edges and middle pull onto the canvas edges and middle and onto the edges and middle of other layers, and a pink line shows what it caught. The lines are only on screen and never in the exported picture. Hold Alt while dragging to skip the pull, or switch it off with the Snap button. Snapping applies to dragging, not to resizing, turning or arrow-key nudges.
- **Touch**: pinch with two fingers to zoom, move two fingers together to move the view, tap to select and drag with one finger to move a layer.
- **Shortcuts** (click the canvas first so it has focus): Ctrl or Cmd with G groups, with Shift+G ungroups, with D duplicates, with A selects everything, with 0 fits the canvas, with + or − zooms, with Z undoes and with Shift+Z or Y redoes. Group changes undo and redo in one step.
- **Move around a zoomed canvas**: Ctrl or Cmd with the wheel (or a trackpad pinch) zooms about the pointer, up to 4 times. Hold Space and drag, use the Hand button, or drag with the middle mouse button to move the view; Reset view returns to Fit.

## MP4 preview of an animated thumbnail

Under "Animated GIF and email-ready picture" there is a **Make MP4** button. It draws the same animation frames as the GIF and encodes a real H.264 MP4 in your browser, with no server and no AI credits. It uses the app's existing `mediabunny` dependency, loaded only when you press the button.

- The MP4 plays once; the GIF is the one that loops, and email apps cannot play MP4, so keep using the GIF and JPEG for email.
- Length and width come from the Seconds and Width boxes. Sides are made even because H.264 needs that.
- If the browser cannot encode H.264 (it needs WebCodecs on a secure page), the button says "MP4 not supported here". A WebM is never renamed to .mp4.

## Movement choices

The Movement box lists only effects that would change your design: pulsing play button, moving presenter, drifting website, greeting fade, headline pop, text drifting sideways and bouncing badge. A design with nothing to move says so. Every effect starts from your full design, so the first frame (and the JPEG for email) is exactly the still. The animation library's motion graphics are for the personalized video, not the thumbnail.

## From a personalized image to a thumbnail

When the Personalization Modal finishes a personalized image that has a web address, a **Design a thumbnail** button sits beside Download and Edit in Image Studio. It opens the same free thumbnail designer with that picture as the background, and shows a link to the saved thumbnail when you finish. If the picture exists only inside your browser the button is not shown. Nothing is sent to an AI model.

## Fields in your own text, and My templates

In the text editor under Layers, **Insert a field** puts a contact's name, business, website, location, offer or call to action into the text where your cursor is. The design keeps the field (for example `{{firstName}}`); the preview, the checks and every export (PNG, JPEG, WebP, GIF, MP4) show the value of the contact you chose in Personalize. A field with no value is left out, so a placeholder never reaches an export. Words that came with a layout are plain text, not fields.

**My templates** (top of the Personalize tab) holds the designs you saved as reusable templates. Open **Save the open design as a template**, give it a name, a category (type a new one or pick an existing one), a few tags and, if you like, a movement for its GIF, then press **Save as template**. Each template shows a small picture drawn by the same renderer as your exports, its category, size, how many fields it has and whether it has motion. You can search by name, category or tag (capitals and accents are ignored), filter by category, star the ones you use most (Starred filter), make a copy, delete one (with its earlier versions), or open one to keep editing. Saving the same name again keeps the earlier version.

- **Fields and pictures.** Put fields like `{{firstName}}` or `{{businessName}}` in the text with **Insert a field**. A template with a logo or a website picture holds a slot for each: for every contact their own logo and website picture go in, and a slot a contact has nothing for is left empty. One contact never gets another's picture, and a field with no value is left out, so no `{{token}}` or placeholder reaches a thumbnail. Text that names the sender (not a field) stays the same for everyone, so turn those into fields too; the save form warns when a design has no fields at all.
- **Fitting.** Text that gets longer for a contact (a long business name) is made smaller, down to half its size, until it fits its box. A single very long word, or Chinese and Japanese text with no spaces, is broken between characters instead of running off the picture. Bulk tells you which text was made smaller.
- **Motion.** The movement you chose becomes the GIF default when you open the template.
- **Bulk.** Press the people icon on a template, then open **Bulk**: it says "Your template: ..." and uses the template's own size. Each contact's values, logo and website picture are used. A batch made with your own template is not kept across a reload (the built-in layouts are).
- **Favorites follow your account.** Starred layouts (built-in and your own) are saved in this browser and, when you are signed in, in your account profile, so another device shows the same stars. The newer of the two lists wins; only template ids are stored. Signed out, they stay in this browser.
- A picture pasted into a Bulk list that is too long for one cell (about 8,000 characters, so most real photos) is now ignored with a message instead of being cut off and drawn blank. Use an https link to it.

Saved designs without template details are still listed under **Saved designs to reuse**.

Firefox and WebKit ran the custom-template flow (40/40 in each); real Safari was not checked. Templates are stored with your saved designs, so they follow the same limits (200 per account, 10 versions of each name).

## Video Pages: the contact's details, an animated cover and the share image

In the Video Pages editor, the video slot's picture field opens the designer with the page's video and title and, when you are previewing a contact ("Preview as"), that contact's name, business, website, offer and logo. Only what the contact has is filled in. Because the picture is shown to everyone who opens the page, a note under the field says whose details it opened with; a contact's own picture (set in Video Outreach) still replaces it on their personal link.

The **Animated cover picture** field has "Make an animated cover". Make a GIF in the designer's "Animated GIF and email-ready picture" box, then press "Use as animated cover". The GIF is saved to your account with its first frame as a JPEG. On the page the GIF moves over the video until the video is played; the play button stays on top. With "reduce motion" the browser shows the GIF's still first frame instead. It needs an https address and is ignored otherwise.

"Earlier thumbnails" under the picture field lists up to six you made for this page and field in this browser; click one to bring it back. They are not kept in your account.

The page poster in the Video Pages media box has "Design a thumbnail" too. The poster is what link previews show (og:image and twitter:image) for the published page, so it opens without any contact's details. A personal link (`?c=`) always gets the page's generic preview.

## The house look and portraits

Fifteen of the 30 layouts (the website, presenter, brand, meeting, follow-up, onboarding, QR and profile families) share one navy background with a lime accent, so a campaign looks like one family. The presenter is a large upright portrait with a ring. Industry and offer layouts keep their own colours. A contact's brand colour still takes over the background (70% on the navy layouts, 42% on the others).

## When a picture is missing

An export never shows an empty white box and never invents a picture or a fact. With no website picture, a browser, laptop or phone mock-up shows a brand page: the brand colours, the contact's real business name and quiet placeholder bars. A before-and-after or case-study card with neither picture becomes a bold headline with a big play button; with one picture that picture fills the frame under its own BEFORE or AFTER label. A QR card with no QR code becomes a video card with different wording (it never says "scan"). With no photo the social-profile circle is a solid brand disc with the contact's real initials; the testimonial drops its empty frame; audit markers and the magnifier only appear on a real page. The designer's template previews still draw labelled stand-ins ("Add a website picture", "Add a QR code") so you can see where pictures go; those are never exported. `templates30.mjs` has a no-pictures sheet and fails if any export carries a big empty white frame.

Removing a person's background ("Remove background" and "Cut out a person") is free and runs on the device with the MediaPipe model served from this site. `cutout.mjs` logs every request the page makes while cutting out, including same-origin ones, and fails on any non-GET or any call to a function, API route or AI provider; the run made none. (The page itself asks for the account balance when it loads, before any cut-out, which is read-only.) The optional AI picture tools are the paid path and are labelled "paid" in the designer.

## Choosing a frame from your video

Open the **Video frames** tab and choose a video, or use the video the app already has. Everything runs in your browser: nothing is uploaded and no credits are used.

- **Find the best frames** looks at 12 to 30 moments, throws away frames that are too dark, blurry, flat or almost the same as another, and shows up to six, each with a score and the reasons in plain words. Face checks run on your device and ask before downloading the small face model once. **Cancel** stops the search at any time.
- **Use as background** or **Add as picture** takes the full-size frame at that moment. **First frame** and **Last frame** jump the slider to the two ends, or drag it to any moment.
- **The design remembers the moment.** The tab shows "This design's video frame: 0:12 of intro.mp4". The frame itself is on the design either way. If the video had a web address, **Open that video** brings it back at that moment. If you chose a file from your computer, choose the same file again and the slider returns to the saved moment; a browser cannot reopen a file by its path. Choosing a video of a different length warns you.
- Your video file is only read, never changed.

Firefox and WebKit ran the frame checks (33/33 in each); real Safari was not checked. Where a browser cannot report that a video frame is ready, the picture is drawn as soon as the browser says it has moved.

## Bulk from your own template, across a reload

A bulk batch made with "Use <template> for bulk" is now kept like a built-in one. The batch stores its own copy of the template it started with (the layout, its text fields, logo and website-picture slots, and any uploaded brand fonts), so **Resume** draws the rest of the contacts with exactly the design the finished pictures were drawn with. If the saved template was edited or deleted after the batch started, Resume says so (the batch keeps its own copy and can still be finished); a damaged stored copy shows a plain message with only **Discard**. `manifest.csv` has a `template` column (`Your template: <name>`, or the built-in layout's name). Checked in real Chromium with `tests/e2e/thumbnail-demo/bulkcustom.mjs` (edited, deleted and damaged cases) and in `bulkJobs.test.ts`. Not verified signed in.

**Size limit:** a template copy larger than the storage cap (`MAX_CUSTOM_BYTES`, 24 MiB once encoded; a 19 MiB picture inside the template is already over it) is not saved, so such a batch cannot be resumed after you leave the page. Download its results (or the zip) before leaving an oversized batch.

## Personalization Modal: the business travels with the picture

"Design a thumbnail" on a personalized image now opens the designer with the business being personalized: name, website, offer, call to action, headline, brand colours, and only that business's approved logo and product photos (`personalization/thumbnailHandoff.ts`; when a saved client is selected, only assets saved under that client are passed, never a logo the job kept from the previous client; a picture that is not a public https address is left out). Checked in real Chromium through the real `ResultView` (`personalizedimage.mjs`); the modal's generation step itself was not run.

## The customer workflow in the running app

`tests/e2e/thumbnail-demo/appworkflow.mjs` drives the routed app (`#/library`): a saved video's **Thumbnail** button, the Thumbnail Studio drawer, **Design with free templates**, contact, one of the 30 layouts, Deep website discovery with approved pictures, **Apply business branding**, an edit, a 600x338 GIF, bulk for five contacts, a reload and **Resume**, then **Use this thumbnail** (PNG) and **Done**: the picture is saved on that Library video and not on the other one. No request went to MuAPI, OpenAI, Anthropic, Replicate, fal, Stability, Beam or ElevenLabs; the only edge-function call was the thumbnail's own `save`. Stand-ins: a fake Supabase session and storage, a served test video, and the website research worker's reply. Clerk and the entitlement gate were not exercised, and nothing was run against production.

