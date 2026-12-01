# Personalization in the Timeline Editor and the Personalize window

The Personalize window (`mount.jsx` → `PersonalizationModal.tsx`) and the Timeline Editor
(`src/components/TimelineEditorPage.jsx`) are two surfaces over one set of data and rules.
There is no separate "studio" any more: everything the window can do is reachable from the
timeline, and what is edited in one shows up in the other.

## One data model (pure modules in `src/lib/personalization/`, no DOM)
| File | Job |
| --- | --- |
| `assetUrl.js` | The one place that decides which image URL an asset uses (cutout first, durable before `blob:`). |
| `backgroundCutout.js` | Free on-device background removal for a saved image; writes the result as the same asset (id kept, cutout in `url`, old image in `originalUrl`). |
| `prepareImages.js` | Plans and runs the cutout for every contact's logo / photo / product image. |
| `batchExport.js` | Sequential, cancellable, continue-on-failure batch runner and file naming, shared by both export paths. |
| `layerOverlayBridge.js` | Converts the window's `PreviewLayer`s ⇄ timeline overlay clips (images, text, **designs**). |
| `layoutCheck.js` | Layout problems for every overlay (exact rectangles), readability from measured video frames, recommended placement. |
| `readiness.js` | The "Ready to export?" checklist, composed from the editor's existing checks. |
| `brandFromProfile.js` | A contact's brand fields as the window's composition reads them. |

Contacts and their images reach the timeline through `src/lib/editor/personalize/clientSync.js`
(studio clients → contact profiles; the studio's version of an asset wins per id).

## How a design gets from the window onto the timeline
1. The timeline opens the window with `initialLayers` (its tagged overlays) and `onLayersChange`
   (`openPersonalizeWindow` in `TimelineEditorPage.jsx`).
2. On close, edited layers come back; `applyPersonalizeLayers` replaces the tagged clips
   (`clip.bridge = { source: 'personalize-modal', layerId }`) as one undo step.
3. A `design` layer becomes an `overlay-design` clip. `preview/DesignOverlay.tsx` draws the registered
   Remotion design on a transparent background in the clip's box; `remotion/designOverlays.js` loads the
   catalog lazily (preview engine and the sandboxed export runner), like effects.
4. Only the end card stays in the window.

## Where each entry point goes
- Timeline **Personalization** panel / chip / "Personalization Suite" rail item / `VideoPersonalizationHub` /
  `data-modal="personalization"` → `openPersonalization({ studioId: 'timeline' })`.
- **Browse templates** → the same window, opened on the template step (`openTo: 'templates'`).
- The timeline's **AI chat** gets the same functions through `editor.personalization()`
  (`personalizationService()` in `TimelineEditorPage.jsx`; tools in `src/lib/editor/agent/tools.js`).

## Left alone on purpose
The legacy root `components/` tree (`PersonalizeButton`, `PersonalizerActivation`, `VideoPersonalizer`,
`VideoUploader`, `PERSONALIZATION_MODAL`) is not part of the live editor; other legacy files import it, so it
was not removed. `TimelineEditorPage.jsx` is a protected file: change it only together with
`src/test/protected-upload-baseline.test.ts` (checksum and section-5 assertions).

## The new editor (CineGen, `#/timeline`)

The classic editor (`#/timeline-classic`, `TimelineEditorPage.jsx`) and the new one (`src/cinegen`) share the same core (`src/lib/personalization/*`,
`clientSync`, the contact store, `layerOverlayBridge`). The new editor adds a thin React layer:

| Piece | File |
| --- | --- |
| Contacts, "Preview as", active profile | `src/cinegen/hooks/use-personalization.ts`, `components/edit/preview-as-select.tsx` |
| Project -> shared checks adapter, background removal, Prepare all, readiness, layout check | `src/cinegen/lib/personalization/service.ts` |
| The Personalize window on the project's video, overlays shared both ways, recommended placement | `src/cinegen/lib/personalization/open-window.ts` |
| Panel (👤 in the overlay lane) | `src/cinegen/components/edit/personalization-panel.tsx` |
| Designs drawn in the preview | `src/cinegen/components/edit/design-preview-layer.tsx` (the export uses the same Remotion component) |
| One video per contact | `src/cinegen/components/export/personalized-export.tsx` (profile + file name pass through `adapters/web-api.ts`) |
| Assistant tools | `src/cinegen/vendor-mcp/personalization-tools.mjs`, `lib/mcp/personalization-handlers.ts` |

Known limits: the window's overlays are added one by one, so undo steps back one overlay at a time; the assistant adds a contact image only from a URL the user supplies.
