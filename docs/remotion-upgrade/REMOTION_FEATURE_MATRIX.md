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
