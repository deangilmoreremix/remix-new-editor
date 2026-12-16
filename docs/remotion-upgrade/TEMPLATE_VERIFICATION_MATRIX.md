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
| Aspect ratios supported | **4** (16:9, 9:16, 1:1, 4:5) | `PREVIEW_ASPECT_RATIOS`; 21:9 and 4:3 are NOT supported by the composition (see EXPORT_VERIFICATION.md) |

By category: animated-headline/overlay 21, logo-reveal/overlay 11, lower-third/overlay 13, promo-cta/overlay 5, visual-effect/overlay 14, other/overlay 6, full-scene/overlay 29, transition/overlay 20, data-visualization/overlay 15, logo-reveal/scene 4, animated-headline/scene 6, promo-cta/scene 2.

The historical figures in the brief (689 / 159 / 32 / 64 / 131) do not match the code: 146 designs (12 of them scenes), 27 animated headlines, 20 transitions, 32 caption looks. The counts above are the only ones this report stands behind.

## What was run

- **146 of 146 designs (all of them), x 4 aspects x 3 data sizes (short / medium / very long business data) = 1752 cases**, 433 s wall time (3 parallel pages).
- Each case mounts the design in the production `PersonalizationComposition` inside the production Remotion `Player` (preview), measures every visible text node with DOM Range rects, then takes the production export still (`captureCompositionFrame`, `@remotion/web-renderer`) and decodes it. A design is sampled at its rest frame (poster frame, else 70% of its animation; transitions at 30% while the cover is drawn; scenes at 60% of their window).
- Assertions: (1) renders non-empty (real export still differs from the empty frame); (2) tokens resolved (no {{ }} / undefined / null / NaN text); (3) no visible text line outside the frame (DOM Range rects, clipped by overflow ancestors, persistent over frame +-10); (4) no text cut off by its own container for >=35% of the line (persistent); (5) business name not drawn twice as a whole word (glow stacks at one rectangle, handles and domains excluded); (6) export still has the composition size.
- Case results: **1652 pass, 37 fail, 63 blocked** (blocked = the design declares it does not support that aspect, `aspectRatios`; those cases were not rendered). Per design x aspect: 546 pass, 17 fail, 21 blocked.
- 280 warnings (text that only crosses the frame edge while it animates, graphic-only frames with no text) are kept in the JSON; they do not fail a case.

### Limits of this audit (read before trusting a pass)

- One frame per case (plus two neighbouring frames only when a problem was found). Text that overflows at another moment of the animation is not seen.
- Business-data tests use short / medium / very long English strings only; CJK/RTL were covered by the separate text-alignment checks, not per design.
- "Renders non-empty" proves pixels differ from the empty frame; it does not prove the design looks good. Nothing here is a visual-quality score. A design that passes may still look poor.
- The source clip is a neutral gradient poster, so contrast against busy footage is not tested.
- The duplicate-name rule treats a stack of identical lines at one position as one (glow). Repetition that is part of a design (chat mock-up, shatter fragments) still fails and is annotated.

## Fixed during this audit

