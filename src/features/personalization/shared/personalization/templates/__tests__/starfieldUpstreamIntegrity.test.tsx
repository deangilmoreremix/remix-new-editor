/**
 * Frozen-upstream integrity + the starfield thick-core adapter (Phase 3 final
 * review, finding 2).
 *
 * Phase 3 fixed finding F2 (starfield stars too thin to survive H.264) by
 * editing the frozen upstream `_upstream/starfield-warp/Starfield.tsx`. The
 * correction now lives in the adapter (`designs/StarfieldWarpDesign.tsx`) and
 * the upstream file is restored. These tests keep it that way:
 *
 *  1. Every file under `_upstream/` matches a pinned SHA-256, so no frozen
 *     upstream can drift silently. Files the header declares verbatim are also
 *     checked body-for-body against the hash of the upstream file itself,
 *     fetched from the pinned upstream commit when this manifest was written
 *     (`raw.githubusercontent.com/<repo>/<sha>/<path>`). Files with a
 *     pre-existing, header-documented Phase 1/2 deviation are pinned as-is.
 *  2. The adapter's local renderer, given the upstream's OWN core-size range,
 *     renders markup identical to the frozen upstream across the loop — so the
 *     only difference between the two is the core size the adapter chooses.
 *  3. The adapter really does draw the thicker 3–7 px cores, and the template
 *     the catalog registers uses that adapter.
 */

import { describe, it, expect, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const clock = vi.hoisted(() => ({ frame: 0 }))

vi.mock('remotion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('remotion')>()
  return {
    ...actual,
    useCurrentFrame: () => clock.frame,
    useVideoConfig: () => ({ width: 1920, height: 1080, fps: 30, durationInFrames: 150 }),
  }
})

const { Starfield } = await import('../_upstream/starfield-warp/Starfield')
const {
  ThickCoreStarfield,
  StarfieldWarpDesign,
  UPSTREAM_STAR_CORE_SIZE,
  EXPORT_STAR_CORE_SIZE,
} = await import('../designs/StarfieldWarpDesign')
const { starfieldWarpTemplate } = await import('../catalog')

const UPSTREAM_DIR = join(__dirname, '..', '_upstream')

/**
 * `file`: SHA-256 of the whole frozen file (header included).
 * `upstream`: for verbatim files, SHA-256 of the upstream source at the commit
 * named in the header; the frozen file's body (everything after the closing
 * `// ----` line of the provenance header) must hash to it.
 */
