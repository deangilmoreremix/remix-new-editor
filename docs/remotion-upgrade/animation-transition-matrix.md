# Animation and transition matrix (Personalization Modal)

Everything below was measured in real Chromium (`/opt/pw-browsers/chromium`, Playwright) with the harness in `docs/remotion-upgrade/harness/` (`motion.mjs`, `transition.mjs`, `flipcheck.mjs`, `keyframes.mjs`, `designs.mjs`, `audio.mjs`). Raw numbers: `docs/remotion-upgrade/evidence/motion/*.json`. Composition 1920x1080, 30 fps.

How a cell was measured:

- **Preview** = the production `PersonalizationComposition` in the production Remotion `Player`, screenshot at native size.
- **Export** = `captureCompositionFrame` (the production still path, `@remotion/web-renderer`). Real MP4 export (`exportPersonalizedVideo`) was run for the audio / transition check only.
- **Text box position** = bounding box of the pixels that differ between "headline shown" and "headline hidden" at the same frame, taken separately from the preview screenshot and the export PNG. "P/E" below is the largest difference of any box edge between preview and export over 5 frames (first frame, frame 6, frame 14, settled frame 100, exit frame 145). "Settled vs none" is the largest edge difference between the settled box of that animation and the settled box of animation `none`.
- **Deterministic** = built only from Remotion `spring` / `interpolate` / `Easing` and a seeded integer hash of (layer id, frame); no CSS animation or transition, no wall-clock, no `Math.random`. For the code in `preview/motion.ts` and `preview/motionFx.ts` this is asserted by a unit test that scans the source (`motionFx.test.ts`) and by the same-frame-same-output test over every id.

## 1. Layer animations (`layer.animation`)

Old ids keep their exact behaviour when the layer has no `motion` (unit tested). New ids are marked **new**.

| id | deterministic | works in preview | works in export (web-renderer) | P/E (px) | settled vs `none` (px) | notes |
|---|---|---|---|---|---|---|
| none | yes | yes | yes | 0 | 0 | |
| fade | yes | yes | yes | 0 | 0 | |
| slide-up | yes | yes | yes | 0 | 0 | |
| slide-down | yes | yes | yes | 0 | 0 | |
| slide-left | yes | yes | yes | 1 | 0 | travels 13 px past the resting box while entering (by design) |
| pop | yes | yes | yes | 0 | 0 | |
| logo-reveal | yes | yes | yes | 0 | 0 | |
| lower-third | yes | yes | yes | 0 | 22 | the 22 px is the accent bar this animation draws (existing behaviour), not a text shift |
| cta-pulse | yes | yes | yes | 0 | 8 | loops forever, so it never "settles" to the `none` box (scales 0.97..1.03) |
| typewriter **new** | yes | yes | yes | 1 | 2 | units revealed one by one (characters, words for Arabic); the box is laid out in full from frame 0, so it never grows. 2 px wider than `none` for Latin/emoji because characters are separate boxes (no kerning between them) |
| blur-in **new** | yes | yes | yes, approximate | 4 | 0 | the blur radius rasterises 2-4 px differently in the export |
| mask-reveal **new** | yes | yes | yes | 0 | 0 | opens from the middle (`inset` clip on the text block) |
| wipe **new** | yes | yes | yes | 0 | 0 | hard edge, direction selectable |
| flip **new** | yes | yes | yes, approximate | 0 | 0 | perspective rotateX; export drew the same squash as the preview in the checked frames (`flipcheck.mjs`, up to 0.4 % of pixels differ). Treat the 3D look as approximate in the export |
| glitch **new** | yes (seeded noise) | yes | yes | 0 | 0 | jitter/skew/flicker bursts, no RGB split |
| pulse **new** | yes | yes | yes | 1 | 14 | loops (scale 1 +/- 5 % x intensity), so it never settles to the `none` box |
| shake **new** | yes | yes | yes | 1 | 0 | decaying burst, repeats every period unless "Play once" |
| float **new** | yes | yes | yes | 1 | 7 | loops (vertical drift), never settles |