- `lower-third` (9:16 and 4:5, medium and long names): the upstream sizes its card by the frame WIDTH but its text by the frame HEIGHT, so in a portrait frame 28 characters ran past the design box and the name was visibly cut ("Smith & Sons Plur"). `designs/LowerThirdDesign.tsx` now derives the name/title length limit from the frame size (`lowerThirdTextLimits`), never more than the original 28 / 40. Re-run: all 12 cases pass. Unit test: `templates/__tests__/lowerThirdLimits.test.ts`.
- Audit-harness corrections made before the final run (so earlier noisier numbers are not used): the harness placeholder text was excluded, glow stacks counted once, text clipped by an overflow ancestor is judged by what is visible, transitions are sampled while their cover is drawn.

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
| `rve-popping-text` | animated-headline | pass | **FAIL** | **FAIL** | **FAIL** |
| `rve-slide-text` | animated-headline | pass | pass | pass | pass |
| `neon-sign` | animated-headline | pass | pass | pass | pass |
| `shatter-reveal` | full-scene | **FAIL** | **FAIL** | **FAIL** | **FAIL** |
| `gradient-text-sweep` | animated-headline | pass | pass | pass | pass |
| `kinetic-word-stack` | animated-headline | pass | pass | pass | pass |
| `scramble-text` | animated-headline | pass | pass | pass | pass |
| `typewriter` | full-scene | pass | pass | pass | pass |
| `wave-text` | animated-headline | pass | pass | pass | pass |
| `eye-reveal` | full-scene | pass | pass | pass | pass |
| `social-reel` | full-scene | pass | pass | pass | pass |
| `split-screen` | full-scene | pass | pass | pass | pass |
| `community-chat` | full-scene | **FAIL** | **FAIL** | **FAIL** | **FAIL** |
| `pencil-draw` | full-scene | pass | pass | pass | pass |
| `four-tone-mono-titler` | full-scene | pass | blocked | pass | blocked |
| `pixel-typewriter-quote` | full-scene | pass | blocked | pass | blocked |
| `pixel-mosaic-transition` | transition | pass | blocked | pass | blocked |
| `pourover-drip-fill-gauge` | data-visualization | pass | blocked | pass | blocked |
| `pixel-candlestick-ohlc` | data-visualization | pass | blocked | pass | blocked |
| `pixel-waterfall-cycle` | full-scene | pass | pass | pass | pass |
| `card-flip-transition` | transition | pass | pass | pass | pass |
| `transition-circle-wipe` | transition | pass | pass | pass | pass |
| `ink-spread-transition` | transition | pass | blocked | blocked | blocked |
| `flip-page-transition` | transition | pass | pass | pass | pass |
| `slide-wipe` | transition | pass | blocked | pass | blocked |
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
| `brito-line-chart` | data-visualization | pass | blocked | blocked | blocked |
| `brito-captioned-short` | animated-headline | pass | pass | pass | pass |
| `brito-promo` | full-scene | pass | blocked | blocked | blocked |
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
| `rve-blinds-transition` | transition | **FAIL** | pass | **FAIL** | pass |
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
| `scene-shatter-reveal` (scene) | logo-reveal | **FAIL** | **FAIL** | **FAIL** | **FAIL** |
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

### `rve-popping-text` (animated-headline)
Note (not a pass): Each letter is its own popping element; per-letter rectangles are clipped mid-pop.
- 9:16 / medium: text clipped 43% by a container: "S" (same at neighbouring frames)
- 1:1 / medium: text clipped 43% by a container: "S" (same at neighbouring frames)
- 4:5 / medium: text clipped 43% by a container: "S" (same at neighbouring frames)

### `shatter-reveal` (full-scene)
Note (not a pass): The headline is shattered into fragments / masked by the effect, so line rectangles are clipped by design.
- 16:9 / short: text clipped 100% by a container: "Fast roofing" (same at neighbouring frames)
- 16:9 / short: text clipped 94% by a container: "Fast roofing" (same at neighbouring frames)
- 16:9 / medium: text clipped 100% by a container: "Same-day repairs you can tr…" (same at neighbouring frames)
- 16:9 / long: text clipped 100% by a container: "Reliable comfort for every…" (same at neighbouring frames)
- 9:16 / short: text clipped 96% by a container: "Fast roofing" (same at neighbouring frames)
- 9:16 / short: text clipped 89% by a container: "Fast roofing" (same at neighbouring frames)
- 9:16 / medium: text clipped 100% by a container: "Same-day repairs you can tr…" (same at neighbouring frames)
- 9:16 / medium: text clipped 98% by a container: "Same-day repairs you can tr…" (same at neighbouring frames)
- 9:16 / long: text clipped 100% by a container: "Reliable comfort for every…" (same at neighbouring frames)
- 1:1 / short: text clipped 99% by a container: "Fast roofing" (same at neighbouring frames)
- 1:1 / short: text clipped 98% by a container: "Fast roofing" (same at neighbouring frames)
- 1:1 / medium: text clipped 100% by a container: "Same-day repairs you can tr…" (same at neighbouring frames)
- 1:1 / medium: text clipped 98% by a container: "Same-day repairs you can tr…" (same at neighbouring frames)
- 1:1 / long: text clipped 99% by a container: "Reliable comfort for every…" (same at neighbouring frames)
- 1:1 / long: text clipped 95% by a container: "Reliable comfort for every…" (same at neighbouring frames)
- 4:5 / short: text clipped 96% by a container: "Fast roofing" (same at neighbouring frames)
- 4:5 / short: text clipped 89% by a container: "Fast roofing" (same at neighbouring frames)
- 4:5 / long: text clipped 99% by a container: "Reliable comfort for every…" (same at neighbouring frames)
- 4:5 / long: text clipped 96% by a container: "Reliable comfort for every…" (same at neighbouring frames)
- 4:5 / medium: text clipped 99% by a container: "Same-day repairs you can tr…" (same at neighbouring frames)
- 4:5 / medium: text clipped 95% by a container: "Same-day repairs you can tr…" (same at neighbouring frames)

