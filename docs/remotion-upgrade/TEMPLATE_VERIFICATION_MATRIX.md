# Template verification matrix (Phase 16)

Generated 2026-12-16 from a real Chromium run (`harness/audit-templates.mjs`, raw data `evidence/template-audit/template-audit-raw.json.gz`).

## Actual registry counts (computed from the code, not the historical brief numbers)

| Item | Count | How counted |
|---|---|---|
| Registered designs | **146** | `listRemotionDesignTemplates()` (134 overlays + 12 opening/closing scenes) |
| Scenes (`role: 'scene'`) | **12** | designs with `role === 'scene'` |
| Animated headlines | **27** | category `animated-headline` (21 overlays + 6 scenes) |
| Transitions | **20** | category `transition` (all overlays) |
| Caption looks | **32** | `ALL_CAPTION_PRESETS` (5 built-in + 27 Capite styles) |
| Layouts | **5** | `PREVIEW_LAYOUTS` |
| Aspect ratios supported | **4** (16:9, 9:16, 1:1, 4:5) | `PREVIEW_ASPECT_RATIOS` (the 1752-case audit covers these four). 4:3 and 21:9 are also supported (`ALL_PREVIEW_ASPECT_RATIOS`, journey slice) and were audited separately in an earlier slice: 847 pass / 20 fail / 9 blocked (before slice designs4); after slice designs4 the nine formerly blocked designs also pass at 4:3 and 21:9 (54 cases, 0 fail); the full 4:3/21:9 audit was not re-run |

By category: animated-headline/overlay 21, logo-reveal/overlay 11, lower-third/overlay 13, promo-cta/overlay 5, visual-effect/overlay 14, other/overlay 6, full-scene/overlay 29, transition/overlay 20, data-visualization/overlay 15, logo-reveal/scene 4, animated-headline/scene 6, promo-cta/scene 2.

The historical figures in the brief (689 / 159 / 32 / 64 / 131) do not match the code: 146 designs (12 of them scenes), 27 animated headlines, 20 transitions, 32 caption looks. The counts above are the only ones this report stands behind.

## Before / after (slice tplfix)

| Cases of 1752 | Before | After |
|---|---|---|
| pass | 1652 | **1752** (slice designs4) |
| fail | 37 | **0** |
| blocked (design declares the aspect unsupported, not rendered) | 63 | **0** (slice designs4) |
| design x aspect pass / fail / blocked | 546 / 17 / 21 | 584 / 0 / 0 (slice designs4) |

Before = the first run of this document (6 assertions). After = this run with the same assertions plus token substitution, and with the audit corrections listed under "How the 37 failures were resolved". The "after" run therefore checks MORE than the "before" run; the pass count is not a like-for-like comparison of the same assertions on the same samples.

Before failures by design: `rve-popping-text` 3, `shatter-reveal` 12, `community-chat` 4, `rve-blinds-transition` 6, `scene-shatter-reveal` 12. After failures by design: none.

### How the 37 failures were resolved

- `rve-popping-text` (3 cases, 9:16 / 1:1 / 4:5 were real defects): the template capped the headline by `rveMaxChars`, which assumes 0.62 em per letter, but each letter really takes 0.93 em (glyph 0.68 + 2 x 0.05 margin + 0.2 letter spacing). The single-line row was up to 40% wider than the frame and the first/last letters were cut off. Fixed in code: the headline is capped at 12 letters and the font size is shrunk so the row fits 90% of the width (`poppingFontSizePx`). The artistic design is unchanged (same pop animation, same colours; only the size on narrow frames).
- `shatter-reveal`, `scene-shatter-reveal`, `rve-blinds-transition` (30 cases): not a layout defect. The same line is drawn once per fragment / slat, each through its own clipping window; the old audit judged every copy alone. The audit now treats copies of one line drawn through two or more windows as ONE line (visible area = the sum of what the windows show) and counts it once for the business-name rule, and it samples shatter after the fragments settled (frame 60) and blinds before the slats rotate (frame 8). The line is then fully visible (checked in the export stills). This is an audit correction, stated as such; no design code changed.
- `community-chat` (4 cases): a chat room; the business name is the room title and the author of the messages. Kept as a DECLARED exception (rule `duplicate-business-name`, reported pass with the reason, listed under "Declared exceptions"), not silently ignored.

## What was run

