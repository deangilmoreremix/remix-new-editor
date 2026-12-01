# Free image editing engine: what exists, what it depends on

Everything below runs **in the user's browser**. No image is uploaded, no API key is needed, no credits are spent.
Last verified against the code in this repository; items marked **not built** are not implemented.

## Where it lives

| Path | What |
|---|---|
| `src/lib/freeImageEdit/pixels.js` | Pure pixel engine: tone/colour adjustments, looks, blurs, sharpen, effects, distortions (no DOM; runs in a Worker or Node) |
| `src/lib/freeImageEdit/transforms.js` | Crop, resize, rotate, straighten, flip, skew, perspective/keystone, rounded corners, borders, drop shadow |
| `src/lib/freeImageEdit/tools.js` | Registry of every tool: name, help text, controls, how it runs (Edit Studio and the Photo Editor both read it) |
| `src/lib/freeImageEdit/index.js` | `runFreeEdit(slug, …)` dispatcher; runs pixel tools in `engine.worker.js` |
| `src/lib/freeImageEdit/exportImage.js`, `batch.js` | Format conversion, compress to a quality or KB target, SVG vectorizing, batch run + ZIP writer |
| `src/lib/freeImageEdit/inpaint*.js` | Object removal (LaMa) |
| `src/lib/freeImageEdit/upscale*.js`, `removeBackground.js` | AI upscaling, background removal |
| `src/components/photo-editor/` | Layered Photo Editor (layers, masks, blend modes, brush, text, shapes, collage, per-layer effect stack, Remove Object, Upscale, Blur Background, project save, export) |
| `src/components/EditStudio.js` | "Free tools" section + free Remove Object / Remove Background / Upscale / Reframe / Add Watermark |

## Dependencies and models

| Component | Version | Licence | Used for | Download |
|---|---|---|---|---|
| `onnxruntime-web` | 1.31.0-dev | MIT | Runs LaMa (WASM, 1 thread) | wasm bundled by Vite |
| `@huggingface/transformers` | 4.3.1 | Apache-2.0 | Runs Swin2SR upscaler | bundled |
| `@bg0/browser` | 0.1.1 | Apache-2.0 | Background removal runtime | bundled |
| `imagetracerjs` | 1.2.6 | Unlicense | Raster to SVG | bundled, lazy |
| `@mediapipe/tasks-vision` | 1.2.0 | Apache-2.0 | Existing presenter segmenter (not used by the new tools) | bundled |
| LaMa inpainting model (`Carve/LaMa-ONNX`, pinned revision) | n/a | Apache-2.0 (HF card) | Remove Object | ~208 MB once, then Cache Storage |
| BiRefNet (via BG0) | n/a | MIT (HF cards for the upstream and ONNX ports) | Remove Background | ~190 MB once, then cached |
| Swin2SR lightweight x2 (`Xenova/swin2SR-lightweight-x2-64`) | n/a | Upstream `caidas/swin2SR-*` is Apache-2.0. **The Xenova port's own card states no licence.** | Upscale, "AI detail" method | ~7 MB once |

**Needs a human decision before commercial release:** the Xenova Swin2SR port's missing licence field (upstream is Apache-2.0, so it is very likely fine, but it is not stated on the port).

No GPL, AGPL or non-commercial dependency was added. `@imgly/background-removal` (AGPL) is **not** used.

## Inside the personalization image editor

The AI image editor in the personalization modal (`src/features/personalization/shared/personalization/image-editor/`) is unchanged except for two additive entry points, both labelled **Free Editor**: one button below the "Ask SmartVideo GO AI" card (simple mode) and one rail item under "Select / Mask Area" (advanced mode). Both open the layered Photo Editor above the modal on the current image. "Use this image" comes back as a new version recorded like a Local Edit (`operation:'local_adjustments'`, `model:'local'`), so history, compare, undo/redo and Apply behave as before and no paid call is made. Results are kept under the host's 10 MB apply limit (`freeEditorResult.ts`). While the Free Editor is open, Escape and clicks belong to it, not to the modal.

The existing AI operations are **not** rerouted to free versions. Inside the Free Editor the user can Remove Object (paint, on-device LaMa), Blur Background, Upscale (Fast or AI detail), and one-click Remove background / Enhance / Denoise / Sharpen / Colour correct, plus layers, masks, text, shapes, collage and the 13 effect tools.

## Network on first use (documented, not hidden)

- `huggingface.co` and its CDN (`*.hf.co`): model weights, once per browser (cached).
- `cdn.jsdelivr.net`: ONNX/Transformers.js loaders already allowed by the existing CSP.
- Nothing else. No paid API, no inference server, no Beam Cloud.

## Free tools in Edit Studio (all verified in a browser against real photos)

Basics: Crop & Rotate, Resize, Skew & Perspective. Color: Adjust Colors, Levels/Curves/Channels, Color Grading, Replace Color, Restore & Enhance.
Looks & effects: Photo Filters, Blur & Sharpen, Creative Effects, Distort & Warp. Finishing: Frames/Corners/Shadow, Add Text.
Export: Compress & Convert (JPEG/PNG/WebP/AVIF where the browser can encode), Vectorize to SVG.
Also free: Remove Background, Remove Object, Blur Background, Upscale (Fast or AI detail), Reframe, Add Watermark.

## Honest limits

- **Remove Object** quality varies. Paint a little beyond the object's edge. First use downloads ~208 MB and one pass takes roughly 25-40 s on a laptop-class CPU.
- **AI upscale** is slow and size-capped (about 0.5 MP at 2x, 0.12 MP at 4x); the **Fast** method has no such limit.
- **Reframe** fills new space with a blurred copy, black bars or a crop. It does not invent scenery.
- Generative edits (AI Edit, Extend Image, Face Swap, Change Dress, Product Shot, ...) cannot run free in a browser and stay on the paid models.
- AVIF export needs a browser that can encode it; otherwise the result is WebP and the UI says so.
- Tested in headless Chromium on Linux only. Not tested on Safari, Firefox or real phones.

## Not built yet (from the product brief)

Dedicated studios (Portrait, Product, Thumbnail, Brand, Restoration, Batch UI, Converter), Simple/Advanced mode switch, an AI command interface, clone/heal/dodge/burn/smudge brushes, magic-wand/lasso/polygon selections, click-to-select objects (interactive segmenter / SAM), portrait retouching (skin smoothing, eye/teeth), background replace/blur studio, LUT import, PSD/TIFF/HEIC import, EXIF reading/removal, layer groups, OpenCV.js, WebGL/WebGPU filter acceleration.
`runBatch` + a ZIP writer exist in `batch.js` (tested), but there is no batch screen yet.
