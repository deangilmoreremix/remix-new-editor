# Remotion docs review (Phase 1 / Phase 19)

What the official Remotion documentation says about the pages that touch this app, checked against our code, our probes and the installed 4.0.540 package. Slice `docsapi`.

**Evidence base.** The docs site cannot be fetched by the agent tools; the coordinator downloaded the pages with curl into text files (`/home/user/remotion-docs-cache/docs_*.txt`, cited below by file name; not committed, they are third-party text). They describe Remotion **4.0.550** (the install snippets say so; every page is "Last updated Dec 15, 2026"); we run **4.0.540** and do not upgrade. Where a claim could be tested it was tested in headless Chromium 158 (Linux, software WebGL) with the harness in `docs/remotion-upgrade/harness/`; where it could not, the installed source (`node_modules/@remotion/web-renderer/dist/esm/index.mjs`, `@remotion/layout-utils/dist/esm/index.mjs`) was read. Only Chromium was available (BLOCKERS item 3); nothing here was run in Firefox or WebKit.

## 0. What changed after 4.0.540 (the only version-tagged differences found)

| Change | Source | Effect on us |
|---|---|---|
| v4.0.543: `renderMediaOnWeb({transparent:false})` (the default) now composites the final canvas against black before encoding and before `onFrame`; "a root pixel painted as rgba(0,0,255,0.5) now becomes rgb(0,0,128)". In 4.0.540 alpha is only discarded at the encoder (`alpha: transparent ? "keep" : "discard"`, index.mjs line 6678). | `docs_web-renderer_render-media-on-web.txt` | Only matters for a root pixel that is semi-transparent. Our compositions paint an opaque background; not re-verified. Re-check on upgrade. |
| v4.0.543: `renderStillOnWeb` / `renderFramesOnWeb` get `transparent` (default true); `false` = opaque final canvas, "on Linux Chromium opaque targets can preserve native LCD text rendering". | `docs_web-renderer_render-still-on-web.txt` | Could narrow the 1 to 5 px text-edge differences between preview and export; not available at 4.0.540. |
| v4.0.545: `motionBlur` prop on `<TransitionSeries.Transition>` (all built-in presentations). | `docs_motion-blur.txt` | None now (we do not use `TransitionSeries` in personalization). |
| Not version-tagged but absent from the installed 4.0.540 source (grep of `index.mjs`): `perspective` / `perspective-origin` / `transform-style: preserve-3d` handling, `mask-image` radial/conic gradients, `mask-composite`, `filter: url(#svg)` with `feColorMatrix`/`feGaussianBlur`/`feOffset`. The installed `parseMaskImage` accepts only `linear-gradient` and one raster `url()`. | `docs_client-side-rendering_limitations.txt` vs source | The docs page describes a newer renderer than ours on these; see section 2. Our measured "unsupported" results are right for 4.0.540. |

Everything else the docs tag (`renderFramesOnWeb` v4.0.540, `preferredEffectBackend` v4.0.540, `scale` in `canRenderMediaOnWeb` v4.0.530, Mediabunny `Quality` v4.0.535, `outputWritable` v4.0.508, SVG web-font embedding v4.0.525, `mix-blend-mode` "from v4.0.540") is at or below 4.0.540 and present in the installed package.

## 1. `@remotion/layout-utils`: official fit functions vs `layoutText`

### Signatures (docs_layout-utils*.txt; confirmed in the installed source, 4.0.540)

| Function | Input | Output | Algorithm (installed source) |
|---|---|---|---|
| `measureText` | `text, fontFamily, fontSize, fontWeight?, letterSpacing?, fontVariantNumeric?, textTransform?, validateFontIsLoaded?, additionalStyles?` | `{width, height}` | one hidden `inline-block` span, `white-space: pre`; cached by all inputs. We call it with `validateFontIsLoaded:false` (docs: default becomes `true` in Remotion 5.0). |
| `fitText` | `{text, withinWidth, fontFamily, fontWeight?, letterSpacing?, fontVariantNumeric?, textTransform?, validateFontIsLoaded?, additionalStyles?}` | `{fontSize}` | measure at 100 px, scale linearly: `withinWidth / width * 100`. One line, no maximum (docs example wraps it in `Math.min(80, ...)`), fractional result. |
| `fitTextOnNLines` (v4.0.313) | `{text, maxBoxWidth, maxLines, fontFamily, fontWeight?, ..., maxFontSize?}` | `{fontSize, lines[]}` | bisection from 0.1 to `maxFontSize` (default 2000) at 0.01 precision; words from `text.split(" ")`, greedy fill by `fillTextBox`; a word wider than the box counts as "exceeds". |
| `fillTextBox` (v4.0.57) | `{maxBoxWidth, maxLines}` then `.add({text, font...})` | `{exceedsBox, newLine}` | sums per-word `measureText` widths, `Math.ceil(width) <= maxBoxWidth`. |

