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
| `src/lib/freeImageEdit/lut.js`, `looks.js` | `.cube` LUT parser (1D/3D), trilinear LUT apply, 8 built-in looks generated in code |
| `src/lib/freeImageEdit/metadata.js` | EXIF reading (exifr), readable summary, Remove Metadata (canvas re-save) |
| `src/lib/freeImageEdit/importFormats.js` | PSD / TIFF / HEIC detection by magic bytes and decoding (lazy-loaded) |
| `src/components/edit/batchView.js` | Edit Studio Batch view |
| `src/lib/freeImageEdit/inpaint*.js` | Object removal (LaMa) |
| `src/lib/freeImageEdit/upscale*.js`, `removeBackground.js` | AI upscaling, background removal |
| `src/components/photo-editor/` | Layered Photo Editor (layers, masks, blend modes, brush, text, shapes, collage, per-layer effect stack, Remove Object, Upscale, Blur Background, project save, export) |
| `src/components/EditStudio.js` | "Free tools" section (tool cards + Batch card) + free Remove Object / Remove Background / Upscale / Reframe / Add Watermark |

## Dependencies and models

| Component | Version | Licence | Used for | Download |
|---|---|---|---|---|
| `onnxruntime-web` | 1.31.0-dev | MIT | Runs LaMa (WASM, 1 thread) | wasm bundled by Vite |
| `@huggingface/transformers` | 4.3.1 | Apache-2.0 | Runs Swin2SR upscaler | bundled |
| `@bg0/browser` | 0.1.1 | Apache-2.0 | Background removal runtime | bundled |
| `imagetracerjs` | 1.2.6 | Unlicense | Raster to SVG | bundled, lazy |
| `exifr` | 7.1.3 | MIT | Read EXIF/GPS/XMP/IPTC (Remove Metadata, photo info panel) | already a dependency; lazy |
| `ag-psd` | 34.2.3 | MIT (Agamnentzar) | Open PSD: flattened composite + layer list. Pulls in `base64-js` (MIT) and `pako` 2.1.0 (MIT AND Zlib) | lazy chunk, 371 kB minified (separate file, loaded only when a PSD is opened) |
| `utif` | 3.1.0 | MIT (Photopea, UTIF.js) | Open TIFF (LZW, PackBits, JPEG, Deflate, uncompressed, palette). Pulls in `pako` 1.0.11 (MIT AND Zlib) | lazy chunk, 85 kB minified incl. pako (loaded only when a TIFF is opened) |
| `@mediapipe/tasks-vision` | 1.2.0 | Apache-2.0 | Existing presenter segmenter (not used by the new tools) | bundled |
| LaMa inpainting model (`Carve/LaMa-ONNX`, pinned revision) | n/a | Apache-2.0 (HF card) | Remove Object | ~208 MB once, then Cache Storage |
| BiRefNet (via BG0) | n/a | MIT (HF cards for the upstream and ONNX ports) | Remove Background | ~190 MB once, then cached |
| Swin2SR lightweight x2 (`Xenova/swin2SR-lightweight-x2-64`) | n/a | Upstream `caidas/swin2SR-*` is Apache-2.0. **The Xenova port's own card states no licence.** | Upscale, "AI detail" method | ~7 MB once |

**Needs a human decision before commercial release:** the Xenova Swin2SR port's missing licence field (upstream is Apache-2.0, so it is very likely fine, but it is not stated on the port).

No GPL, AGPL or non-commercial dependency was added. `@imgly/background-removal` (AGPL) is **not** used.

**HEIC: deliberately no decoder.** `heic2any` is MIT but bundles libheif, and `heic-decode` (ISC) depends on `libheif-js`, which is **LGPL-3.0** (verified on npm). The project does not ship LGPL code, so neither was added. HEIC is detected by its `ftyp` brand and opened with the browser's own decoder when it has one (Safari: `createImageBitmap` accepts HEIC). In Chromium and Firefox the user sees: "This browser cannot open HEIC photos (only Safari can). Convert it to JPG first…".

## Inside the personalization image editor

The AI image editor in the personalization modal (`src/features/personalization/shared/personalization/image-editor/`) is unchanged except for two additive entry points, both labelled **Free Editor**: one button below the "Ask SmartVideo GO AI" card (simple mode) and one rail item under "Select / Mask Area" (advanced mode). Both open the layered Photo Editor above the modal on the current image. "Use this image" comes back as a new version recorded like a Local Edit (`operation:'local_adjustments'`, `model:'local'`), so history, compare, undo/redo and Apply behave as before and no paid call is made. Results are kept under the host's 10 MB apply limit (`freeEditorResult.ts`). While the Free Editor is open, Escape and clicks belong to it, not to the modal.

