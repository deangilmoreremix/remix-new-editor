# Final report: product videos for the smartvid.app landing page (full video-shotcraft pipeline)

Mode: autonomous free creation (references/pipeline.md stages 0-7), plugin skill `video-shotcraft:video-shotcraft` (157 cards). Every frame is a real capture of the live app, signed out. No generated results are shown (no login or provider keys were available).

## Deliverables (video/out/)
| File | Duration | Size (px) | Weight | Audio |
|---|---|---|---|---|
| c01-video.mp4 | 6.9s | 1920x1080 | 1.07 MB | silent |
| c02-apps.mp4 | 6.9s | 1920x1080 | 1.89 MB | silent |
| c04-image.mp4 | 6.0s | 1920x1080 | 1.52 MB | silent |
| c05-cinema-director.mp4 | 6.9s | 1920x1080 | 1.17 MB | silent |
| c07-edit.mp4 | 6.9s | 1920x1080 | 0.49 MB | silent |
| c08-character-influencer.mp4 | 6.9s | 1920x1080 | 0.36 MB | silent |
| c09-avatar-lipsync.mp4 | 6.0s | 1920x1080 | 0.45 MB | silent |
| c10-vfx-effects.mp4 | 7.4s | 1920x1080 | 1.26 MB | silent |
| c11-workbench.mp4 | 6.9s | 1920x1080 | 0.41 MB | silent |
| c12-templates.mp4 | 6.9s | 1920x1080 | 2.56 MB | silent |
| c13-video-agent.mp4 | 6.5s | 1920x1080 | 0.18 MB | silent |
| feature-reel-nobgm.mp4 | 52.2s | 1920x1080 | 10.99 MB | yes |
| feature-reel.mp4 | 52.2s | 1920x1080 | 11.21 MB | yes |
| hero-loop-nobgm.mp4 | 18.8s | 1920x1080 | 6.47 MB | yes |
| hero-loop.mp4 | 18.8s | 1920x1080 | 6.58 MB | yes |
| social-9x16-nobgm.mp4 | 21.8s | 1080x1920 | 2.38 MB | yes |
| social-9x16.mp4 | 21.8s | 1080x1920 | 2.66 MB | yes |
| hero-loop.webm | 18.8s | 1920x1080 | 3.64 MB | silent |

Posters (webp) sit next to each mp4 (hero-loop, feature-reel, social-9x16 and each clip). `-nobgm` versions keep the SFX and drop the music. Clips are silent for muted autoplay.

## Cards used (each ported from its demo source; see REVIEW_MAP.md)
Hero: letterspace-materialize, neon-frame-orbit-drop, page-waterfall-wall, outro-group-photo-launch.
Reel: runway-ground-skim, graze-face-tour, blur-slide, before-after-slider-scrub, avatar-bracket-carousel, quad-split-parallel-scenes, light-play-moves, marker-underline-title, canvas-materialize-moves, carousel-3d, command-palette-summon, ui-to-brand-morph.
Social: the hero/edit/avatar/VFX shots full-width in a vertical frame plus logo-shrink-wordmark-lockup.

## Process evidence
- Design spec, styleframes, capture plan: DESIGN_SPEC.md, styleframes/. Page captures at 2x with claim text baked out and OCR-verified (project/scripts/bake-masks.py).
- Music: house-vibez, fitted 121.978 BPM grid (analysis/). Every cut is a whole beat; the render back-test found a 58.8 ms output-audio offset, applied as one constant. Reel residual after correction: -11.6 ms (0.35 frame).
- Independent review: REVIEW_REPORT.md (fresh-context reviewer, hero "ship after fixes", reel "rework (partial)"). Fixes applied afterwards: seamless fill of the count lines (no black bars), hero loop now seamless (first and last frame both background), wordmark hold lengthened, kicker restored to the approved line, CSS zoom instead of transform scale, crisp 4x portraits, SFX durations and gains, the empty Storyboard shot and the empty Director player removed.
- Claims scan: OCR at 2 fps on every shipped file. Only known false positives remain (the Generate button and portrait photos misread as "$48").

## Things you need to decide or review
1. **Model names on screen.** Not counts, but visible: "GPT-6.1 Sol (Low Reasoning)" in the Video Agent shot, "Seedance Lite", "Nano Banana", "LTX LipSync", "Flux PuLID". Tell me whether they stay.
2. **Edit slider.** The slider handle and wipe are a motion device. The app's Edit tiles are static before/after splits (the shot uses the tiles' real images).
3. **Storyboard** is not in the reel or clips: the real page is an empty form until you generate. No Backlot, Chat/Assist, Agency, Library, Stock, Dubbing or Community shots, for lack of usable captures.
4. **Weak shots** (honest): Avatar/Lip Sync quad (real pages are mostly empty forms), Character/Influencer (small portraits on black), Cinema/Director (dark pages).
5. **Skipped from the skill:** the Workbench manifest (`src/workbench.ts`) and `npm run parity`, so the delivered videos are not yet openable in the skill's motion workbench; the Jianying export; the Freesound SFX search (bundled SFX only, as you required).
6. **Max file size** was never given: largest file is the reel at 11.2 MB.
7. **Landing page.** These are not on the site. Live landing clips from PR #232 exist, and PR #301 (open) swaps five of them. Say whether these should replace the live set.