### Measured comparison (21 strings, real Chromium 158, Inter 800/500, role letter spacing)

Harness `harness/layoutcmp.{html,tsx,mjs}`, raw data `evidence/docsapi/layout-compare.json`. For each string: `layoutText` (what the product runs) against `fitTextOnNLines` with the same box width, line limit and `maxFontSize` = requested size, then each result is re-measured in the DOM (every reported line must fit the box, line limit held) and checked against the browser's own wrapping at that size. `fitText` is shown as its capped one-line size.

| Case | box width / requested px / max lines | `layoutText` | official `fitTextOnNLines` | official `fitText` (one line) | Same? |
|---|---|---|---|---|---|
| en-short | 760 / 96 / 3 | 96px / 2L | 96px / 2L | 79.58px | differs (our balanced break `Same-day / AC repair`, theirs `Same-day AC / repair`) |
| en-headline | 760 / 96 / 3 | 85.98px / 3L | 85.98px / 3L | 31.22px | identical |
| en-long | 760 / 80 / 3 | 45.82px / 3L | 45.82px / 3L | 16.99px | identical |
| en-offer | 760 / 120 / 2 | 93.06px / 2L | 93.06px / 2L | 49.76px | identical |
| en-tagline | 520 / 44 / 2 | 44px / 2L | 44px / 2L | 26.41px | identical |
| en-cta | 600 / 56 / 1 | 44.15px / 1L | 44.15px / 1L | 44.15px | identical |
| hyphen | 760 / 96 / 2 | 60.09px / 2L | 37.64px / 1L | 37.63px | differs (ours breaks after hyphens: 60% larger) |
| url | 760 / 64 / 2 | 35.2px / 2L | 27.23px / 1L | 27.22px | differs (ours wraps at `/` and before `.com`) |
| phone | 700 / 100 / 1 | 60.7px / 1L | 60.7px / 1L | 60.7px | identical |
| de-compound | 760 / 72 / 2 | 43.06px / 2L | 43.06px / 2L | 21.89px | identical |
| zh | 760 / 72 / 3 | 72px / 3L | 28.73px / 1L | 28.72px | differs (no spaces: official cannot wrap) |
| ja | 760 / 72 / 3 | 72px / 3L | 28.73px / 1L | 28.72px | differs (same) |
| ko | 760 / 72 / 3 | 67.99px / 3L | 67.99px / 3L | 26.18px | identical |
| th | 760 / 72 / 3 | 72px / 3L | 31.04px / 1L | 31.05px | differs (same as CJK) |
| ar | 760 / 72 / 3 | 72px / 3L | 72px / 3L | 27.29px | identical |
| he | 760 / 72 / 3 | 71.75px / 3L | 71.75px / 3L | 25.55px | identical |
| mixed-rtl | 760 / 80 / 2 | 80px / 2L | 80px / 2L | 44.2px | identical |
| emoji | 760 / 96 / 3 | 78.18px / 3L | 78.18px / 3L | 27.41px | identical |
| newline | 760 / 80 / 3 | 80px / 3L | 80px / 3L (but its `lines` are wrong: `Heating &`, `Cooling\nSame-day service\nCall`, `now`) | 35.14px | differs (official ignores explicit line breaks) |
| single-long | 600 / 120 / 2 | 66px / 2L, flagged `overflow` (55% minimum, word split by grapheme) | 37.64px / 1L, fits | 37.64px | differs |
| tight-1line | 700 / 120 / 1 | 66px / 2L over the 1-line limit, flagged `overflow` | 36.24px / 1L, fits | 36.24px | differs |