The existing AI operations are **not** rerouted to free versions. Inside the Free Editor the user can Remove Object (paint, on-device LaMa), Blur Background, Upscale (Fast or AI detail), and one-click Remove background / Enhance / Denoise / Sharpen / Colour correct, plus layers, masks, text, shapes, collage and the 13 effect tools.

## On-device AI tools added later (src/lib/freeImageEdit/ai/)

| Tool | Method | Model / licence | First-use download |
|---|---|---|---|
| Portrait Retouch (skin smoothing, blemishes, eyes, teeth, red-eye, lighting, lips/blush) | MediaPipe Face Landmarker for the face regions; the retouching itself is our own image processing | `face_landmarker.task`, Apache-2.0 (MediaPipe model card) | ~3.8 MB |
| Cut Out Object (click to select) | MediaPipe Interactive Segmenter (Legacy class, required by this model) | `magic_touch.tflite`, Apache-2.0 (MediaPipe model card; no LICENSE file was fetched) | ~6.2 MB |
| Background Studio (transparent / colour / gradient / blur / own image) | Existing BG0 cut-out + our compositing | BiRefNet (MIT), as before | as before |
| Restore Old Photo (low-light, dust/scratches, colour cast, faded contrast) | Classic algorithms, **not AI** (labelled so in the UI) | none | none |

The MediaPipe wasm is bundled from the installed package (`?url`), not from `/mediapipe/wasm` (those files differ from the installed version). Models are cached in Cache Storage (`free-image-edit-models-v1`); `storage.googleapis.com` is contacted once per browser.

Limits seen on real photos: face detection misses rotated (e.g. upside-down) faces and very small faces; skin smoothing at 100 % with texture-keep 0 looks plastic (defaults are mild); click-to-select misses thin structures and may grab nearby background, and its "remove" click is a crude colour flood fill; low-light results can stay dim and grainy at strong settings. In Edit Studio the click-to-select tool takes the click as x/y percentages; in the layered Photo Editor you click the object on the picture (tool K).

## Layered Photo Editor additions

Retouch brushes (clone stamp, healing, spot heal, dodge, burn, smudge, blur, sharpen, colour replacement, soft eraser), selections (rectangle, ellipse, lasso, polygon, magic wand with add/subtract/intersect, feather, grow, shrink, invert, selection to mask, fill, delete) and layer groups (nesting, group opacity and blend, pass-through). Selection limits effects only through "Selection to mask". Each retouch stroke stores a copy of the layer's pixels for undo, so very large photos use a lot of memory (photos over 36 MP are refused).

## Network on first use (documented, not hidden)

- `huggingface.co` and its CDN (`*.hf.co`): model weights, once per browser (cached).
- `cdn.jsdelivr.net`: ONNX/Transformers.js loaders already allowed by the existing CSP.
- Nothing else. No paid API, no inference server, no Beam Cloud.

## Free tools in Edit Studio (all verified in a browser against real photos)

Basics: Crop & Rotate, Resize, Skew & Perspective. Color: Adjust Colors, Levels/Curves/Channels, Color Grading, Replace Color, Restore & Enhance.
Looks & effects: Photo Filters, Blur & Sharpen, Creative Effects, Distort & Warp. Finishing: Frames/Corners/Shadow, Add Text.
Color also has **Apply LUT / Look** (8 built-in looks, or your own `.cube` file with a Strength mix).
Export: Compress & Convert (JPEG/PNG/WebP/AVIF where the browser can encode), Remove Metadata (clean copy without EXIF/GPS/XMP/IPTC; says what was removed), Vectorize to SVG.
Also free: Remove Background, Remove Object, Blur Background, Upscale (Fast or AI detail), Reframe, Add Watermark.

## LUTs, metadata, file formats and batch