Alignment while animating (text box position stays aligned): at every measured frame the box stays inside the horizontal extent of the `none` box, apart from small excursions: slide-left 13 px, lower-third 22 px (its accent bar), pulse 18 px, cta-pulse 9 px, shake 6 px, typewriter / blur-in / glitch / float 2 px, flip 1 px. Preview and export agree to 0-1 px (blur-in 4 px) at every measured frame of every id.

Image layers (`logo`, `productImage`, `serviceImage`) take the transform-only new ids (flip, glitch, pulse, shake, float); `typewriter`, `blur-in`, `mask-reveal`, `wipe` are text-only and are hidden from the animation list for image layers (use the existing image reveal for those). The image-layer path was not re-rendered in Chromium here.

## 2. Motion controls (`layer.motion`, all optional)

| control | wired UI -> saved -> composition -> preview -> export | verified |
|---|---|---|
| spring stiffness / damping / mass | yes | unit test (stiffer settles sooner); `spring-soft` case in Chromium, P/E 0 |
| easing (linear, ease-in/out/in-out, overshoot, bounce, elastic) + duration | yes | unit test (value at duration); `easing-bounce` Chromium case, P/E 0 |
| delay | existing field (`animationDelay`, "Animation starts after") | unit test; `delay-30` Chromium case, P/E 0 |
| direction (up/down/left/right) and distance (px) | yes | unit test; `dir-left`, `wipe-left` Chromium cases, P/E 0 |
| intensity | yes | unit test (distance x2) |
| stagger by character / word / line | yes | Chromium: 4 scripts x 3 modes (below) |
| loop / play once / repeat length | yes | unit test (replays exactly every N frames) |

Stagger, measured settled box vs the un-staggered box (px, largest edge difference) and preview vs export (px, largest edge difference over 5 frames):

| text | by line | by word | by character | typewriter |
|---|---|---|---|---|
| Latin | 0 / 0 | 0 / 1 | 2 / 1 | 2 / 1 |
| Emoji (ZWJ family, skin tone, flag) | 0 / 1 | 0 / 1 | 2 / 0 | 2 / 0 |
| Arabic (with marks) | 0 / 1 | 0 / 1 | 0 / 1 (falls back to words, see below) | 0 / 1 |
| CJK | 0 / 1 | 0 / 1 | 0 / 1 | 0 / 1 |