### `community-chat` (full-scene)
Note (not a pass): A chat-room mock-up: the business name is the room name and the author of every message.
- 16:9 / short: business name appears 4 times in the drawn text
- 9:16 / short: business name appears 4 times in the drawn text
- 1:1 / short: business name appears 4 times in the drawn text
- 4:5 / short: business name appears 4 times in the drawn text

### `rve-blinds-transition` (transition)
Note (not a pass): Window-blind slats clip the text while the transition plays; clipping is the effect.
- 16:9 / short: text clipped 50% by a container: "Fast roofing" (same at neighbouring frames)
- 16:9 / medium: text clipped 50% by a container: "Same-day repairs you can trust" (same at neighbouring frames)
- 16:9 / long: text clipped 50% by a container: "Reliable comfort for every home and ever" (same at neighbouring frames)
- 1:1 / short: text clipped 50% by a container: "Fast roofing" (same at neighbouring frames)
- 1:1 / medium: text clipped 50% by a container: "Same-day repairs you can trust" (same at neighbouring frames)
- 1:1 / long: text clipped 50% by a container: "Reliable comfort for every home and ever" (same at neighbouring frames)

### `scene-shatter-reveal` (logo-reveal, scene)
Note (not a pass): Same effect as shatter-reveal: text is split into many fragments, each repeating the name.
- 16:9 / short: business name appears 16 times in the drawn text
- 16:9 / short: text clipped 99% by a container: "Acme" (same at neighbouring frames)
- 16:9 / short: text clipped 98% by a container: "Acme" (same at neighbouring frames)
- 16:9 / short: text clipped 93% by a container: "Acme" (same at neighbouring frames)
- 16:9 / short: text clipped 85% by a container: "Acme" (same at neighbouring frames)
- 16:9 / medium: text clipped 97% by a container: "Smith & Sons Plumbing…" (same at neighbouring frames)
- 16:9 / long: text clipped 98% by a container: "The International Ass…" (same at neighbouring frames)
- 9:16 / short: business name appears 12 times in the drawn text
- 9:16 / short: text clipped 93% by a container: "Acme" (same at neighbouring frames)
- 9:16 / short: text clipped 91% by a container: "Acme" (same at neighbouring frames)
- 9:16 / medium: text clipped 98% by a container: "Smith & Sons Plumbing…" (same at neighbouring frames)
- 9:16 / long: text clipped 99% by a container: "The International Ass…" (same at neighbouring frames)
- 1:1 / short: business name appears 24 times in the drawn text
- 1:1 / short: text clipped 99% by a container: "Acme" (same at neighbouring frames)
- 1:1 / medium: text clipped 99% by a container: "Smith & Sons Plumbing…" (same at neighbouring frames)
- 1:1 / long: text clipped 99% by a container: "The International Ass…" (same at neighbouring frames)
- 4:5 / short: business name appears 12 times in the drawn text
- 4:5 / short: text clipped 93% by a container: "Acme" (same at neighbouring frames)
- 4:5 / short: text clipped 91% by a container: "Acme" (same at neighbouring frames)
- 4:5 / medium: text clipped 99% by a container: "Smith & Sons Plumbing…" (same at neighbouring frames)
- 4:5 / long: text clipped 100% by a container: "The International Ass…" (same at neighbouring frames)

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