- **146 of 146 designs (all of them), x 4 aspects x 3 data sizes (short / medium / very long business data) = 1752 cases**, 669 s wall time (re-run of slice designs4; earlier runs 372 s, 427 s and 348 s) (3 parallel pages).
- Each case mounts the design in the production `PersonalizationComposition` inside the production Remotion `Player` (preview), measures every visible text node with DOM Range rects, then takes the production export still (`captureCompositionFrame`, `@remotion/web-renderer`) and decodes it. A design is sampled at its rest frame (poster frame, else 70% of its animation; transitions at 30% while the cover is drawn; scenes at 60% of their window).
- Assertions: (1) renders non-empty (real export still differs from the empty frame); (2) tokens resolved (no {{ }} / undefined / null / NaN text); (3) no visible text line outside the frame (DOM Range rects, clipped by overflow ancestors, persistent over frame +-10); (4) no text cut off by its own container for >=35% of the line (persistent); (5) business name not drawn twice as a whole word (glow stacks at one rectangle, handles and domains excluded); (6) export still has the composition size; (7) token substitution: a supplied value reaches the drawn text (designs with textSlots: [] exempt); (8) gallery (per slot overlay / intro / outro, real DesignGallery): the design is listed in the correct selector group (overlay never lists scenes; intro/outro list scenes under Full-screen scenes and the rest under On your brand color); (9) gallery: the design thumbnail mounts with content, no unresolved token, non-zero size.
- Case results (slice designs4 re-run, current): **1752 pass, 0 fail, 0 blocked**; per design x aspect 584 pass, 0 fail, 0 blocked. (Earlier runs, kept in the slice sections below for history: slice tplfix, designs2 and designs3 gave 1689 pass, 0 fail, 63 blocked, where blocked meant the design declared the aspect unsupported and was not rendered.)
- 316 warnings (text that only crosses the frame edge while it animates, graphic-only frames with no text) are kept in the JSON; they do not fail a case.

## Slice designs2: re-run, thumbnail pixels and animated preview

Re-run of the full 1752-case audit after the export-compat changes of slice designs2 (`harness/audit-templates.mjs`, raw `evidence/designs2/template-audit-raw.json.gz`, 427 s, 3 workers):

| Cases of 1752 | Before this slice (= "After" above) | After slice designs2 |
|---|---|---|
| pass | 1689 | **1689** |
| fail | 0 | **0** |
| blocked | 63 | **63** |
| design x aspect pass / fail / blocked | 563 / 0 / 21 | 563 / 0 / 21 |

The audit counts are unchanged: it asserts DOM and export-still properties (non-empty, tokens, text inside the frame, ...), not pixel parity with the preview, so it does not move when the export differences are fixed. It still passes with the shatter-reveal headline cap raised from 28 to 48 characters. The preview-vs-export pixel comparison is the separate whole-catalog run in `BROWSER_RENDERER_COMPAT.md`: designs above 5%: 22 before this slice, **0 after** (6 frames per design); above 1%: 45 before, 26 after. The new list of designs above 5% is empty.

Audit gaps closed (script `harness/thumb-pixels.mjs`, data `evidence/designs2/thumb-pixels.json`):

- **Thumbnail pixel check.** The real `DesignGallery` (overlay slot, 134 cards; the DOM check of every card reports 0 failures) was mounted; 30 cards spread evenly over the gallery were screenshotted (the thumbnail box, still frame) and the pixels analysed: luminance standard deviation above 3, more than 8 distinct colours and more than 3% of pixels away from the placeholder colour. Result: **30 of 30 non-blank** (luminance std-dev 19.6 to 68.9, 82 to 487 distinct colours). This is a sample of 30 of 134 overlay cards, not all of them; the intro/outro slot galleries were checked by DOM only.
- **Animated preview works.** For the same 30 cards the mouse was moved onto the card (the gallery plays only the hovered card) and the thumbnail was screenshotted at about 350 ms and again at about 950 ms. Result: **30 of 30 animate** (hover frame differs from the still frame by 7.3 to 98.6% of pixels, and the two hover frames differ from each other by 0 to 97.8%; "Film Grain" differs between the still and the hover but its two hover frames are identical 0.00%, so for that card the movement was seen between still and hover only). "Animates" means pixels changed over time; it does not judge whether the motion looks good.

## Slice designs4: the 63 blocked cases are now rendered and pass

