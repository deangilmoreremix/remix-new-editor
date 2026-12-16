# Remotion feature matrix

Generated from `REMOTION_FEATURE_MATRIX.json` (validated by `validate-matrix.mjs`). Installed Remotion packages are pinned at **4.0.540** in `remix-new-editor/package.json`.

## Implemented / corrected in this change

| ID | Feature | Package / API | Status | Source | Test | Evidence | Limitations |
|---|---|---|---|---|---|---|---|
| TXT-001 | Measured text width and wrapping | @remotion/layout-utils `measureText` | **EXPORT_VERIFIED** | `textLayout.ts` | `textLayout.test.ts` | docs/remotion-upgrade/evidence/url-after-export.png; docs/remotion-upgrade/evidence/preview-vs-export-parity.txt | Export evidence is the still-frame path (captureCompositionFrame); a full MP4 was not decoded in this change. |
| TXT-002 | Fit text to width/lines/height | @remotion/layout-utils `fitText / fitTextOnNLines / fillTextBox` | **IMPLEMENTED** | `textLayout.ts` | `textLayout.test.ts` | — | The official fitText/fitTextOnNLines/fillTextBox are NOT called: layoutText reproduces their behavior on measureText so a test measurer can be injected and role limits (maxLines, maxHeight, floor) apply. Documented deviation. |
| TXT-003 | End-card fitting (name, contact, address, CTA) | @remotion/layout-utils `measureText` | **EXPORT_VERIFIED** | `endCardFit.ts` | `textLayout.test.ts` | docs/remotion-upgrade/evidence/endcard-916-before-export.png; docs/remotion-upgrade/evidence/endcard-916-after-export.png | A URL wider than the frame at the 55% floor is split by character, not abbreviated. |
| TXT-004 | Role line heights in editor boxes | remotion (n/a) `—` | **UNIT_VERIFIED** | `overlayGeometry.ts` | `overlayGeometry.test.ts` | — | — |
| TXT-005 | Horizontal alignment: left/center/right/justify/start/end | remotion (n/a) `—` | **BROWSER_VERIFIED** | `textStyle.ts` | `textStyle.test.ts` | — | Justified text uses the browser's natural wrapping (not the explicit measured rows); export of the justified variant was not decoded. |
| TXT-006 | Vertical anchor: top/middle/bottom | remotion (n/a) `—` | **BROWSER_VERIFIED** | `textLayout.ts` | `textLayout.test.ts` | — | — |
| TXT-007 | Right-to-left direction for text layers | remotion (n/a) `—` | **BROWSER_VERIFIED** | `textStyle.ts` | `textStyle.test.ts` | — | Arabic shaping and mixed-direction strings are not individually verified in an exported frame. |
| CAP-001 | Caption placement and manual offset compose | remotion (n/a) `—` | **UNIT_VERIFIED** | `CaptionsLayer.tsx` | `captionsLayer.test.tsx` | — | Not exercised in a real browser export. |
| CACHE-001 | Layout cache invalidated when fonts load (incl. Remotion word cache) | @remotion/layout-utils `measureText` | **UNIT_VERIFIED** | `textLayout.ts` | `textLayout.test.ts` | — | Performance: cold 0.52 ms/layout, cached 3.5 µs (evidence/perf.json). |

## Package audit (presence and usage in the personalization feature)

| Package | Status before / now | Matrix status |
|---|---|---|
| remotion | Partially implemented | AUDITED |
| @remotion/player | Fully implemented | AUDITED |
| @remotion/web-renderer | Fully implemented (export engine) | AUDITED |
| @remotion/layout-utils | Partially implemented (this change); fitText family not used | AUDITED |
| @remotion/fonts | Installed but unused in personalization; used by TimelineComposition (another studio) | AUDITED |
| @remotion/google-fonts | Installed but unused | AUDITED |
| @remotion/rounded-text-box | Not installed | AUDITED |
| @remotion/animation-utils | Installed but unused in personalization; used by recorder studio | AUDITED |
| @remotion/transitions | Available only in an imported template (brito-promo) | AUDITED |
| @remotion/light-leaks | Installed but unused in personalization; vendored in editor | AUDITED |
| @remotion/motion-blur | Installed but unused in personalization; used in motion-director demos | AUDITED |
| @remotion/effects | Installed but unused | AUDITED |
| @remotion/shapes | Installed but unused in personalization; used by recorder/motion-agent | AUDITED |
| @remotion/paths | Installed but unused in personalization; used by editor chart primitives | AUDITED |
| @remotion/lottie | Installed but unused in personalization; used by editor timeline | AUDITED |
| @remotion/captions | Installed but unused in personalization; used by recorder | AUDITED |
| @remotion/media | Partially implemented | AUDITED |
| @remotion/media-utils | Installed but unused in personalization; used by editor | AUDITED |
| @remotion/zod-types | Used by designs | AUDITED |
| @remotion/whisper-web | Used by template-generator modal, not personalization (own local engine) | AUDITED |
| @remotion/whisper-webgpu | Used by template-generator worker, not personalization | AUDITED |