Totals: identical size, line count and line text in **12 of 21**; the official result is larger in **0**; `layoutText` is larger in **7** (hyphen, url, zh, ja, th, and, only because it stops at its 55% minimum and flags `overflow`, single-long and tight-1line); in every case both results' lines fit the box width when re-measured. Timing per call was 0.7 to 55 ms for `layoutText` and 3 to 30 ms for the official function (same order; both dominated by `measureText`).

Where the official function is better: `single-long` and `tight-1line`. With a hard line limit and an unbreakable word it shrinks until the text fits (down to 36 to 38 px), where `layoutText` stops at 55% of the requested size (66 px) and reports `overflow` so the layout layer can handle it. That is a deliberate product rule (minimum readable size, then wrap or flag), not a defect.

### Decision: do NOT switch `layoutText` to the official functions

They are not a drop-in. Of the 9 strings where the results differ, the official result is worse on 6 (hyphen, url, zh, ja, th, newline), a matter of taste on 1 (en-short, balanced vs greedy break) and better at forcing a fit on 2 (single-long, tight-1line, where the product prefers a minimum readable size and an `overflow` flag):

1. **No line breaking beyond spaces** (`text.split(" ")`): CJK and Thai collapse to one line at 28 to 31 px instead of 3 lines at 72 px; hyphenated slogans and URLs shrink to a single line.
2. **No explicit line breaks, no grapheme fallback, no per-role minimum size, no height limit, no balancing, no RTL/mixed-direction rule.**
3. `fitText` only answers "one line, this width" and returns an unclamped fractional size.

Where they are equal (12 of 21 strings, all space-separated scripts and RTL) the outputs already match exactly because both sit on `measureText`. The official functions are therefore kept as a documented reference only; no code change, outputs unchanged. `@remotion/layout-utils` `measureText` remains the one shared measurer (`remotionMeasurer`). The audit rows for `fitText`, `fitTextOnNLines`, `fillTextBox` stay `custom-equivalent` with this evidence. `@remotion/rounded-text-box` (`docs_rounded-text-box.txt`: `createRoundedTextBox()`, since v4.0.360) is imported by `preview/textTypography.ts` for the multiline text background.

## 2. Web-renderer documented limitations vs our probes

Docs: `docs_client-side-rendering_limitations.txt`, `docs_client-side-rendering.txt`, `docs_web-renderer.txt`. Probes: `BROWSER_RENDERER_COMPAT.md` (slices fx, tplfix: parity = mean abs RGB difference preview vs export; 0.00 to 0.5 is noise) and the new probes of this slice (`evidence/docsapi/probes*`). "Source" = installed 4.0.540 `index.mjs`.

### 2.1 Agreements (docs and probes say the same)