Grapheme handling (`preview/textUnits.ts`, tested with emoji, Arabic, CJK, Hangul, Thai, combining marks): characters are `Intl.Segmenter` grapheme clusters, so emoji sequences, skin tones, flags, combining marks and Hangul blocks never split (a code-point fallback exists for engines without `Intl.Segmenter`). Words use word segmentation, so Chinese/Japanese split into words and punctuation stays on its word. Cursive scripts (Arabic, Syriac, N'Ko, Mongolian) cannot be drawn letter by letter without breaking the joins, so "by character" on them animates by word. A composition test in the real Player confirms the drawn units for the emoji and Arabic headlines.

Known limit: by-character on Latin text is up to 2 px wider (0.3 %) than the same text un-staggered, because each character is its own box and kerning between boxes is lost.

## 3. Keyframes (existing, `preview/keyframes.ts`)

Wrapper outside the layer's own animation, rotation stays on the inner text element, so transforms compose in separate nested containers (see section 6).

| id | deterministic | preview | export | notes |
|---|---|---|---|---|
| easings: ease-in-out, linear, ease-in, ease-out, hold | yes (pure) | yes | yes | |
| preset zoom-in | yes | yes | yes | preview box == export box at frames 0, 45, 90 |
| preset drift | yes | yes | yes | same |
| preset float | yes | yes | yes | same |
| preset fade-in-out | yes | yes | yes | same (hidden at 0 and 90) |
| preset wobble | yes | yes | yes | same |

## 4. Scene transitions (new: `settings.sceneTransition`)

Built on `@remotion/transitions` presentations and timings (`linearTiming`, `springTiming`). The scene is held over the video for N frames while the presentation reveals the video: length, audio and all overlay frame numbers are unchanged. No transition set = the hard cut every saved project already has. Opening scene is drawn before the video in the DOM and closing scene after it, so the entering side is always on top.

Measured at the middle of the transition (24 frames, linear) and at neutral frames, preview vs export still (1920x1080 = 2,073,600 px):

| id | offered in UI | deterministic | preview | export | mean abs diff preview vs export (0-255) | verdict |
|---|---|---|---|---|---|---|
| fade (linear) | yes | yes | yes | yes | 5.1 (spring timing 2.0) | works; export blends slightly differently |
| slide | yes | yes | yes | yes | 0.07 | works |
| wipe | yes | yes | yes | yes | 0.15 | works |
| clock-wipe | yes | yes | yes | yes | 0.05 | works |
| iris | yes | yes | yes | yes | 0.12 | works |
| flip | **no** | yes | yes (3D) | **no: 3D perspective is flattened** (801,967 of 2,073,600 px differ at 4 frames in) | n/a | not offered: export does not match the preview |
| cube, book-flip and other 3D presentations | no | | | same limitation expected, not tested | | not offered |

At neutral frames (before the transition starts and after it ends) the result equals the hard cut pixel for pixel for fade, wipe, clock-wipe and iris; for slide it differs in about 0.3 % of pixels (5,530 to 6,282 px, text anti-aliasing under a zero translate). Both opening and closing transitions were measured. Spring timing was measured for fade only.

### Audio across scene transitions

A transition path with audio exists (video with its own sound between an opening and a closing scene). Real MP4 exports of the same project with a hard cut, a 24-frame fade and a 24-frame spring iris, a steady 440 Hz tone as the video's sound: the three soundtracks are bit-identical (max sample difference 0.0), RMS stays 0.1243 to 0.1256 through the whole transition window, same duration (12.011 s). Unit tests also assert the project length and the video gain at every frame do not depend on the transition. Evidence: `evidence/motion/audio-continuity.txt`. Not tested: separate music tracks across a transition (they are not touched by this change; their gain is a function of the video clock only).

## 5. "Transition"-category designs (existing registry, not changed)

The 20 registered designs of category `transition` were drawn as an opening scene at their middle frame, preview vs export (contact sheet: `evidence/motion/designs-transition-contact-sheet.png`, numbers in `designs-transition-report.json`). This is a spot check of one frame, not the full Phase 16 template verification. "Deterministic": a static scan of every design source (305 files) found no `Math.random` / `Date.now` / timers; the only CSS transitions are `opacity 0.02s` in `neon-sign` and `opacity 0.2s` in `rve-pixel-transition`, on elements that never change opacity (inert). Those `_upstream` files are frozen and were not edited.

| id | preview | export vs preview at the middle frame |
|---|---|---|
| pixel-mosaic-transition | yes | same layout; 238k px differ (not investigated further) |
| card-flip-transition | yes (3D) | **mismatch**: export is flat (3D flattened) |
| transition-circle-wipe | **blank at this frame** | **mismatch**: export draws the full frame; needs investigation, not fixed here |
| ink-spread-transition | yes | matches (146k px differ, text anti-aliasing) |
| flip-page-transition | yes (3D) | **mismatch**: export is flat |
| slide-wipe | yes | matches (3.6k px) |
| whip-pan | yes | identical |
| camera-shake | yes | close (57k px) |
| rve-blinds-transition | yes | matches (147k px, band edges) |
| rve-clock-wipe | yes | matches (1.3k px) |
| rve-cross-dissolve | yes | close (22k px) |
| rve-fade-through-black | dark at this frame | identical |
| rve-film-burn | yes (blurred glow) | **mismatch**: export has no glow/blend |
| rve-iris-transition | faint circle | near identical (the faint circle is missing in the export) |
| rve-letterbox-reveal | yes | matches |
| rve-morph-transition | dark at this frame | identical |
| rve-pixel-transition | dark at this frame | identical |
| rve-push-transition | nearly dark | identical |
| rve-zoom-through | dark at this frame | identical |
| rve-card-flip | **blank** | **mismatch**: export shows the mirrored back face |

"Dark at this frame" means the design is between its visible phases at the middle frame; other frames were not sampled, so these 6 are NOT proven to export correctly. The 5 marked mismatch are existing issues of those designs (3D transforms and blend filters are not supported by the web renderer, or a first-frame problem for `transition-circle-wipe`); fixing them is out of scope of this slice and is reported, not hidden.

### 5a. Update (slice tplfix): the five mismatches were reproduced, root-caused and fixed

Measured in real Chromium, preview (Remotion Player screenshot at native size) vs export (`captureCompositionFrame`), 16:9, 8 frames per design, share of pixels that differ by more than a small tolerance (`harness/tplfix-compare.mjs`; reports and image pairs in `evidence/tplfix/`):

| id | Root cause (reproduced by a probe, see `BROWSER_RENDERER_COMPAT.md`) | Max pixel difference before | After |
|---|---|---|---|
| card-flip-transition | CSS `perspective` property and `preserve-3d` are ignored; a 3D face is not drawn at all once it is past the horizon of the frame | 97.7% | 0.34 to 0.43% (anti-aliasing) on most frames; frames 49 to 52 (near edge-on) 4 to 10%. Slice designs2 (48-strip approximation of the projection, `approximate: true`): every third frame 0 to 0.68% (frames 49 to 52 were 6.95 / 9.53 / 8.39 / 3.67, now 0.93 / 0.85 / 0.70 / 0.46 in the n=8-frame check) |
| flip-page-transition | same, plus the page turn crosses the horizon from frame 58 | 27% | 0.19 to 0.4%; frames 58 to 72 (near edge-on) 5 to 14%. Slice designs2 (strips): every third frame 0 to 0.49% (frames 58 to 72: 0.11 to 0.71% in the earlier check) |
| rve-card-flip | same; the mirrored back face showed because `backface-visibility` is judged from the element's own transform only | 99.99% | 0.27 to 0.44%; frame 28 11.9%. Slice designs2 (strips): every third frame 0 to 0.40% |
| rve-film-burn | off-centre `radial-gradient(... at X% Y%)` paints nothing in the web renderer | 92% | 0.30 to 0.35% |
| transition-circle-wipe | `mask-image: radial-gradient` is ignored (the export drew the full frame) | 100% | 0 to 0.11% |

How: export-only structures in `templates/designs/webExportCompat/` (`CardFlipTransitionExport`, `FlipPageTransitionExport`, `RveCardFlipExport`, `FilmBurnExport`, a clip-path hole for the circle wipe) selected by `useWebExportCompat()`, which is true only inside the web renderer. The preview markup, the animation timing, the colours and the ids are untouched. Residual: a face that is nearly edge-on cannot be drawn by the renderer at the design's perspective; the export variant weakens the perspective on those frames (visually a slightly wider sliver), so those few frames still differ by the percentages above. That is a renderer limit, recorded as export-limited for those frames only.

## 6. Transform composition audit

Layers are drawn as nested containers, each owning one transform, so no one overwrites another:

1. keyframes wrapper (`AbsoluteFill`, translate/scale/rotate about the layer centre) outermost;
2. layer wrapper: effect transform (flip/glitch/pulse/shake/float) then entrance translate/scale (animations), exit lift; for images also the user rotation after them in the same string;
3. text element: its own placement (`translateX(-50%)` for centred single-line text) and the user rotation, which new animations never touch (blur/clip/opacity are written to separate properties, not `transform`);
4. per-unit spans (stagger/typewriter): their own translate and opacity.

No place where an animation transform replaced a base positioning transform was found in `preview/`; the one `translateX(-50%)` in the text path lives on the innermost text element and the new code never writes `transform` there. Verified by a rotated + flip case in Chromium (`rotated-fx`: settled box identical to the rotated `none` box, P/E 1 px). The image `wipe`/`diagonal` reveal intentionally replaces the layer entrance (documented in code) and keeps the rotation. `_upstream` design components use `translate(-50%, -50%)` together with their own animation transforms inside one string; those are third-party frozen files and were not audited one by one.

## 7. Not covered

- Library animations (HyperFrames / Remotion items / motion graphics, `libraryAnimations.ts`): preview runs in a sandboxed iframe, the export composites them with the timeline engine. Not audited per id and not re-rendered here; no claim made.
- Caption animations (highlight, karaoke, pop, bounce, scale, glow, box): not part of this slice's measurement.
- The three timing curves of `springTiming` other than damping 200 were not compared in Chromium.