const FROZEN_UPSTREAM: Record<string, { file: string; upstream?: string }> = {
  'brito-bar-chart-race/BarChartRace.tsx': { file: '645d50e8dee99dd8a5e27c928870cf00eb7b9a16f89d7161352c9ea014dadd33' },
  'brito-bar-chart-race/sample-data.ts': { file: 'e6cfa131613dce385b84aec965aea39ae050f25f673e58521bf1cf94645f86aa' },
  'brito-captioned-short/CaptionedShort.tsx': { file: 'ded022d07f38d83dd2b6561b4cf3d4f87ee5ae52ce213363353fdb7812edb060' },
  'brito-kinetic-text/KineticText.tsx': { file: '2ca944c52acffa6378be3ea8e2afdc2d911aa5076f03e9e79435251f20b081d0' },
  'brito-lib/colors.ts': { file: '9eef1ee7b776fbefcd5cf38b262076788490a5e870912856f3bc3ea94f5d5c6f' },
  'brito-lib/fonts.ts': { file: '0c2e9b3f7ec9cfff50dda9374d9b62f21cc1510fd9826fc381d92aa5d17b7f1e' },
  'brito-lib/layout.tsx': { file: 'f03cdf4561a0a95a592608a380889afcbd885d1d1081f3315e4b4fd062847e64' },
  'brito-lib/springs.ts': { file: '33fbf504a118743a711ab4785c751b87cb41e95e7ca28d5f2deb555a90a5b602' },
  'brito-line-chart/LineChart.tsx': { file: '873d48414ff355d69fb3f8ccee2f1d5cd7223bb8a6a7818618a6d16b1942ab46' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'brito-logo-intro/LogoIntro.tsx': { file: '36557ece07da8fd1f0a542f801c055e5e9b3611963f60f599bbfa74c5e47a645' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'brito-lower-thirds/LowerThirds.tsx': { file: '7d9d9cd087a5ba47d9fc0741aad81c54232506c6e3057f978f2a20722c67cef0' },
  'brito-lower-thirds/styles.tsx': { file: '4bcd10e468204b2b86b7043869a710d71ebb36f4fe88298327305e769d09e2b1' },
  'brito-promo/PromoTemplate.tsx': { file: 'eef233f6bf1464030fb03690ac4345e572d67cf45b110067abb1683c23781159' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'camera-shake/CameraShake.tsx': { file: '630fdb9c7260d421271c144b4af3c61797dc02f4b9d41c69aff1908667c29f1d' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'card-flip-transition/CardFlipTransition.tsx': { file: 'd8fe6346dc41946b4a9513b4f9d6990e94c6ea5a42be4be977d35ccb86e58cd0', upstream: '2e7b4c8f10c2d67f9bfef8ccf2146468c1e0f440cb617645ab3dc3245ae4ee67' },
  'character-jumping/CharacterJumping.tsx': { file: '357cb82a1af04b2f6266f1e029675a1b0261ad3290d21e3519ad190aa2e1ab74', upstream: '42ad3e3ef93908c8aca8c947b95031c1e4560fb8e9ace62e693fd081befc2582' },
  'community-chat/CommunityChat.tsx': { file: 'ac12d0b740571b401231296166c10727cb724de949ca9842ad15c8588caeb1c5' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2)
  'eye-reveal/EyeReveal.tsx': { file: '68d5b0e93130e2859e7c9eb5d4e7b81fff1b09de4b71e5f13d477039a5c643ed', upstream: 'edcf1abc6cf761f2cdf15a64622c4ac32717a59ecd3f85c9fb98a312f1bbb936' },
  'fireworks-burst/FireworksBurst.tsx': { file: '78fbf11f1e8a212406b8b37aa3608a814d107242e8763d17dbedf226761985e6', upstream: 'b08ffc709dd50715d847a6a7a2d297eb37049cfe73bc106f9af827dddc5ed63d' },
  'flip-page-transition/FlipPageTransition.tsx': { file: 'd2996bbf9c3269ade87f7f4bc287ead68333f3e1646e4bcd5e826b123ff81e66', upstream: '522b2230ddc49b30ca4b06d1478c6ce0474637c53b4385e23976193e83a6a704' },
  'four-tone-mono-titler/FourToneMonoTitler.tsx': { file: '616ea3962f8f2eb9481597114d8e8454f0951d1ebde121ac8fb12251a2bb361c' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'gradient-text-sweep/GradientTextSweep.tsx': { file: '07e605ab3afb98a5b6569073ca6ac32c90a6ada9cfa21f05b2ea670d089417c6' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale; final42: glow painted over the gradient glyphs)
  'ink-spread-transition/InkSpreadTransition.tsx': { file: '28a62f4ffef11223e86c30ae55ae26fb3bed8f84be60ac284c8b4699d3592c39' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'kinetic-word-stack/KineticWordStack.tsx': { file: 'd4adb3d9221521f83c83c9bed19415805cf5458aa58ca1d3ad3f2c4d9b4d5363', upstream: 'ca427232be7c2955006af56218ba7cfaf536ce745aa40c2f19687ccf73f2e755' },
  'kpi-counter/KpiCounter.tsx': { file: '546b7b5e3932e09827912569ca30d1a438edd556a88a05e9fe79fbea15dafe7f', upstream: '0ddc52f49062e1570487f531f3e4589701d7616b5e73ec70071abc25d35b1a9c' },
  'line-chart-anim/LineChartAnim.tsx': { file: '2c0616c362d776f67bcab0d87d83d31e1d9e9e2179e7c0df4ed6c66f17c616eb', upstream: '727cb6c5bc0882b7e2158b2a5c6a90d07270753b091c8ce470a4a940f7b3afde' },
  'loop-grid-wave/LoopGridWave.tsx': { file: 'f16ee00f8389ec52167258c433b2c52c903ceae30b1a3f0564f417ee88105d68', upstream: '011ac878a4108b0031adb87848eeb77032d253aa60ad29d45d178daf62c5ad3d' },
  'neon-sign/NeonSign.tsx': { file: 'db63b534ae2cd447f28dd55b979ca3cc349cb051e05519de117cbff1382e5ffd', upstream: 'e67abad94f47fd49ffb33b06adaaac586be9639c731c505635df90e1845a074d' },
  'parallax-pan/ParallaxPan.tsx': { file: '82fa0c3ac362959b352a7059ebb1be00cf187d7f80a06b107ca2ead07f5feb66', upstream: 'a6cb3ecbc902ec73fae7d4b6d52edf96f2549c520ee8c0a2ad4aee641355d2ab' },
  'particle-snow/ParticleSnow.tsx': { file: '92f34dda27fdb5b90743c1484242a789f17f4a57079fc0e910d1ec513921bfda', upstream: 'aa7cf2c7f39072dd36cd23abf07d69f7297056f51bf7b33fd5e5e66a5ac4460d' },
  'pencil-draw/PencilDraw.tsx': { file: 'd97269684ca8814faf9c39180f5d661d4b7d97ee772987347e52631280836da9', upstream: '104041b273eafc30c9eb87e6c8a9988f3d6ae82c91de665d5d77b30b8c5f67f1' },
  'pixel-candlestick-ohlc/PixelCandlestickOhlc.tsx': { file: 'a5af63448e91e2b605455cbe40820c3daebd48fa19783b8d683a38b66d73cae0' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'pixel-kit/font.ts': { file: '7aa2518554c800bc7cb56efbc9ae24559b0dcc99dc0d6becceb934aa2136d8af', upstream: 'c54fc788780eac2650eec6da1b6dd7911f814ba24b5a4a81db4dddb75a5c9fcf' },
  'pixel-kit/fx.tsx': { file: '080dd403404eaabbd9f0eab12c7c867f6a021769d946629d8d43ff6aa50c6cb8' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2)
  'pixel-kit/index.ts': { file: '438a79684daa1421698858b2a00af762a37254200cf4be9acd2cc766dcad8799', upstream: '9e4c13ad9df3155dd953f15dea5d1ec958a7f6680cedcdd70a0e3a3cd7a1f8f2' },
  'pixel-kit/palette.ts': { file: 'eb13a317b90c5e12b54092d0649095292b625eece4d9b73872a2714cf7a57c68', upstream: '1a6e9524c4692650507f56da2b37cbeb1427a00ec3d29033c826a31dc6bb790e' },
  'pixel-kit/particles.ts': { file: '50ff710bf4a092217e21ef808dc86fc34328af348415dde5e4d58d4bf97ae966' },
  'pixel-kit/render.tsx': { file: 'f6ccc9451dcbabbda32b5703990f16b0e2d4e01f2611a76cfdaa9ee3e3cd7299' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'pixel-mosaic-transition/PixelMosaicTransition.tsx': { file: 'a919a1679ab147a809d5a286670f7c0feacfb68878fd8431a6e1c31fcf225a7e' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'pixel-typewriter-quote/PixelTypewriterQuote.tsx': { file: '314edba641066113307ec0b1891b532ad948067e5eda114872b611fc8a891e51' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'pixel-waterfall-cycle/PixelWaterfallCycle.tsx': { file: 'fe368dca828ddf92bcc129f3a9fbec73a7dd2c1f3c8261d2509cf2abded128d5' },
  'pourover-drip-fill-gauge/PouroverDripFillGauge.tsx': { file: '27322db9664631e297c2052639908f815fd2492a9e790bea790d1a456c97a6a9' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'racing-chart/RacingChart.tsx': { file: '414cabb2e77a62fc41cb59337dd844b4733dfd85499a0b6eb5ee3755d602b040', upstream: '793489402139a23eac1eed6319abd51206c447021956e31df07cd21791455a9f' },
  'rve-animated-list/AnimatedList.tsx': { file: 'd09b1d15e9f32f97f5895660dab38c26e7cd9222e32cd1947f975dd32a37e67e' },
  'rve-area-chart/AreaChart.tsx': { file: '6be307e2e7b19ab550ef787a747a2f572e105760f4fde279779aeb3b507b819a' },
  'rve-blinds-transition/BlindsTransition.tsx': { file: '8d7a507450f0d1cc65f76c9764373653d9af1a24ef683d95561158360c3eb123' },
  'rve-bounce-text/BounceText.tsx': { file: 'd1791176ce88b6021bd54406c3836be8ffb250b414a6ea496a7c59bea3dfda74' },
  'rve-bubble-pop-text/BubblePopText.tsx': { file: '9484a154405b7654da5c72f5dc637790b91dccf45c55c97641a46d317c6593c3' }, // edited copy: grapheme units, re-pinned on purpose (slice final52)
  'rve-card-flip/CardFlip.tsx': { file: '96f1a02700e24e08ccdc905ae025b0a214979f89ae633043b54eaaaf662f585b' },
  'rve-chart-animation/ChartAnimation.tsx': { file: 'd9ac63179ec0a30dcbe037f81bd9ef0909ce308eff0a145fd1fbaffc88ae452d' },
  'rve-cinematic-title-intro/CinematicTitleIntro.tsx': { file: 'd3d662064a94049b77b0b0c047bb3e05a8eb51bf09190559b6ca660f180e93e5' },
  'rve-clock-wipe/ClockWipe.tsx': { file: '4887bfcec90197984f91bb6b1a245b29b2764f6f49ae3f3aa872ec3cce267fcf' },
  'rve-comparison-chart/ComparisonChart.tsx': { file: '0519ad0c58ba27c81747da20255ca9f97d1bbf816797b677af2f1c4479c84262' },
  'rve-countdown-intro/CountdownIntro.tsx': { file: 'c3bd78e65b152eccd5ba02dc393faf6d3a908bd804f2af9583f389ecaca7abd9' },
  'rve-countdown-timer/CountdownTimer.tsx': { file: 'ac801128cb0de5d005d15a3d6189ce255a18610fb354e0a0d0253b9d2dcf4f66' },
  'rve-credits-roll/CreditsRoll.tsx': { file: 'edb3540166637819b9df94bbf8e7dbefc74c4c52e8941a755aee176fcb84cd78' }, // edited copy: the two edge fades come after the list in DOM order, re-pinned on purpose (slice final19)
  'rve-cross-dissolve/CrossDissolve.tsx': { file: '335edd756e63e24be54f39e0f269be4e233999c5023653d1f7ad4ff5c9f5de54' },
  'rve-donut-chart/DonutChart.tsx': { file: '6cd8d5634f4069009c638852578fc906e614a5724b5cda446da3e6ea98483eb4' },
  'rve-fade-through-black/FadeThroughBlack.tsx': { file: 'afa056a234f65bff1a33c441bda8f200ea7af7ac9264eccfef1b8dcd0c6501d1' },
  'rve-film-burn/FilmBurn.tsx': { file: 'bdda41856f9c1170e3aec0cf0633ab10166010ecdd300ebed74d045569c577be' },
  'rve-floating-bubble-text/FloatingBubbleText.tsx': { file: '0845f2b7db13b644b7b99193167c0f66a69ace09afee0b3cdd54faa744a7ba98' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2)
  'rve-gallery-grid/GalleryGrid.tsx': { file: '6aa83f64536f8d73453ee2f8d6485096d1af0f3b7708194aaf795ed6b3ecfb0e' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2)
  'rve-geometric-patterns/GeometricPatterns.tsx': { file: '802a513e9dc64d8588ada345b65f62d5628e0e0eb1b5950004c58a67cf2581a6' },
  'rve-gradient-shift/GradientShift.tsx': { file: '7adb692287c41fd4ef12c3e3f142ef01e92e160f844cb4bde8eae319703788a1' },
  'rve-grid-pulse/GridPulse.tsx': { file: '2006ed81a100752bb7134c1808b69afb8bd7b0d271b682d1b1b2bf697cf1e9eb' },
  'rve-image-carousel/ImageCarousel.tsx': { file: '34b3de813a48e3714962357bb09c1a908be2cdc7002ecdf9de288fc01d2df9fc' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2)
  'rve-image-comparison-slider/ImageComparisonSlider.tsx': { file: 'a64fda6f0e322598dba93d5308935bf929291ecd14087778323b584562a57160' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'rve-image-zoom-reveal/ImageZoomReveal.tsx': { file: '83f26a669dcd12150c9a70906a470cd17bf80aa42258f2e75e6cf58fa7ac3e13' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'rve-iris-transition/IrisTransition.tsx': { file: '2fe91f751652e50d5c51347f7f3542b114500ac5012bc11ff77b5f20dfef0771' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2)
  'rve-ken-burns/KenBurns.tsx': { file: '94b20a33bcb03100dfe8811cebbb657623abd20f1f35c062d0e9a8d600750209' },
  'rve-letterbox-reveal/LetterboxReveal.tsx': { file: 'b9f467f21b946a9650eb1028c25c00722f9e780f9f6b3335aa3cf4fd46ee6cbd' },
  'rve-line-chart/LineChart.tsx': { file: 'e32ae36b40c0630ab2090f5ab230557997c7dfa6250ce6e8b9db2f0af777cf0e' },
  'rve-liquid-wave/LiquidWave.tsx': { file: '4336c7901c0ea8113b2c6532d98a4f91d38fbfe5c85dd2489adaf453fdefc7cd' },
  'rve-logo-fade-reveal/LogoFadeReveal.tsx': { file: 'ec36179f56a6574ff0498ec11af0151445671d3f8a961080b9d38f8aa335d167' },
  'rve-logo-glitch-reveal/LogoGlitchReveal.tsx': { file: 'a0592357c340c0ba5c467e912c5c565792e027df197ab589bacd01e2b61a7f9a' },
  'rve-logo-scale-rotate/LogoScaleRotate.tsx': { file: 'ede0f63578e129c613e08a913aa19207425d98cbc6cc6bc00d8a2938d2d1566d' },
  'rve-logo-spin-reveal/LogoSpinReveal.tsx': { file: '664d1df053c0435210d9637838159165f05929afec8634cfe3224469f930d7bd' },
  'rve-logo-typewriter/LogoTypewriter.tsx': { file: '20be1fb0e856acef862f00f8b21486d49b29bf22996aab9b30780d821890097f' }, // edited copy: grapheme-aware typing, re-pinned on purpose (slice final52),
  'rve-lower-third/LowerThird.tsx': { file: 'd40e3b13202faae6a59efc25b77c61822fa7ff641b000ff09db043418e14c309' },
  'rve-masonry-gallery/MasonryGallery.tsx': { file: '730ca2e08733f7c86ff4f492575d6a2c8d20164b067d339b5c230f202ab4a61a' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2; final25: cards on one canvas in the export; final38: optional per-block cardStyle)
  'rve-matrix-rain/MatrixRain.tsx': { file: 'dac29e28f7f80f31aa2fd3da4656caf8e0e9e19234783f6eb8edbd85ec691eb5' }, // edited copy: export-only `exportGlowCopy` added, re-pinned on purpose (slice final35: the glow keeps its own alpha)
  'rve-morph-transition/MorphTransition.tsx': { file: '3724c666342932b281ab148a27eb9808a63405679ecc5cf58c1f1a6fce8181a0' },
  // Edited copy (C8): the grain is 8 opacity-bucket <path>s instead of ~14,400 <rect>s (export fix); hash re-pinned on purpose.
  'rve-noise-grain/NoiseGrain.tsx': { file: '53bce586b1b45ea66774a8beafe5c184f1944995315e6a21ab6722bc3d391c97' },
  'rve-notification-pop/NotificationPop.tsx': { file: '6b9855204e3dace7b35abdd95353e99629e85c7359bec33ee4322fda4da2e42e' },
  'rve-particle-explosion/ParticleExplosion.tsx': { file: '24a0f15d999003fd8d8f5dfb0ae465605b448911b0218f6b129ad5fc0f1b3df9' },
  'rve-photo-stack/PhotoStack.tsx': { file: '8f85d8fcd4869ac0aa20954f90beda9e08e8c33e1453b978eeb3d876170119e8' },
  'rve-picture-in-picture/PictureInPicture.tsx': { file: '1904ea67f18ea7a9f6514c669cf22da038443f1c2d4c8b22aeaaff763df66ddb' },
  'rve-pie-chart/PieChart.tsx': { file: '8c08f6f0d9b8b620384b33f50c23a95b4824e9b22f30054f0f24edda6e21dc27' },
  'rve-pixel-transition/PixelTransition.tsx': { file: 'ac0fc1ceeaf8a3ae020b991b62f6208e202962e752b21fa4f92af5b7e95ee57b' },
  'rve-polaroid-frame/PolaroidFrame.tsx': { file: '050aa02704ae4ddeb655721366c7589627eeb151631ded3f27650affd5bae7ff' },
  'rve-progress-bars/ProgressBars.tsx': { file: '7a3096f294cd9eaf7d6437f65f02acb54b60168f0632c911218c6c37c1a2efbe' },
  'rve-progress-steps/ProgressSteps.tsx': { file: '9d2ab67c5e5035e267f981ab7fa48cafee0007d0fc707b3da5a2857e9ef80883' },
  'rve-pulsing-text/PulsingText.tsx': { file: '199422642c491df10876e4a4917e7a60c751ff6b14b45cb3545ef95b148a6a84' }, // edited copy: grapheme units, re-pinned on purpose (slice final52) // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'rve-push-transition/PushTransition.tsx': { file: 'eb6346267bffe2d9f45b0240e3a307507904b194d10f25d8db806295056e9baa' },
  'rve-quote-card/QuoteCard.tsx': { file: '2a49b5c5b3fae6be548a767954985cb0a18130b86cdb2164c41baa4f4939a838' },
  'rve-rotating-carousel/RotatingCarousel.tsx': { file: '19c3205e6988bad63114a555e07fac8c88a7f5b96b712c2f383f6d3936989720' },
  'rve-sound-wave/SoundWave.tsx': { file: '0de6acaff5c848e241a01382a098fcadd08fafd273e52a6d62bf7f2f62d98dbf' },
  'rve-spotlight-reveal/SpotlightReveal.tsx': { file: '017d6d1873eed272546f01d3334bde45d22faf099969b0e45a2627c9cc48e50a' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2)
  'rve-stat-counter/StatCounter.tsx': { file: '46efc7606dbd9b09adf87c7d2416c61b81e4a08d22510656dc646c229eb106c8' },
  'rve-subscribe-reminder/SubscribeReminder.tsx': { file: '37df6e8a97277e7ae80dda75fa46f82c9c8cb801accc6742a35371a768bf79bd' },
  'rve-text-highlight/TextHighlight.tsx': { file: '32b75efb0ff255c3f40af8c12b1bd8286ddf399ce1edd7c3c6c4cb98ef2d0978' },
  'rve-title-split/TitleSplit.tsx': { file: '1b8006c3a613c578f0c2fe0186d5d6cc32c2869701469a3a1c290adf5cf8671d' }, // edited copy: export-only additions, re-pinned on purpose (slice designs3, final22: glow copy no-wrap),
  'rve-typewriter-subtitle/TypewriterSubtitle.tsx': { file: '0cf81c94d5453fb2bde707a6d7c2514c0b2ab3cfb5a66d31bee35df5c4c876e0' }, // edited copy: grapheme-aware typing, re-pinned on purpose (slice final52),
  'rve-vignette-pulse/VignettePulse.tsx': { file: '4170c406e3fe254d642119485b7bbe1a4678f592a32207589e2535d93caa7e2c' },
  'rve-zoom-pulse/ZoomPulse.tsx': { file: '51bb502c95f63eebc7e50cd6b9ab10c2724a33321cb9e7ff3b1b7baf4a35a54c' },
  'rve-zoom-through/ZoomThrough.tsx': { file: '11d06a9afe11b62b5e8de05c1c99edabd00eb1690e0e76b701d37b745397bcf4' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2)
  'scramble-text/ScrambleText.tsx': { file: '8cb5e38d7efc34f8f1d4e15f3e651aeafd6ec7facbf96907176f2d572a2d0079' }, // edited copy: grapheme units, re-pinned on purpose (slice final52)
  'shatter-reveal/ShatterReveal.tsx': { file: '5cf9256f690f3fbf4d8da8134cdf0be4aa750ab3811d27ae66bb6c26533c604c' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2, final19)
  'slide-wipe/SlideWipe.tsx': { file: 'fa2875e0ebc9de623394763a33dfb8e84e0c6208b70526804e85663fd85bd25a' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'social-reel/SocialReel.tsx': { file: '6a29cace87bf0c9a43b7192cbf96c67cb15bf1d1fc3d726c404748e7ec7fdb96' }, // edited copy: export-only additions, re-pinned on purpose (slice designs2; final25: premultiplied avatar gradient; final54: grapheme monogram)
  'split-screen/SplitScreen.tsx': { file: 'fd292b7b862de0b2b23923020122029b02bf8f8981d44c7d60e3046b36f8825a', upstream: '744a291d361ed11d6ceefdad3339018d5663eb3a7ce21c374853af1bdbaf2b3a' },
  'thinking-bubble/ThinkingBubble.tsx': { file: 'a081690f1e393dbec203bec05fcccabc10e344f488c7001ee406d0c1684ddda7', upstream: 'd0a866eb5e79a6ff5f7dc2bcf88dcb1c997c7f6d99043bdde27ac5c41ad285df' },
  'transition-circle-wipe/TransitionCircleWipe.tsx': { file: 'b236444e57fdbc7834be4a0b0f1c103b2efa028ec4dfa32b731795b9563b1e17', upstream: '1a291611dec6d5891900d06686ee439a7f1c85a2e71223b9c612daf0d560934e' },
  'typewriter/Typewriter.tsx': { file: '5fc31654e8121309aace6e93235a1b9da3075f96ccb58bbc64755e2b70a7c094', upstream: '6b56266a1c7ca6053f37f5626262ed6d5b74d0a6f92990df1ec71c0fe20c2842' },
  'wave-hello/WaveHello.tsx': { file: 'b1fd9940064e4d2855dee1ff73944dec6b9d4e427567132410ac9ded3a5c584d', upstream: 'b8e7837b5eac24ef55868fa445a86bdef0e861a46178f152cd3ddc9a6b8a9957' },
  'wave-text/WaveText.tsx': { file: '9f566ef6224f564e52ce9d84651757041e112b31f90f20c96ddba8c92e01fa78' }, // edited copy: grapheme units, re-pinned on purpose (slice final52)
  'whip-pan/WhipPan.tsx': { file: '670ed538b516ef712551fbce7dc1635fd7b72702f2cf0a5a90bc411df319ae4e', upstream: '9707adf4db0db95b300f7bb2524aa35ca146cd151057f68aa1c778500a6556a8' },
  'bar-chart-anim/BarChartAnim.tsx': { file: '4a3da5633a08c30832235b0457660bafec0b0f710fdbcc7db8f674c5d0218085', upstream: '7616e6752a242cfee13d46b16f78236382c0d8c6e854b89c7f1b3a525e705dee' },
  'bokeh-circles/BokehCircles.tsx': { file: '0d13633b3456f54037a878ef6625fcfb682d8739ef7e3fa8ee865565d6a0e117' },
  'bounce-in-headline/BounceInHeadline.tsx': { file: 'eb594f98d92a7066f2b97c2f90274c9b678954f501739a908385aea0868bbbc2' },
  'brush-stroke-reveal/BrushStrokeReveal.tsx': { file: '7ebbdcce368fee573326ad266ab64fe971e67748cb3c88f76ef084329fe02ba8', upstream: '5b32bd6217c549b55fdf799d1db285cdf3e9e475d6d463ed5825612930d950d6' },
  'chapter-title/ChapterTitle.tsx': { file: '928d1a42327e39d2bcc4296cc674100ccd2435e1fa450df72acfbcc14490220c', upstream: '8caae393cf07cd043b7521305974504f4d9dab4e8178fffee7c52d780b049ed8' },
  'end-card/EndCard.tsx': { file: 'f1ee8c3132dc754df7ac163a1020bfaa836b3b6d3993106ca77f838720a4c51c' },
  'glitch-text/GlitchText.tsx': { file: 'd6b7033f07ca23dd9001d382141bc43fead1caefd0361fd2f9e0a3ae71cf3549', upstream: 'd52cb5c614312987fbf162b9be7bb3a1b251dd689d144e3897ffac2bc8e406a3' },
  'logo-blur-reveal/LogoBlurReveal.tsx': { file: 'f745981954cc18ce55da67e753c05b2a834aa8fd5461505a474c12c6cd697181' }, // edited copy: export-only/aspect additions, re-pinned on purpose (slice designs4; final25: clipped-text block on whole pixels; final28: group origin snapped, block aligned under a scale)
  'logo-bounce-drop/LogoBounceDrop.tsx': { file: 'b793f83e06228a2d577c2670fe2d5f0601ddf0a79fa34da9ccbbb6b305878f0d', upstream: '5455c381e1ecb3f1f0c74be3f99f3a9304a84f8cfc469c39565554f08d061dc3' },
  'logo-mask-wipe/LogoMaskWipe.tsx': { file: 'ed0651e923e615510bcd8a9dc56a035c0e4b69acdcb67bd1f1632c23fe3b4283', upstream: '15f426c99e16f15d5a1de0609e134cb7fe636a13cde74a0c34a34be4ef1be4b7' },
  'logo-split-reveal/LogoSplitReveal.tsx': { file: '684e32b1450bb893afe2583a456783f44e8d78218cec94dd5bd1c6d7bc6abef3', upstream: 'da730961d04e5fe8aa3bf798aeef83944d9de6a68f7788a75ea1777bc2b5fb24' },
  'logo-stroke-draw/LogoStrokeDraw.tsx': { file: '70d9bc23ecba1297d4c56628b0b70ff92659b50c8395989d2534caa5f84430bd' },
  'lower-third-glass-card/LowerThirdGlassCard.tsx': { file: 'a3e449c4fb9000c7003ea01d4b0b08e13f897481d0e68bbccb86f42160e23c3e' },
  'remotion-video-templates/lib/colors.ts': { file: '5ec85e5694b0138bbb7c4a5dc856d88b90bcc8c549438c666d179cceb1c34e44', upstream: 'e2cc736db68c74c0c228211035ccb992830ad5c956a1dd04ff49835eb2bcf857' },
  'remotion-video-templates/lib/fonts.ts': { file: '499989cf613d2186db763c8cc38487f8a8696391686f0596c500c4f3e75b50a6' },
  'remotion-video-templates/lib/layout.tsx': { file: '37f45797ed18f3a73d3e2d9852a6ed29cc4fb03866b042a04cd30109e544d8ee', upstream: 'fb92bc6f98220e0916debd11f72fb721a69c88d76a00a51fc83d1269334bf545' },
  'remotion-video-templates/lib/springs.ts': { file: '02e640a8a4999bacc789bfdbdb7e3737fdaedcf6b0f92fc7a44edf1ba90ba575', upstream: '92f5a5c0b2713db256734683a6cb5ef44336c5d64470db530f4103888ae0b361' },
  'remotion-video-templates/templates/KineticText/KineticText.tsx': { file: '81868638a0212b7175ed34655a1ad2202706077f2ba41dcad292f76e33f598ea', upstream: 'b3c588f010c34676436377ca0de6e614e4f2ac0db13bb13fdc859fecd9365f27' },
  'remotion-video-templates/templates/LogoIntro/LogoIntro.tsx': { file: '66732e9dbb9545bbf0173402ec2e5f9293ea1ff0edc5f5c2defa0def9c1aaedf' },
  'remotion-video-templates/templates/LowerThirds/styles.tsx': { file: 'f021d59fbaa974f22ccaba7002fce6d64d697329ab2f8da850cbb61fa553c51a', upstream: '605d717fb1fcb9b19b40b69027cce91714b0bdeed1ccb54d013bbbc99d2b58fa' },
  'rve-animated-text/AnimatedText.tsx': { file: '0253e034dcdb7cee8f85dcfd352b25d461651041e065ddb2ad14af0729bbf60b' }, // edited copy: grapheme units, re-pinned on purpose (slice final52)
  'rve-circular-progress/CircularProgress.tsx': { file: 'f80ba2d7cffc0308151fcd18bf915e9073660553980326afd323d89a3f4ccb34' },
  'rve-popping-text/PoppingText.tsx': { file: '764e5a8d88ab1b7434b77ed3a5c8cda351374766f17b7ec73ff15efa8cd6ddb6' }, // edited copy: grapheme units, re-pinned on purpose (slice final52)
  'rve-slide-text/SlideText.tsx': { file: '16a857cb4cc7ddce25e4277accbff51ca0a9e896362e648845d5f7d94679e668' },
  'starfield-warp/Starfield.tsx': { file: '44ad5c24e690d2e3cb4b6aba9a447e4424d096add6c7c94695c3416e3da8aa80', upstream: 'a77d1319855413f1c4fec4794d7ab9d714aba3de726ff8c418998da4ff049bf7' },
  'text-mask-reveal/TextMaskReveal.tsx': { file: '4c8544ea743fe59382b8b23099670ef9d96cad1eb298f69ee92244e743b437e6', upstream: 'bb8fbe64c4a39c339ffe92a7a269c8d3ee5c0bfec9c0139a409bf2c40ebd361a' },
}

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return listSourceFiles(path)
    return /\.(tsx?|jsx?)$/.test(name) ? [relative(UPSTREAM_DIR, path)] : []
  })
}

/** Everything after the closing `// ----` line of the provenance header. */
function upstreamBody(text: string): string {
  const lines = text.split('\n')
  const dashes = lines.flatMap((line, i) => (line.startsWith('// ----') ? [i] : []))
  return lines.slice(dashes[1] + 1).join('\n')
}

describe('frozen upstream sources', () => {
  it('pins every file under _upstream/ (no unlisted file, no listed file missing)', () => {
    expect(listSourceFiles(UPSTREAM_DIR).sort()).toEqual(Object.keys(FROZEN_UPSTREAM).sort())
  })

  for (const [path, pin] of Object.entries(FROZEN_UPSTREAM)) {
    it(`${path} is unmodified`, () => {
      const text = readFileSync(join(UPSTREAM_DIR, path), 'utf8')
      expect(sha256(text)).toBe(pin.file)
      if (pin.upstream) {
        expect(text).toContain('Upstream code is reproduced verbatim apart from this header comment.')
        expect(sha256(upstreamBody(text))).toBe(pin.upstream)
      }
    })
  }

  it('the frozen starfield carries the upstream 1–3.5 px core and no local deviation', () => {
    const text = readFileSync(join(UPSTREAM_DIR, 'starfield-warp/Starfield.tsx'), 'utf8')
    expect(text).toContain('sizeBase: 1 + seededRandom(i * 7 + 3) * 2.5,')
    expect(text).not.toMatch(/F2|deviation/i)
  })
})

describe('starfield-warp adapter (local thick-core customization)', () => {
  const props = { count: 60, starColor: '#29d3f2', baseColor: 'transparent', warpSpeed: 4 }

  it('with the upstream core range, the local renderer matches the frozen upstream frame for frame', () => {
    for (const frame of [0, 1, 37, 60, 99, 149]) {
      clock.frame = frame
      const upstream = renderToStaticMarkup(<Starfield {...props} label={undefined} />)
      const local = renderToStaticMarkup(
        <ThickCoreStarfield {...props} coreSize={UPSTREAM_STAR_CORE_SIZE} />,
      )
      expect(local).toBe(upstream)
    }
  })

  it('the adapter draws 3–7 px base cores — thicker than the upstream 1–3.5 px', () => {
    expect(EXPORT_STAR_CORE_SIZE).toEqual({ min: 3, range: 4 })
    expect(UPSTREAM_STAR_CORE_SIZE).toEqual({ min: 1, range: 2.5 })

    clock.frame = 60
    const heights = (html: string) =>
      [...html.matchAll(/height:([\d.]+)px/g)].map((m) => Number(m[1]))
    const upstream = heights(renderToStaticMarkup(<Starfield {...props} label={undefined} />))
    const local = heights(
      renderToStaticMarkup(<ThickCoreStarfield {...props} coreSize={EXPORT_STAR_CORE_SIZE} />),
    )
    expect(local).toHaveLength(60)
    expect(upstream).toHaveLength(60)
    // Same star, same position in the loop: every adapter core is strictly
    // thicker, and the field as a whole is well over twice as thick.
    local.forEach((h, i) => expect(h).toBeGreaterThan(upstream[i]))
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
    expect(sum(local) / sum(upstream)).toBeGreaterThan(2)
    // Size = sizeBase * (0.5 + 1.5 * dist/maxR), so a core is never under
    // 0.5 * 3 = 1.5 px and never over 2 * 7 = 14 px.
    for (const h of local) {
      expect(h).toBeGreaterThanOrEqual(1.5)
      expect(h).toBeLessThanOrEqual(14)
    }
  })

  it('the registered template renders the thick-core adapter with no demo label', () => {
    const template = starfieldWarpTemplate
    expect(template.id).toBe('starfield-warp')
    expect(template.component).toBe(StarfieldWarpDesign)
    clock.frame = 60
    const html = renderToStaticMarkup(
      React.createElement(StarfieldWarpDesign, {
        text: '',
        textSlots: {},
        colors: { primary: '#29d3f2', accent: '#28c98b', text: '#29d3f2', backgroundDim: 0.18 },
        media: { logo: null, product: null, service: null },
        box: { leftPx: 0, topPx: 0, widthPx: 1920, heightPx: 1080 },
        width: 1920,
        height: 1080,
        frame: 60,
        fps: 30,
        opacity: 1,
        color: '#fff',
      } as unknown as React.ComponentProps<typeof StarfieldWarpDesign>),
    )
    expect(html).not.toContain('BACKGROUND')
    expect(html.match(/linear-gradient\(90deg, transparent, #29d3f2\)/g)).toHaveLength(60)
    expect(template.capabilities.notes).toMatch(/Local adapter customization/)
  })
})