| Topic | Docs | Our probe | 
|---|---|---|
| Layout via `getBoundingClientRect`, `overflow`, `object-fit`, `object-position` | supported | every design takes a real export still (1752-case audit) |
| `transform`, `transform-origin`, individual `scale`/`rotate`/`translate`, `opacity` | supported | `tf-2d` 0.01, `tf-matrix` 0.01, `tf-origin` 0.00, `tf-individual` 0.01 |
| `background-image`: linear gradient, radial gradient, one raster `url()`; `background-clip` | supported; "other background-image values not supported" | `css-radial` 0.05; `conic-gradient` (132.89) and `repeating-linear-gradient` (75.84) not drawn: consistent with the docs |
| Text: `-webkit-text-stroke`, `paint-order`, `text-shadow`, `letter-spacing`, `font-*`, `background-clip: text` | supported | `text-stroke` 0.00, `text-bgclip` 0.00, `text-shadow` 0.30 |
| `box-shadow` incl. inset/spread | supported | `box-shadow` 0.06 |
| `border-radius`, `border`, `outline` | supported | `rounded-clip` 0.04 |
| `filter` functions blur/brightness/contrast/drop-shadow/grayscale/hue-rotate/invert/opacity/saturate/sepia | supported (not in Safari/WebKit) | all measured ones 0.01 to 0.69 (`opacity()` not probed) |
| `mix-blend-mode`, all modes | supported "from v4.0.540" | `blend-*` 0.07 to 0.25 on 4.0.540 |
| `backdrop-filter` | unsupported | `backdrop-blur` 9.63: unsupported (consistent) |
| `clip-path` polygon/path/circle/ellipse/inset | supported | `clip-circle`, `clip-polygon`, `rounded-clip` 0.04 to 0.10, `clip-path: path(evenodd)` used (`ellipse()` not probed) |
| `mask-image` linear gradient, raster `url()` | supported | `mask-linear-x2` 0.01, `mask-png-url` 0.01 |
| `mask-image: url(svg)` | "SVG masks ... not supported" | renderer error "Expected a raster image" (consistent) |
| `<Video>` / `<Audio>` from `@remotion/media` | supported; `<OffthreadVideo>`, `<Html5Video>`, `<Html5Audio>` not | we use `@remotion/media`; real MP4 exports decode clean (EXPORT_VERIFICATION) |
| `<Lottie>`, `<Img>` (SVG data URIs), `<ThreeCanvas>`, `<SkiaCanvas>` | supported | Lottie exports (caveat: arbitrary third-party files unverified); canvas/WebGL probe `webgl-canvas` 0.00 |
| 2D canvas | supported (canvas is what everything is drawn to) | `grain-canvas` 0.00, `canvas-vignette` 0.00 |
| Inline SVG (path, gradients, `clipPath`, `mask`, `<text>`) | supported | `svg-inline` 0.01 |
| SVG `filter: url(#id)` with other primitives | docs: only `feColorMatrix`, `feGaussianBlur`, `feOffset` (userSpaceOnUse); "other primitives not supported" | `split-svg-filter` (uses `feBlend`) effect 4.05 vs 0.00; `feTurbulence`/`feMorphology` ink-spread 7% pixels differ: consistent, the probe filter uses an unsupported primitive |
| Fonts: `@remotion/fonts` / `@remotion/google-fonts` / CSS `@font-face` (same-origin or CORS); the browser `FontFace` API alone is NOT supported | docs | product fonts are inlined as base64 data-URI CSS `@font-face` rules (`templates/typography.ts`, `brandFont.ts`, `captions/studioFonts.ts`): the documented-supported mechanism; no `FontFace`-API-only path found in the personalization code |
| z-index / `order` | partial: direct siblings that are stacking contexts; "order your elements from back to front" | the captions layer is an absolute fill with `zIndex: 900` (`CaptionsLayer.tsx`); caption exports in slice avcap show it on top; no audit of nested `zIndex` was done |

Footnote (fonts): the docs say fonts "added only through the browser's `FontFace` API are not supported". A grep of the personalization code finds the fonts inlined as CSS `@font-face` data URIs (supported); nothing there relies on `new FontFace()` alone. The multilingual export checks (MULTILINGUAL_VERIFICATION.md, 15 scripts) pass.

### 2.2 Contradictions and gaps (flagged)