## Not covered by this matrix

Phases 8–16 (animation library, transitions, effects, shapes/paths, Lottie, media, audio, captions beyond the placement fix, template catalog verification, batch) have **no rows** because no work was done on them in this change. They are NOT_STARTED; see `IMPLEMENTATION_TRACKER.md`.


## Phase 1 package classification (installed 4.0.540, all 20 packages match their pins)
Generated from `audit-packages.mjs` (import counts by area, tests excluded; see `package-usage.json`). "Personalization" = the Personalization Modal code path.

| Package | Classification | Personalization files | Other areas | Note |
|---|---|---|---|---|
| remotion | Fully implemented | 254 | recorder-studio: 56, timeline-editor: 27, other-src: 6, apps: 257 | Core (Sequence, interpolate, spring, Easing, AbsoluteFill, Img) is the foundation of PersonalizationComposition. |
| @remotion/player | Fully implemented | 15 | other-src: 3, recorder-studio: 1, timeline-editor: 1, apps: 20 | Live preview Player in the modal and Step 4 editor. |
| @remotion/web-renderer | Partially implemented | 3 | other-src: 1, apps: 4 | renderMediaOnWeb, renderStillOnWeb and canRenderMediaOnWeb drive the free export; MP4 (H.264/AAC) export verified in Chromium. WebM/GIF/codec options, cancel and batch are unverified. |
| @remotion/layout-utils | Partially implemented | 1 | recorder-studio: 4, timeline-editor: 5 | measureText is used by the text engine. fitText, fitTextOnNLines and fillTextBox are not used: layoutText (preview/textLayout.ts) is an equivalent custom implementation. |
| @remotion/fonts | Implemented using an existing custom equivalent | 0 | timeline-editor: 1 | Personalization loads fonts with templates/brandFont.ts; the package is imported by one timeline-editor file only. |
| @remotion/google-fonts | Available only in another studio | 0 | recorder-studio: 3, timeline-editor: 66, apps: 2 | Used by the timeline editor, recorder, apps and one imported template; personalization uses brandFont.ts. |
| @remotion/rounded-text-box | Missing | 0 | - | Not installed. The package exists at 4.0.540 on the npm registry (verified with npm view); it was not added because no multiline rounded text background layer uses it yet. |
| @remotion/animation-utils | Available only in another studio | 0 | recorder-studio: 1 | One recorder-studio file (interpolateStyles); personalization has preview/motion.ts and keyframes.ts. |
| @remotion/transitions | Implemented using an existing custom equivalent | 0 | timeline-editor: 70, apps: 9 | Personalization has its own transition catalog; the package is used by imported upstream templates, the timeline editor and apps. |
| @remotion/light-leaks | Available only in another studio | 0 | timeline-editor: 1 | One vendored timeline-editor primitive; not reachable from the Personalization Modal. |
| @remotion/motion-blur | Partially implemented | 6 | apps: 6 | CameraMotionBlur is used in 6 personalization files. Export output of motion blur has not been verified. |
| @remotion/effects | Installed but unused | 0 | - | Zero imports anywhere; the timeline editor ships a catalog generated from the package (effectsCatalog.data.js). Not in the personalization path. |
| @remotion/shapes | Available only in another studio | 0 | recorder-studio: 1, apps: 4 | Recorder studio (1 file) and apps; personalization has no native shape layer. |
| @remotion/paths | Available only in another studio | 0 | timeline-editor: 4 | Timeline editor only (4 files). |
| @remotion/lottie | Available only in another studio | 0 | timeline-editor: 2, apps: 2 | Timeline editor and apps only; no Lottie layer in personalization. |
| @remotion/captions | Implemented using an existing custom equivalent | 0 | recorder-studio: 23, other-src: 1, timeline-editor: 14 | Recorder studio (23 files) and timeline editor (14) import it; personalization has its own caption engine (preview/captions.ts, captions/). |
| @remotion/media | Partially implemented | 2 | recorder-studio: 5, timeline-editor: 7, other-src: 5, apps: 4 | Audio and Video imported in 2 personalization files; multi-track and ducking features not verified. |
| @remotion/media-utils | Available only in another studio | 0 | recorder-studio: 1, timeline-editor: 2 | Recorder (1) and timeline editor (2) only. |
| @remotion/zod-types | Available only in an imported template | 1 | timeline-editor: 6, apps: 1 | zColor in 8 upstream template files plus 1 personalization file. |
| @remotion/whisper-web | Installed but unused | 0 | - | Zero imports; personalization transcribes locally with onnx-community whisper models through localAI/engine.ts (not this package). |
| @remotion/whisper-webgpu | Installed but unused | 0 | other-src: 1 | One import outside personalization; personalization uses localAI/engine.ts. |
| @remotion/install-whisper-cpp | Unsupported by browser rendering | 0 | - | Node-only whisper.cpp installer; not relevant to the browser app. |

**Not classified here:** the individual APIs inside each package (e.g. every `@remotion/transitions` presentation, every `@remotion/effects` effect). That per-API audit is still open, as are the feature rows for phases 3-24.
