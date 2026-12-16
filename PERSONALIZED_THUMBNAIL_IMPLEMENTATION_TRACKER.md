# Personalized thumbnail implementation tracker

Repository: `deangilmoreremix/remix-new-editor` (SmartVideo AI, `develop`). Written from the code and from real-browser runs, not from file counts. Statuses: NOT STARTED, PARTIALLY IMPLEMENTED, IMPLEMENTED, INTEGRATED, VERIFIED, BLOCKED. VERIFIED means it was used through the real interface and produced a real output.

`OpenHiggsBolt` (`main`) has its own copy of the designer from an earlier merge. Nothing in this table has been ported to it or re-verified there, so every row is **NOT VERIFIED** for that repository.

The designer lives in `src/features/personalization/components/social-publishing/thumbnail/designer`. Studios open it from the Thumbnail button (`TemplateThumbnailModal`) and the Library; `#/thumbnail-demo` is the demonstration page.

| ID | Requirement (brief section) | Status | What exists | What is missing / blocker |
|---|---|---|---|---|
| 4a | Entry point: Thumbnail button in studios | VERIFIED | Opens the modal and the designer (Chromium) | |
| 4b | Entry point: Library, existing saved results | VERIFIED | Thumbnail / Remove thumbnail on image and video cards (PR 540) | Signed-in production click-through not run |
| 4c | Entry point: Video Outreach Studio | INTEGRATED | Has its own thumbnail engine (`src/lib/outreach/thumbnail*.js`), per-prospect pictures, GIF, zip, links csv | Two engines (outreach and designer) are not merged |
| 4d | Entry points: Video Pages (Puck), Viral Studio, Video Editor, Media library, Postmill Bulk Create, Marketing Studio | NOT STARTED | Puck editor exists (`src/lib/landingPages/editor`); poster attach exists in `src/components/studio/landingPageAttach.js` | No "open the designer" control from these places |
| 5a | 30 templates, editable layers, previews drawn from the template | VERIFIED | `personalized/templates.ts`, `compile.ts` | Whether the designs look professional is a judgement for the owner |
| 5b | Template favorites, recents, save as custom template | PARTIALLY IMPLEMENTED | Star on every template card, Your favorites and Recently used lists, kept in this browser (`personalized/shortlist.ts`); verified in Chromium including after a reload. Saved designs (local + cloud) reopen as editable designs | Save as custom template is not built; favorites are per browser, not per account |
| 6a | Token registry and aliases | IMPLEMENTED | Reuses the existing resolver (`resolveToken`) | |
| 6b | Field picker so no token syntax is typed | PARTIALLY IMPLEMENTED | Bulk tab: headline and subtitle for everyone with an Insert field list built from the existing token list (`FIELD_CHOICES`); a contact missing a field falls back to the layout's own wording. Verified in Chromium: "A video for {{firstName}}" gave "A video for Priya" and a headline column won over it | Not in the single-design text editor |
| 7a | Find pictures from a website (Quick/Deep discovery, cache, provenance) | VERIFIED | Production, signed in: 58 assets for smartvid.app | |
| 7b | Asset review panel: approve, reject, assign roles, crop | PARTIALLY IMPLEMENTED | Pick a found picture and use it | No reject list, no role assignment panel |
| 8a | Brand colour and font, contrast-safe text | IMPLEMENTED | `compile.ts`, `brandFont.ts` | |
| 8b | One-click "Apply business branding", sender / prospect / co-brand modes | PARTIALLY IMPLEMENTED | `personalized/brandColor.ts`, `PersonalizePanel` | New: "Use the logo's colour" reads the brand colour from the logo in the browser. Real Chromium: a green logo on white gave exactly its green (#0a8f3c). Fails with a message for a logo from another site that blocks pixel reading. Sender-only and co-brand modes are NOT built. |
| 9a | Layer editor: move, resize, rotate, order, duplicate, delete, lock, hide, undo, redo | VERIFIED | Chromium | |
| 9b | Copy and paste, align (to canvas or to each other), spread out, flip a picture, zoom, delete several at once | VERIFIED | `designer/layerOps.ts`, `DesignerStage`, `LayerPanel`, `Inspector`, `ThumbnailDesigner` | Real Chromium: copy/paste (button and Ctrl+C/V), align, flip checked by sampling canvas pixels, zoom with drag still landing right; ticking three layers and pressing Left lined their left edges up (534,845,842 px to 534,534,534), Delete ticked removed them. Several layers are chosen by ticking boxes in the Layers list: you cannot drag-select them on the canvas, group them so they move as one, or pan. |
| 9c | Text and image controls (font, outline, shadow, spacing, fit, crop, opacity, blur, rounded, border) | IMPLEMENTED | `Inspector.tsx`, `render.ts` | Not every control in the brief was re-checked |
| 10 | Background removal and presenter overlay (local) | VERIFIED | MediaPipe cut-out, circular portrait, outline, shadow | Firefox and Safari not run |
| 11 | Website screenshot thumbnails, browser / phone mockups | PARTIALLY IMPLEMENTED | Screenshot layouts and mockups in templates | Highlighted regions and arrows are not built |
| 12 | Video frames: scrub, best frames, first and last, upload cover | VERIFIED | Chromium | Whether the chosen timestamp comes back when a project is reopened was not checked |
| 13 | GIF: duration, rate, size, loop, first frame, still fallback | VERIFIED | Production: 600x338, loops, under 2 MB | Typing, slide and scroll animations are only partly there |
| 14 | Play button designer | IMPLEMENTED | `PlayButtonPanel.tsx`, `playButton.ts` | |
| 15 | Motion graphics (animated designs, headlines) and compatibility registry | NOT STARTED | | |
| 16 | Automatic generation: business + contact + template to editable candidates, variations | IMPLEMENTED | Suggestions and looks | No sender profile or campaign picker |
| 17 | Quality checker | VERIFIED | `quality.ts` and Checks tab | Mobile-size preview exists; automatic fixes are limited |
| 18 | Bulk: paste or upload csv / tsv, column match, duplicates, per-row edit, progress, cancel, retry, regenerate, zip, manifest | VERIFIED | New in this change: Bulk tab (`BulkPanel.tsx`, `personalized/bulk.ts`). 12 contacts made in Chromium, every file different, each with its own name, logo and colour | Not stored between page reloads; Postmill Bulk Create is not connected; zip is built in memory. Also: the "My Outreach contacts" button fills the list from contacts saved in Video Outreach (including Lead Finder results added to a campaign); verified in Chromium with 3 saved contacts, all 3 made. |
| 19 | Personalized Image to thumbnail handoff | NOT STARTED | | |
| 20 | Video Outreach: attach, copy linked html, replace | INTEGRATED | Outreach Studio | Reopen-and-persist was checked locally, not signed in |
| 21 | Video Pages with Puck: poster, bind to contact | NOT STARTED | | |
| 22 | Exports: PNG, JPEG, WebP, GIF, zip, csv manifest | VERIFIED | PNG, JPEG, WebP, GIF, bulk zip and manifest | MP4 animated preview is not built |
| 23 | Browser support | PARTIALLY IMPLEMENTED | Chromium | Firefox: download blocked in this environment. Safari: not available |
| 24 | Free mode makes no paid call | VERIFIED | Bulk and designer runs made no AI or hosted request (only fonts.googleapis.com for the page itself) | |
| 25 | Storage, history, versions, compare | PARTIALLY IMPLEMENTED | Local + cloud saved designs (each name keeps its last 10 revisions you can reopen), export history | No side-by-side compare |
| 26 | Entitlements and security | VERIFIED | Server checks on Generate (403 without the plan); picture links limited to https, data, blob | |
| 29 | Acceptance tests A to L | PARTIALLY IMPLEMENTED | A, C, F, G, H, I were run in Chromium in earlier passes (see `docs/PERSONALIZED_THUMBNAILS.md`); only F was re-run in this change | B, D, E, J, K, L are not complete |

Next in line, in order: "open the designer" from Video Pages, then the OpenHiggsBolt port.