- **Apply LUT / Look** (`apply-lut`, a pure pixel tool, so it runs in the worker): `parseCube` reads `TITLE`, `DOMAIN_MIN/MAX`, `LUT_1D_SIZE`, `LUT_3D_SIZE` (up to 129 points a side), `LUT_1D/3D_INPUT_RANGE`, comments, CRLF and a BOM. 3D LUTs are applied with trilinear interpolation, 1D with linear; alpha is kept; `Strength` mixes with the original. Refused with a clear message: `LUT_2D_SIZE`, a file with both 1D and 3D tables, wrong entry count, non-numeric lines, no size line, an inverted domain. The 8 looks (Teal & orange, Bleach bypass, Warm film, Cool matte, Faded black, High-contrast B&W, Cross-process, Sepia) are formulas sampled into 17-point 3D LUTs in `looks.js`; no third-party LUT files. Edit Studio got a new `file` control type: the chosen file is read as text and that text is the value.
- **Remove Metadata** (`remove-metadata`): decodes the picture and saves the pixels again through a canvas, which writes no EXIF/GPS/XMP/IPTC. exifr runs on the source and on the result, so the message lists only what was really found and really gone ("Removed GPS location, camera model, date"). The picture is not resized, and the browser applies the EXIF rotation to the pixels first. Edit Studio shows a "Hidden info in this photo" panel for this tool. The report only covers what exifr can read (a colour profile, for example, is dropped by the canvas but not listed).
- **PSD / TIFF / HEIC** (`importFormats.js`): `decodeAnyImage(blob)` sniffs magic bytes (`8BPS`; `II*\0` / `MM\0*`; `ftyp` + a HEIC brand), never the file name. `blobToBitmap` calls it only after `createImageBitmap` has failed, so ordinary images behave exactly as before; every tool, the Batch view and the studio therefore open PSD/TIFF. A PSD opens as its flattened composite (needs "Maximize Compatibility" in Photoshop); `readPsdLayers(blob)` lists layer names, visibility, opacity and boxes (no UI for it yet). TIFF: first real page, 8-bit RGBA via utif. BigTIFF is refused. Both libraries are `import()`ed on demand, so the main bundle does not grow. In a free tool use "Open a PSD, TIFF or HEIC file…" under the source image (the shared upload picker only takes browser-native types).
- **Batch** (Free tools section, `data-edit-batch="card"`, also `?tool=batch`): multi-file picker and drag-and-drop (images, PSD, TIFF), ONE tool from the list (every pixel tool + Compress & Convert + Remove Metadata), the same controls renderer as the studio, "Apply to all" presets (Resize to 1080 px / 50 %, Convert to WebP / JPEG), per-file status (Waiting / Working / Done / Failed with the error), progress bar, Cancel, result thumbnails, per-file download and "Download all (ZIP)" (stored ZIP from `buildZip`). Files go through `runBatch` one at a time, so a failing picture never stops the others; pixel work runs in the engine worker. Up to 100 pictures per batch.

## Honest limits

- **Remove Object** quality varies. Paint a little beyond the object's edge. First use downloads ~208 MB and one pass takes roughly 25-40 s on a laptop-class CPU.
- **AI upscale** is slow and size-capped (about 0.5 MP at 2x, 0.12 MP at 4x); the **Fast** method has no such limit.
- **Reframe** fills new space with a blurred copy, black bars or a crop. It does not invent scenery.
- Generative edits (AI Edit, Extend Image, Face Swap, Change Dress, Product Shot, ...) cannot run free in a browser and stay on the paid models.
- AVIF export needs a browser that can encode it; otherwise the result is WebP and the UI says so.
- **HEIC** opens only where the browser decodes it (Safari). No HEIC decoder is bundled because every web one is built on LGPL libheif.
- **PSD** is opened as a flat picture; layers, masks, adjustment layers and text are not kept. A PSD saved without a flattened preview cannot be opened.
- **TIFF**: first page only, 8-bit output (16-bit and float TIFFs are reduced to 8-bit), no CMYK colour management.
- **LUTs** are applied to sRGB values as they are (no colour-space conversion); video-range or log LUTs will look as they would in any plain `.cube` viewer.
- Tested in headless Chromium on Linux only. Not tested on Safari, Firefox or real phones.

## Not built yet (from the product brief)

Dedicated studios (Portrait, Product, Thumbnail, Brand, Restoration, Converter), Simple/Advanced mode switch, an AI command interface, clone/heal/dodge/burn/smudge brushes, magic-wand/lasso/polygon selections, click-to-select objects (interactive segmenter / SAM), portrait retouching (skin smoothing, eye/teeth), background replace/blur studio, a PSD layer panel, HEIC decoding on non-Safari browsers, layer groups, OpenCV.js, WebGL/WebGPU filter acceleration.


## Photo Editor: AI Studio tools, LUT file and PSD/TIFF (also reachable from the AI editor's Free Editor)

- **Portrait Retouch**, **Background Studio** (transparent, colour, gradient, blur; for your own picture put it on a layer below) and **Cut Out Object** are layer effects (Effects tab, "AI (on-device)"). They are non-destructive and keep their settings with the project. Cut Out Object keeps the photo's size (no "cropped" output).
- **Cut Out Object by click:** tool K (toolbar "Cut out object"); click the object on the selected photo layer and an effect is added at that spot.
- **Custom .cube LUT:** the Apply LUT effect now has a file picker (the file's text is stored in the effect, so it is saved with the project).
- **PSD / TIFF (and HEIC where the browser can):** accepted by every picker, drop and paste in the Photo Editor; PSD opens as its flattened composite.
- **Metadata:** exports are rebuilt from pixels, so EXIF/GPS of the original is never written. A separate Remove Metadata step is therefore unnecessary in the Photo Editor (Edit Studio keeps its report tool).
- Still not in the Photo Editor: Batch (Edit Studio only).