| # | Item | Docs (4.0.550) | Ours (4.0.540) | Verdict |
|---|---|---|---|---|
| C1 | CSS `perspective`, `perspective-origin`, `transform-style: preserve-3d`, `backface-visibility` | "supported" (all four) | `t3d-persp-prop` parity 8.93 and `t3d-flip-prop-155` 54.78 (unsupported); `backface-visibility` caveat (judged from the element's own transform) | **Contradiction, explained by version.** The installed source has no `perspective` property or `preserve-3d` handling; only `backface-visibility` (line 5418). Docs describe a newer renderer. Our `rotateYForWebRenderer` / per-face `perspective()` variants stay correct and will keep working. Re-probe after an upgrade; do not remove the workarounds on the strength of the docs alone. |
| C2 | `mask-image` radial / conic gradients, repeating variants, `mask-composite`, multi-layer masks | supported | `mask-radial` parity 26.85 (mask ignored); source `parseMaskImage` accepts only `linear-gradient` and `url()` | **Contradiction, explained by version.** Our "unsupported" is right for 4.0.540; the docs-supported feature would remove the iris/spotlight raster-mask workaround after an upgrade. |
| C3 | `radial-gradient` background | "supported" (no details) | centred only: `gradient-radial-2` (`at 30% 40%`) 163.41. Source regex accepts only default size/shape and `at center`/`50% 50%` | Not a contradiction, the docs are coarse. Our `offCenterRadial` workaround stays. |
| C4 | `filter: url(#svg)` | supported for a same-document filter of `feColorMatrix`, `feGaussianBlur`, `feOffset` only (Chromium) | unsupported in the source of 4.0.540 (no URL filter code); our probe also contains `feBlend` | Consistent for our probe. **Untested opportunity:** a colour-matrix + offset only filter is documented supported in the newer renderer (not in 4.0.540). |
| C5 | Safari / WebKit | Browser support Chrome 94+, Firefox 130+, Safari 26+; "Filters are not supported in Safari/WebKit"; WebKit has SVG text colour caveats | only Chromium run (BLOCKERS 3) | **Gap.** Every Look/Filter effect (grading, blur, drop-shadow, glow) would be missing in a Safari export. The export gate (`canRenderMediaOnWeb` plus the codec check) tests WebCodecs, codecs and WebGL, not filter support. Not tested here. |
| C6 | `transparent` still/media options | v4.0.543+ | not at 4.0.540 | Upgrade note, section 0. |
| C7 | Character spacing "may differ in justified Chinese and Japanese text and wrapped Korean captions" | documented limitation | CJK layouts verified for line breaks, not for justified spacing | Known documented limit; `justify` is an offered horizontal alignment, so a justified CJK headline can differ from the preview by spacing. Not measured. |
| C8 | `writing-mode` | partial (vertical captions: plain text and styled runs only) | not used by the personalization composition | No impact. |

### 2.3 Documented-supported things we treat as unsupported, or the reverse

- **Treated as unsupported but the docs list as supported (newer renderer):** 3D CSS properties (C1), radial/conic masks (C2), SVG `filter:url()` for colour matrix/blur/offset (C4). All three are version-dependent; see above.
- **Treated as supported but the docs warn about:** `filter` in Safari/WebKit (C5), justified CJK spacing (C7), `z-index` outside direct sibling stacking contexts ("positioned descendants inside wrappers ... can still paint out of order": our verified exports use the back-to-front order the docs recommend, but no design-level audit of nested `zIndex` was done; `preview/*.tsx` has 23 `zIndex` occurrences).
- **Treated as supported, docs say `<HtmlInCanvas>`-flavoured features need Chromium:** `HtmlInCanvasMotionBlur` (see section 6).
- **Not offered by the product although documented (candidates, not defects):** H.265 and AV1 video, MKV/MOV containers, audio-only containers (wav/mp3/aac/ogg/flac), transparent WebM (VP8/VP9 with `transparent:true`), `outputWritable` (stream to a file instead of holding the MP4 in memory/OPFS), `videoBitrate` presets or a Mediabunny `Quality`, `keyframeIntervalInSeconds`, `hardwareAcceleration` (the personalization export passes none of these; defaults apply: bitrate "medium", keyframes every 5 s), `metadata` (title/artist tags), `renderFramesOnWeb` (several stills with one mount; we call `renderStillOnWeb` per frame), `onFrame`.
- `canRenderMediaOnWeb` is used with `container`, `videoCodec`, `audioCodec`, `width`, `height`, `scale` (the docs ask to pass the same `scale` as the render) and `muted`: matches the docs. The `webgl-unsupported` issue ("WebGL is required for 3D CSS transforms", video only) is mapped to `unsupported-browser` in `webExportFailureReason`; matches.

## 3. Licensing

Sources: `docs_licensing.txt`, `docs_license.txt` (index only), `docs_web-renderer_render-media-on-web.txt`, `docs_web-renderer_render-still-on-web.txt`, `docs_client-side-rendering.txt`; installed source `@remotion/web-renderer/dist/esm/index.mjs` (lines 1944 to 2050, 6844 to 6905, 7143 to 7160).

**What the docs require.**
- `renderMediaOnWeb()` "always sends an event"; pass a real `licenseKey`, or `licenseKey: "free-license"` to declare eligibility for the Free License. Telemetry for web renders is always sent, even with no key (`docs_client-side-rendering.txt`).
- Company License vs Free License: if you are not eligible for the Free License you need a Company License and must keep your allowance (seat count) up to date. **The eligibility criteria themselves are not in the fetched pages** (`docs_license.txt` is only the index of License and terms); the "fewer than 3 employees" statement that used to be in a code comment could not be verified and was removed.
- Below Remotion 5.0 reporting with `licenseKey` is voluntary except for web renders; from 5.0 it is mandatory for "Remotion for Automators" (render-based licensing) and optional for "Remotion for Creators" (seat-based), which "is meant for low-volume rendering within and for your own company, not to serve (personalized) videos to your end users". This app lets end users export personalized videos in their own browser; which license class applies to that is a business decision the docs cannot settle for us (flagged, not decided).
- Stills: `licenseKey` / `isProduction` are deprecated on `renderStillOnWeb`/`renderFramesOnWeb`; "stills now don't count against your render count". (In 4.0.540 the still path still POSTs an event, lines 7143 to 7160.)
- `isProduction: false` marks development renders as non-billable (only with a license key). We do not pass it.
- What is sent: license key, host (`window.location.origin`), event type (`web-render`), success/failure, production flag, and for web renders the IP address (recorded server-side). Retained indefinitely, not shared. Docs ask apps to mention this in the privacy policy (GDPR legitimate interest). **Flag:** check that the privacy policy covers it.
- Does telemetry affect renders? "No. Telemetry never blocks or fails a render."

**How the key is read in code.** Seven export paths read one variable, the Vite variable `VITE_REMOTION_LICENSE_KEY`, and fall back to the string `'free-license'`: `personalization/shared/personalization/webExport.ts:46` (production personalization export), `personalization/apps/motion-director/webRenderer.ts:19`, `features/recorder/studio/export.tsx:8`, `lib/outreach/videoEdit.jsx:92`, `lib/recorder/composeBoth.jsx:9`, `apps/motion-agent/src/helpers/use-rendering.ts:18`, `apps/shotcraft/workbench/src/host/webExport.ts:6`; `apps/video-agent-studio/src/export/browserExport.ts:215` hard-codes `'free-license'` and cannot take a company key without a code change. `src/export-runner/main.jsx` passes the literal `'free-license'` to both calls; like `browserExport.ts` it cannot take a company key without a code change. `.env.example:197` documents `VITE_REMOTION_LICENSE_KEY`. There is **no** environment variable named `REMOTION_LICENSE_KEY` or `NEXT_PUBLIC_REMOTION_LICENSE_KEY` read anywhere (`REMOTION_LICENSE_KEY` is only the name of the module constant that holds the Vite value) (the latter was only named in a stale comment in `motion-director/webRenderer.ts`, corrected in this slice: comment only, no behaviour change). A Vite variable is embedded in the public bundle, so a company key set this way is visible to anyone who opens the site (the docs show it is an API key identifying the account; no statement on secrecy was found in the fetched pages).

**The `www.remotion.pro` calls seen in test logs.** Source: `internalRegisterUsageEvent` POSTs `https://www.remotion.pro/api/track/register-usage-point` (`event`, `apiKey` = the key or null for `free-license`, `host`, `succeeded`, `isStill`, `isProduction`, `idempotencyKey`) with a 10 s timeout. `sendUsageEvent` is called **without `await`** (fire and forget) after the file is finalized, so it cannot delay or fail the export. On a network error ("Failed to fetch", "Load failed") it retries 3 more times with 1, 2 and 4 s backoff (console line `Failed to send usage event (attempt n/4)`), then logs `Failed to send usage event` as an error and moves on. When the host is blocked (the sandbox proxy returns HTTP 403 for `www.remotion.pro`, see BLOCKERS 2 and the `[agent-proxy]` line in this slice's run) the export still completes; the cost is console noise and four background attempts (about 7 s of back-off in total, plus up to 10 s per attempt if the request hangs instead of failing). A key of `null` additionally logs a `Pass "licenseKey" to renderMediaOnWeb()` warning; the app always passes a string, so that warning is not expected. Nothing in the app depends on the response.

## 4. Transitions: presentations list vs ours

`docs_transitions.txt`, `docs_transitions_presentations.txt`, `docs_transitions_transitionseries.txt`; installed `@remotion/transitions/dist/presentations`.

The docs list 21 presentations, identical to the 21 in the installed package: `blurSlide`, `bookFlip`, `clockWipe`, `crosswarp`, `crossZoom`, `cube`, `dissolve`, `dreamyZoom`, `fade`, `filmBurn`, `flip`, `iris`, `linearBlur`, `none`, `pushCut`, `ripple`, `slide`, `swap`, `wipe`, `zoomBlur`, `zoomInOut`. 12 of them are marked "HTML-in-canvas" (`blurSlide`, `bookFlip`, `crosswarp`, `crossZoom`, `dissolve`, `dreamyZoom`, `filmBurn`, `linearBlur`, `ripple`, `swap`, `zoomBlur`, `zoomInOut`); the other 9 are plain DOM (`clockWipe`, `cube`, `fade`, `flip`, `iris`, `none`, `pushCut`, `slide`, `wipe`). The docs also list the timings `springTiming`, `linearTiming`, `useTransitionProgress()`, `makeHtmlInCanvasPresentation()`, `<TransitionSeries.Overlay>` (v4.0.415: renders on top of the cut without shortening the timeline) and the guide "Audio transitions".

**Ours** (`preview/sceneTransition.ts`): `fade`, `slide`, `wipe`, `clock-wipe`, `iris`, with `linearTiming`/`springTiming`, applied between an intro/outro scene and the footage without shortening anything. No version difference, nothing missing from the installed set. Not offered, on purpose (animation-transition-matrix.md section 5): `flip`, `cube`, `bookFlip` (3D perspective is flattened by the 4.0.540 renderer, C1); `pushCut` is plain DOM and could be offered; the 12 HTML-in-canvas ones are not offered.

**New measurement (this slice, `evidence/docsapi/probes2/hic-sheet.jpg`, `probes-metrics.json`):** the HTML-in-canvas presentations are **not** blocked in this Chromium. Mid-transition (frame 30 of a 20-frame `linearTiming`), `crossZoom()` and `blurSlide()` through `renderStillOnWeb` match the preview at parity 0.00 (effect 20.4 / 20.3 and 52.8 / 52.9 vs the same scene with `fade()`); `fade()` itself 0.72. So the docs' "HTML-in-canvas" label does not mean the web renderer cannot draw them in headless Chromium 158 (software WebGL). One frame each, one browser; a full MP4 with them was not run and their behaviour in other browsers is unknown. That is a candidate for the transitions phase, not done here.

## 5. Effects, light leaks, motion blur vs our use

**`@remotion/effects`** (`docs_effects.txt`, v4.0.464): pixel effects through an `effects={[...]}` prop on `<Solid>`, `<Video>`, `<Img>`, `<CanvasImage>`, `<AnimatedImage>`, `<Gif>`, shapes; any HTML wrapped in `<HtmlInCanvas>`. Web renderer option `preferredEffectBackend` (v4.0.540: webgpu, webgl2, 2d; default auto; "rendering fails if an effect has no supported implementation"). Ours: not used (FX-010 NOT_STARTED; the Look panel uses CSS filters, SVG/canvas grain and `@remotion/light-leaks`). **New probes** (`evidence/docsapi/probes/effects-sheet.jpg`, `probes-metrics.json`): `lightLeak({seed:3, progress:0.5})` on a `<Solid>` over the test pattern and `blur({radius:8})` on `<HtmlInCanvas>` both export with parity 0.00 against the preview (effect 92.35 / 92.35 and 5.86 / 5.86). So the effects pipeline runs in the web renderer in Chromium 158; it is not wired into the product and a full-length export with effects was not run.

**Light leaks** (`docs_light-leaks.txt`, v4.0.500): `lightLeak()` is a canvas effect from `@remotion/effects/light-leak` (WebGL2 or WebGPU) with `seed`, `hueShift`, `progress`; the reveal grows over the first half of the progress and retracts in the second. The docs' transition recipe is `<TransitionSeries.Overlay>` (the transitions page says Overlay needs `@remotion/effects` v4.0.500+). Ours: `<LightLeak seed hueShift>` from `@remotion/light-leaks` in `LookLayers.tsx` (screen blend), export parity 0.00 (slice fx). `LightLeak` is `@deprecated` in 4.0.540 in favour of `lightLeak()` (declaration file and `docs_api.txt` list both). Migration is possible (probe above) but optional; not done.

**Motion blur** (`docs_motion-blur.txt`): the recommended implementation is `<HtmlInCanvasMotionBlur width height samples shutterAngle>`; `<CameraMotionBlur>` and `<Trail>` are "not recommended anymore" (CameraMotionBlur "colors and opacity can be inaccurate"; Trail "does not blend frames"). "In client-side rendering, HTML-in-canvas must be enabled, otherwise a render fails if it includes motion blur" (`allowHtmlInCanvas`, default false, `docs_web-renderer_render-media-on-web.txt`). Ours: `CameraMotionBlur` in 6 personalization files plus our own `Trail`-style copies; export parity for `camera-motion-blur` 0.30 and `trail` 0.02 (slice fx). **New probe** `motionblur-hic` (`HtmlInCanvasMotionBlur` around a moving box, Chromium 158, option off): the export did **not** fail as the docs say; both the preview and the export drew the crisp, unblurred box (the preview's "Motion blur is not visible" indication was not visible in the screenshot). Result: no motion blur reaches the file with that component unless HTML-in-canvas is available; we cannot recommend migrating to it. The transition-level `motionBlur` prop is v4.0.545 (section 0).

## 6. Other pages read

| Page | What it says | Our use |
|---|---|---|
| `docs_shapes.txt` | `makeArrow/Callout/Circle/Ellipse/Heart/Pie/Polygon/Rect/Spark/Star/Triangle` + components | personalization uses `makeArrow/Circle/Ellipse/Polygon/Rect/Star/Triangle`; `makeCallout/Heart/Pie/Spark` are in the package but unused (audit: `missing`) |
| `docs_paths.txt` | 23 path helpers (`getLength`, `evolvePath`, `interpolatePath`, `warpPath`, ...) | `getLength`, `evolvePath`, `scalePath` used |
| `docs_lottie.txt` | supported: svg/canvas/html renderer prop, speed, reverse, remote files, metadata; unsupported: `setSubFrame()`, `setLocationHref()`, limited expression support (flicker risk) | `LottieLayer` with validation caps (400 KB, no external assets); expressions are a flicker risk the validator does not check (not audited here) |
| `docs_fonts.txt` | `@remotion/google-fonts`, `@remotion/fonts` `loadFont`, CSS import, manual `FontFace` + `delayRender`; SVG web-font embedding from v4.0.525 | see section 2.1 footnote |
| `docs_captions.txt` | `Caption` type, `parseSrt/Vtt`, `serializeSrt/Vtt`, `createTikTokStyleCaptions`; transcription via WebGPU Whisper | caption engine is custom (audit: `custom-equivalent`); `createTikTokStyleCaptions` is the official page-breaker equivalent of our cue splitting |
| `docs_whisper-web.txt` | `@remotion/whisper-web` is **deprecated**, will not be published from Remotion 5.0; migrate to `@remotion/whisper-webgpu` (WebGPU, no cross-origin isolation needed) | both packages are installed and used only by other studios (audit: `other-studio-only`); note added to each `whisper-web` export in the audit |
| `docs.txt`, `docs_api.txt` | installation and the API index | cross-checked for the audit |

## 7. What this review did and did not do

Done: the five checks requested (layout comparison, web-renderer limitations, licensing, transitions presentations, effects/light-leaks/motion blur), 21 real-Chromium text cases, 6 new probes with metrics (`evidence/docsapi/`), audit and matrix updates, one comment-only correction in `motion-director/webRenderer.ts`.

Not done: no Firefox/WebKit run; no upgrade and no re-probe at 4.0.550; no full-length MP4 with effects or HTML-in-canvas transitions; no decision on which license class applies; `layoutText` was not replaced and the official functions were not adopted behind its interface, because they are not equal-or-better (worse on 6 of 21 real strings, identical on 12).