Full re-run of the 1752-case audit after nine designs were made responsive and declared for all four shapes (`harness/audit-templates.mjs --workers 3`, 669 s, 3 workers, raw `evidence/designs4/template-audit-raw.json.gz`): **1752 pass, 0 fail, 0 blocked**; design x aspect 584 pass, 0 fail, 0 blocked; 346 warnings (text crossing the frame edge only while it animates, graphic-only frames), all kept in the raw JSON. The rows of the nine designs in the table below now read pass for every shape. The nine: `four-tone-mono-titler`, `pixel-typewriter-quote`, `pixel-mosaic-transition`, `pourover-drip-fill-gauge`, `pixel-candlestick-ohlc`, `slide-wipe`, `ink-spread-transition`, `brito-line-chart`, `brito-promo`. What changed per design and the stills are in `slice-designs4.md`. As before the audit asserts DOM and export-still properties, not preview-vs-export parity (parity of the nine at 9:16, 1:1 and 4:5 is measured separately in the same document). 4:3 and 21:9 were run for the nine designs as well: 54 pass, 0 fail.

## Slice final19: preview-vs-export pixel parity, whole catalog at 9:16 and 1:1, shatter designs in a real MP4

Measured in real Chromium (`harness/tplfix-compare.mjs`, preview screenshot vs `captureCompositionFrame`, mismatch = summed RGB difference > 40; `harness/mp4design.mjs` for a real MP4). Detail and causes: `slice-final19.md`; raw data `evidence/final19/`. This is parity with the preview, not the 1752-case layout audit above (that audit is unchanged).

| Item | Measured |
|---|---|
| Whole catalog, 146 designs, 4 frames over the clip, 9:16 | 2 designs above 1.0%: scene-gradient-text-sweep 1.56, social-reel 1.48 (glyph edges); next highest 0.85 |
| Whole catalog, 146 designs, 4 frames over the clip, 1:1 | rve-credits-roll 1.44 -> 0.84 after the fade-order fix; rve-masonry-gallery 1.17 (card-edge anti-aliasing); rve-matrix-rain 1.00; next highest 0.93 |
| shatter-reveal worst frame, 16:9 / 9:16 / 1:1 / 4:5 | 0.47 / 0.36 / 0.57 / 0.51 (was 0.84 at 16:9; 3.9-7.7% at 9:16 and 1:1 before the line-run fix) |
| scene-shatter-reveal worst frame, 16:9 / 9:16 / 1:1 / 4:5 | 0.58 / 0.38 / 0.68 / 0.59 (was 0.97 at 16:9) |
| Real MP4 (`exportPersonalizedVideo`, very-high preset, 5x5-blurred compare with the preview) | scene-shatter-reveal 16:9 worst 0.47 (still 0.46), 9:16 0.11, shatter-reveal 1:1 0.24; at the default preset the MP4 is compression-limited (2-3% blurred while fragments move) |
| Export scale 0.5 (blurred, vs the same MP4 at scale 1) | scene-shatter-reveal worst 0.60, shatter-reveal 0.26 |

Not swept: 4:5, 4:3, 21:9 over the catalog; Firefox / WebKit / Safari. Earlier 9:16 numbers taken with `tplfix-compare.mjs` before this slice compared only the top 62% of the frame (viewport 1200 px tall); fixed.

## Slice designs3: re-run after the opacity-group, headline-cap and animated-WebP changes, thumbnails of every card, and the 63 blocked cases

Re-run of the full 1752-case audit (`harness/audit-templates.mjs`, 3 workers, 372 s, raw `evidence/designs3/template-audit-raw.json.gz`): **1689 pass, 0 fail, 63 blocked**, design x aspect 563 / 0 / 21, identical to the earlier runs. As before the audit asserts DOM and export-still properties, not preview-vs-export pixel parity (that is the separate run in `BROWSER_RENDERER_COMPAT.md`, section slice designs3).

**Thumbnails, every card, pixel level** (`harness/thumb-pixels.mjs --count all`, real `DesignGallery`, thumbnail box screenshotted still and on hover; data `evidence/designs3/thumb-pixels-{overlay-all134,intro-all146,outro-all146}.json`):

| Slot | Cards | Non-blank | Animate on hover | Blank | Not animating |
|---|---|---|---|---|---|
| overlay | 134 | 134 | 134 | 0 | 0 |
| intro | 146 | 146 | 146 | 0 | 0 |
| outro | 146 | 146 | 146 | 0 | 0 |

