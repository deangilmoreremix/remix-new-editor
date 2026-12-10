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

The same project is previewed, edited (Layers tab) and exported, so preview and export match by construction. 30 templates are data over 8 shared layouts. Each template lists its wordings from most to least personal; the first wording whose `{{tokens}}` all resolve is used, so a missing name falls back to a shorter line and **no token or placeholder can reach an export**. Stand-in boxes appear only in template previews, never in an applied design.

## Not done yet (be honest before relying on it)

- **Bulk generation UI** (contacts → batch → download/assign to landing pages): the queue logic and tests exist; it is not wired into the bulk personalization screen.
- **GIF export from the designer**: `animationFrames()` (frame 0 equals the still) and `gifPlan.ts` exist; the designer does not yet offer a GIF button. The outreach designer still makes GIFs.
- **Video frame selection with face detection**, MediaPipe segmentation, QR generation in the designer, duplicate/dark-frame rejection.
- **Video Outreach Studio, Lead Finder, Asset Finder, Brand DNA hookups**: `toThumbData(profile)` is the adapter; nothing calls it yet except an optional `personalization` prop on `ThumbnailDesigner`.
- **Email/Social handoff, hosted URLs, analytics wiring, persistence of variants.**
- **Real-browser verification** (Chrome/Firefox/Safari, mobile) was not run. Tests use jsdom and real `@napi-rs/canvas` pixels.
- Free vs hosted: rendering is free in the browser; website discovery, screenshots, storage and hosting have their own costs.