(non-blank = luminance std-dev above 3, more than 8 colours, more than 3% of pixels away from the placeholder colour; animates = hover frame differs from the still or from a later hover frame by more than 0.05% of pixels. The intro/outro galleries include the 12 full-screen scenes. All three runs were taken with the final code; the thumbnails never use the export-compat mode.)

**The 63 blocked cases = 21 design x aspect pairs x 3 data sizes.** They are not failures and were not rendered: the design's own `aspectRatios` list leaves the shape out, so `isRemotionDesignTemplateSupported` refuses it before the audit mounts it (the gallery hides the design for that shape). Nine designs: `four-tone-mono-titler`, `pixel-typewriter-quote`, `pixel-mosaic-transition`, `pourover-drip-fill-gauge`, `pixel-candlestick-ohlc`, `slide-wipe` (all without 9:16 and 4:5), `ink-spread-transition`, `brito-line-chart`, `brito-promo` (without 9:16, 1:1, 4:5). Attempt to unblock: with the support check bypassed temporarily (change reverted, not committed), the 81 cases of those nine designs were run through the same audit and through the preview-vs-export comparison: **80 pass, 1 fail** (`slide-wipe` 9:16: none of the supplied values appears in the drawn text) and a preview-vs-export difference of at most 0.78% (`brito-promo`), so they are technically renderable. Looking at the stills (`evidence/designs3/blocked-9x16-experiment.png`, 9:16 frame 70) they are NOT good enough to declare: the five pixel-kit designs keep their 16:9 stage as a letterboxed band in the vertical frame, `slide-wipe` cuts its headline to "Same... repa...", `brito-promo` crops the product picture to "DU" and wraps the info text outside its card, `brito-line-chart` draws a fixed sample chart, `pixel-mosaic-transition` is mid-transition (empty) at that frame. The audit pass would therefore overstate quality, so the declarations were left as the authors set them and the 63 cases stay blocked. Unblocking needs a per-design 9:16 layout, which is design work, not a flag.

### Limits of this audit (read before trusting a pass)

- One frame per case (plus two neighbouring frames only when a problem was found). Text that overflows at another moment of the animation is not seen.
- Token substitution is checked by prefix of each supplied value (first 4 letters of its first word), so it proves a value reaches the drawn text, not that every slot is filled; per-letter designs are compared by letter set.
- Business-data tests use short / medium / very long English strings only; CJK/RTL were covered by the separate text-alignment checks, not per design.
- "Renders non-empty" proves pixels differ from the empty frame; it does not prove the design looks good. Nothing here is a visual-quality score. A design that passes may still look poor.
- The source clip is a neutral gradient poster, so contrast against busy footage is not tested.
- The duplicate-name rule treats a stack of identical lines at one position as one (glow). Repetition that is part of a design (chat mock-up) is a declared exception, listed above; fragments/slats of one line count once.

## Fixed during this audit

- `lower-third` (9:16 and 4:5, medium and long names): the upstream sizes its card by the frame WIDTH but its text by the frame HEIGHT, so in a portrait frame 28 characters ran past the design box and the name was visibly cut ("Smith & Sons Plur"). `designs/LowerThirdDesign.tsx` now derives the name/title length limit from the frame size (`lowerThirdTextLimits`), never more than the original 28 / 40. Re-run: all 12 cases pass. Unit test: `templates/__tests__/lowerThirdLimits.test.ts`.
- Audit-harness corrections made before the final run (so earlier noisier numbers are not used): the harness placeholder text was excluded, glow stacks counted once, text clipped by an overflow ancestor is judged by what is visible, transitions are sampled while their cover is drawn.

## Declared exceptions

- `community-chat` (4 cases): business name appears 4 times: a chat room: the room name and the author of the messages are both the business, by design

## Selector and thumbnail checks (real `DesignGallery`, per slot)

| Slot | Cards shown | Designs checked | Wrong or missing selector | Thumbnail did not render |
|---|---|---|---|---|
| overlay | 134 | 146 | 0 | 0 |
| intro | 146 | 146 | 0 | 0 |
| outro | 146 | 146 | 0 | 0 |

Rule checked: the overlay selector lists no scene (146 designs - 12 scenes = 134 cards, each under its category label); the intro and outro selectors list all 146, scenes under "Full-screen scenes" and every other design under "On your brand color · <category>". A thumbnail passes when its card mounts the Remotion Thumbnail with content (text, image, svg, canvas or a populated DOM), has a size, and shows no unresolved token. This is a DOM check of the card, not a pixel comparison of the thumbnail with the export.


## Matrix (design x aspect)

| Design | Category | 16:9 | 9:16 | 1:1 | 4:5 |
|---|---|---|---|---|---|
| `animated-headline` | animated-headline | pass | pass | pass | pass |
| `logo-reveal` | logo-reveal | pass | pass | pass | pass |
| `lower-third` | lower-third | pass | pass | pass | pass |
| `promo-cta` | promo-cta | pass | pass | pass | pass |
| `visual-effect` | visual-effect | pass | pass | pass | pass |
| `starfield-warp` | visual-effect | pass | pass | pass | pass |
| `logo-bounce-drop` | logo-reveal | pass | pass | pass | pass |
| `logo-mask-wipe` | logo-reveal | pass | pass | pass | pass |
| `logo-split-reveal` | logo-reveal | pass | pass | pass | pass |
| `brush-stroke-reveal` | animated-headline | pass | pass | pass | pass |
| `text-mask-reveal` | animated-headline | pass | pass | pass | pass |
| `glitch-text` | animated-headline | pass | pass | pass | pass |
| `logo-blur-reveal` | logo-reveal | pass | pass | pass | pass |
| `chapter-title` | other | pass | pass | pass | pass |
| `bar-chart-anim` | other | pass | pass | pass | pass |
| `rve-circular-progress` | other | pass | pass | pass | pass |
| `rve-animated-text` | animated-headline | pass | pass | pass | pass |
| `rve-popping-text` | animated-headline | pass | pass | pass | pass |
| `rve-slide-text` | animated-headline | pass | pass | pass | pass |
| `neon-sign` | animated-headline | pass | pass | pass | pass |
| `shatter-reveal` | full-scene | pass | pass | pass | pass |
| `gradient-text-sweep` | animated-headline | pass | pass | pass | pass |
| `kinetic-word-stack` | animated-headline | pass | pass | pass | pass |
| `scramble-text` | animated-headline | pass | pass | pass | pass |
| `typewriter` | full-scene | pass | pass | pass | pass |
| `wave-text` | animated-headline | pass | pass | pass | pass |
| `eye-reveal` | full-scene | pass | pass | pass | pass |
| `social-reel` | full-scene | pass | pass | pass | pass |
| `split-screen` | full-scene | pass | pass | pass | pass |
| `community-chat` | full-scene | pass | pass | pass | pass |
| `pencil-draw` | full-scene | pass | pass | pass | pass |
| `four-tone-mono-titler` | full-scene | pass | pass | pass | pass |
| `pixel-typewriter-quote` | full-scene | pass | pass | pass | pass |
| `pixel-mosaic-transition` | transition | pass | pass | pass | pass |
| `pourover-drip-fill-gauge` | data-visualization | pass | pass | pass | pass |
| `pixel-candlestick-ohlc` | data-visualization | pass | pass | pass | pass |
| `pixel-waterfall-cycle` | full-scene | pass | pass | pass | pass |
| `card-flip-transition` | transition | pass | pass | pass | pass |
| `transition-circle-wipe` | transition | pass | pass | pass | pass |
| `ink-spread-transition` | transition | pass | pass | pass | pass |
| `flip-page-transition` | transition | pass | pass | pass | pass |
| `slide-wipe` | transition | pass | pass | pass | pass |
| `whip-pan` | transition | pass | pass | pass | pass |
| `camera-shake` | transition | pass | pass | pass | pass |
| `line-chart-anim` | data-visualization | pass | pass | pass | pass |
| `kpi-counter` | data-visualization | pass | pass | pass | pass |
| `racing-chart` | data-visualization | pass | pass | pass | pass |
| `character-jumping` | full-scene | pass | pass | pass | pass |
| `thinking-bubble` | full-scene | pass | pass | pass | pass |
| `wave-hello` | full-scene | pass | pass | pass | pass |
| `fireworks-burst` | visual-effect | pass | pass | pass | pass |
| `loop-grid-wave` | visual-effect | pass | pass | pass | pass |
| `parallax-pan` | full-scene | pass | pass | pass | pass |
| `particle-snow` | visual-effect | pass | pass | pass | pass |
| `brito-logo-intro` | logo-reveal | pass | pass | pass | pass |
| `brito-lower-thirds` | lower-third | pass | pass | pass | pass |
| `brito-kinetic-text` | animated-headline | pass | pass | pass | pass |
| `brito-bar-chart-race` | data-visualization | pass | pass | pass | pass |
| `brito-line-chart` | data-visualization | pass | pass | pass | pass |
| `brito-captioned-short` | animated-headline | pass | pass | pass | pass |
| `brito-promo` | full-scene | pass | pass | pass | pass |
| `rve-logo-fade-reveal` | logo-reveal | pass | pass | pass | pass |
| `rve-logo-glitch-reveal` | logo-reveal | pass | pass | pass | pass |
| `rve-logo-scale-rotate` | logo-reveal | pass | pass | pass | pass |
| `rve-logo-spin-reveal` | logo-reveal | pass | pass | pass | pass |
| `rve-logo-typewriter` | logo-reveal | pass | pass | pass | pass |
| `rve-bounce-text` | animated-headline | pass | pass | pass | pass |
| `rve-bubble-pop-text` | animated-headline | pass | pass | pass | pass |
| `rve-cinematic-title-intro` | full-scene | pass | pass | pass | pass |
| `rve-floating-bubble-text` | animated-headline | pass | pass | pass | pass |
| `rve-pulsing-text` | animated-headline | pass | pass | pass | pass |
| `rve-title-split` | animated-headline | pass | pass | pass | pass |
| `rve-typewriter-subtitle` | animated-headline | pass | pass | pass | pass |
| `rve-text-highlight` | animated-headline | pass | pass | pass | pass |
| `rve-quote-card` | full-scene | pass | pass | pass | pass |
| `rve-credits-roll` | full-scene | pass | pass | pass | pass |
| `rve-notification-pop` | promo-cta | pass | pass | pass | pass |
| `rve-subscribe-reminder` | promo-cta | pass | pass | pass | pass |
| `rve-lower-third` | lower-third | pass | pass | pass | pass |
| `rve-animated-list` | promo-cta | pass | pass | pass | pass |
| `rve-countdown-intro` | full-scene | pass | pass | pass | pass |
| `rve-area-chart` | data-visualization | pass | pass | pass | pass |
| `rve-chart-animation` | data-visualization | pass | pass | pass | pass |
| `rve-comparison-chart` | data-visualization | pass | pass | pass | pass |
| `rve-donut-chart` | data-visualization | pass | pass | pass | pass |
| `rve-line-chart` | data-visualization | pass | pass | pass | pass |
| `rve-pie-chart` | data-visualization | pass | pass | pass | pass |
| `rve-progress-bars` | data-visualization | pass | pass | pass | pass |
| `rve-progress-steps` | data-visualization | pass | pass | pass | pass |
| `rve-stat-counter` | other | pass | pass | pass | pass |
| `rve-countdown-timer` | promo-cta | pass | pass | pass | pass |
| `rve-sound-wave` | visual-effect | pass | pass | pass | pass |
| `rve-grid-pulse` | visual-effect | pass | pass | pass | pass |
| `rve-gradient-shift` | visual-effect | pass | pass | pass | pass |
| `rve-geometric-patterns` | full-scene | pass | pass | pass | pass |
| `rve-blinds-transition` | transition | pass | pass | pass | pass |
| `rve-clock-wipe` | transition | pass | pass | pass | pass |
| `rve-cross-dissolve` | transition | pass | pass | pass | pass |
| `rve-fade-through-black` | transition | pass | pass | pass | pass |
| `rve-film-burn` | transition | pass | pass | pass | pass |
| `rve-iris-transition` | transition | pass | pass | pass | pass |
| `rve-letterbox-reveal` | transition | pass | pass | pass | pass |
| `rve-morph-transition` | transition | pass | pass | pass | pass |
| `rve-pixel-transition` | transition | pass | pass | pass | pass |
| `rve-push-transition` | transition | pass | pass | pass | pass |
| `rve-zoom-through` | transition | pass | pass | pass | pass |
| `rve-card-flip` | transition | pass | pass | pass | pass |
| `rve-noise-grain` | visual-effect | pass | pass | pass | pass |
| `rve-vignette-pulse` | visual-effect | pass | pass | pass | pass |
| `rve-spotlight-reveal` | visual-effect | pass | pass | pass | pass |
| `rve-gallery-grid` | full-scene | pass | pass | pass | pass |
| `rve-image-carousel` | full-scene | pass | pass | pass | pass |
| `rve-image-comparison-slider` | full-scene | pass | pass | pass | pass |
| `rve-image-zoom-reveal` | full-scene | pass | pass | pass | pass |
| `rve-ken-burns` | full-scene | pass | pass | pass | pass |
| `rve-masonry-gallery` | full-scene | pass | pass | pass | pass |
| `rve-photo-stack` | full-scene | pass | pass | pass | pass |
| `rve-picture-in-picture` | other | pass | pass | pass | pass |
| `rve-polaroid-frame` | other | pass | pass | pass | pass |
| `rve-rotating-carousel` | full-scene | pass | pass | pass | pass |
| `rve-zoom-pulse` | full-scene | pass | pass | pass | pass |
| `rve-liquid-wave` | visual-effect | pass | pass | pass | pass |
| `rve-matrix-rain` | visual-effect | pass | pass | pass | pass |
| `rve-particle-explosion` | visual-effect | pass | pass | pass | pass |
| `scene-logo-intro` (scene) | logo-reveal | pass | pass | pass | pass |
| `scene-kinetic-text` (scene) | animated-headline | pass | pass | pass | pass |
| `scene-gradient-text-sweep` (scene) | animated-headline | pass | pass | pass | pass |
| `scene-kinetic-word-stack` (scene) | animated-headline | pass | pass | pass | pass |
| `scene-neon-sign` (scene) | logo-reveal | pass | pass | pass | pass |
| `scene-shatter-reveal` (scene) | logo-reveal | pass | pass | pass | pass |
| `scene-fireworks-burst` (scene) | promo-cta | pass | pass | pass | pass |
| `scene-typewriter` (scene) | animated-headline | pass | pass | pass | pass |
| `scene-rve-cinematic-title` (scene) | animated-headline | pass | pass | pass | pass |
| `scene-rve-logo-typewriter` (scene) | logo-reveal | pass | pass | pass | pass |
| `scene-rve-text-highlight` (scene) | animated-headline | pass | pass | pass | pass |
| `scene-rve-quote-card` (scene) | promo-cta | pass | pass | pass | pass |
| `rvt-slide-in-bar` | lower-third | pass | pass | pass | pass |
| `lib-lt-clean-bar` | lower-third | pass | pass | pass | pass |
| `lib-lt-accent-underline` | lower-third | pass | pass | pass | pass |
| `lib-lt-bold-block` | lower-third | pass | pass | pass | pass |
| `lib-lt-color-block` | lower-third | pass | pass | pass | pass |
| `lib-lt-dark-card` | lower-third | pass | pass | pass | pass |
| `lib-lt-kicker-name` | lower-third | pass | pass | pass | pass |
| `lib-lt-side-rule` | lower-third | pass | pass | pass | pass |
| `lib-lt-soft-pill` | lower-third | pass | pass | pass | pass |
| `lib-lt-stack-bars` | lower-third | pass | pass | pass | pass |

## Exact failures

None.
## Blocked cases

- `four-tone-mono-titler`: Design "Retro Handheld Title" does not support the 9:16 format. (9:16, 4:5)
- `pixel-typewriter-quote`: Design "Pixel Typewriter Quote" does not support the 9:16 format. (9:16, 4:5)
- `pixel-mosaic-transition`: Design "Pixel Mosaic Reveal" does not support the 9:16 format. (9:16, 4:5)
- `pourover-drip-fill-gauge`: Design "Pour-Over Fill Gauge" does not support the 9:16 format. (9:16, 4:5)
- `pixel-candlestick-ohlc`: Design "Pixel Candlestick Chart" does not support the 9:16 format. (9:16, 4:5)
- `ink-spread-transition`: Design "Ink Spread Intro" does not support the 9:16 format. (9:16, 1:1, 4:5)
- `slide-wipe`: Design "Slide Wipe Reveal" does not support the 9:16 format. (9:16, 4:5)
- `brito-line-chart`: Design "Line Chart Draw" does not support the 9:16 format. (9:16, 1:1, 4:5)
- `brito-promo`: Design "Product Promo" does not support the 9:16 format. (9:16, 1:1, 4:5)
