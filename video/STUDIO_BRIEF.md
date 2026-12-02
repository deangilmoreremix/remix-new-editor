# Studio reel brief: one 45-60 s "full process" reel per landing studio

You build ONE reel for ONE studio in the Remotion project at `/home/user/remix-new-editor/video/project` (Remotion 4, 1920x1080, 30 fps).
Skill folder (read-only): `SK=/root/.claude/plugins/synced/4524cafa-7aa3-4f61-9feb-d5669726d085_83d3a5f1-5e71-4053-994b-0fac22621c2b/74655670-1540-4e3d-8509-c2f446898c2c`

## What the reel is
The viewer follows the whole process of using the studio, start to finish: open the studio, work through each step (one step per chapter, in order), see the finished result, then a short close. Each chapter shows one of the studio's REAL annotated app screenshots (lime highlight = the control being used) with a step label ("3  Motion and style"). The result chapter shows the 5 s AI-made result clips next to or over the final result screenshot.

## Hard rules
1. **Use the full skill, per card.** Read each assigned card in full (`$SK/references/shots/<category>/<card>.md`) AND its demo source named in "参考实现" under `$SK/demos/`. The demo is the tuned truth. Keep every tuned parameter, 命门/已知坑/硬底线 value, easing and hold budget. Adapt only the SURFACE (replace the demo placeholder with our real screenshots; skin: bg `#05070b`, lime `#d9ff00`, Inter 900, rounded corners, lime neon outline; `BRAND` in `src/sc/beat.ts`). Do not write an effect from the card name alone. Also read `$SK/SKILL.md` core ideas and `$SK/references/pipeline.md` stage 5 once.
2. **Each reel must look different from every other studio's.** You are assigned exact recipes below; use ALL of them, and ONLY those (plus plain cross-fades/cuts on beats). Do not use cards assigned to another studio. Each card is the protagonist of its chapters: do not reduce it to a generic zoom.
3. **Real frames only.** Visuals = the masked screenshots `public/studio/<id>/<file>.png` (2880x1800 texture, draw at 1440x900 CSS px via `GuideImg`) and the result clips `public/results/<name>.mp4` (`ResultClip`). Never fake an app screen, never redraw UI, never retype text onto a screenshot, never use `*-raw` or live-page textures. Cropping, slicing, tilting, tiling and re-compositing screenshots is the point of the recipes. Do not scale a screenshot above about 1.5x (texture is 2x of 1440, so up to ~1.9x of CSS size stays sharp; use CSS `zoom`/layout-level scale, not blurry transform scale, for protagonists).
4. **Claims.** The screenshots are already masked. Never show a model name, model/agent/tool/template count, price, "free" or "open source". If you ever see one in a still, STOP using that frame/crop and tell the lead the file name.
5. **Copy.** Only on-screen text: the studio name, the step labels from `src/sc/studio/data.ts` (`STUDIOS`), step numbers, "Result", `smartvid.app`, "Every creative tool, one place.". Recipes that need words (title cards) use those strings. No invented copy.
6. **Beats.** `import { beatF, BEAT_INT, FPS, BRAND } from '../../beat'`. 1 beat = 14.757 frames (121.978 BPM); every cut lands on a whole beat. Total length 92-122 beats (45-60 s). Suggested: open 6-8 beats, one chapter per step image 8-10 beats (every step in `STUDIOS[...].steps` appears, in order), result 12-16 beats (both result clips), close 8 beats. Keep tuned timelines in frames, then stretch only the final hold to fill the shot. Hold budgets: wordmark >= 30 frames still; batch effects end >= 15 frames still.
7. **Deterministic.** No `Math.random`, `Date.now`, `new Date()`; seeded PRNG only.
8. **Audio.** Use the shared shell `StudioFilm` (src/sc/studio/StudioFilm.tsx): export `StudioItem[]` with optional `sfx` pins (shot-local frames) from the bundled files in `public/sfx/` only (air-woosh-quick, click-camera, hit-weak, impact-cine-big, keyboard, riser-cine, sparkle-touch, sparkle, sweep-fast, sweep-short, swoosh-quick, transition-snap, transition-soft). Sparse: BGM carries the beat. Never edit StudioFilm, beat.ts, data.ts, Root.tsx or other agents' files.
9. Shared helpers you may import: `src/sc/Motion.tsx` (E easings, seg, lerp, rand, useT, DesignStage), `src/sc/PageCam2D.tsx`, `src/sc/Slice.tsx` (works on the live textures only; for guide screenshots use `GuideImg` and slice by CSS clip/offset), `src/sc/studio/StudioFilm.tsx` (`GuideImg`, `ResultClip`, `StepPill`). Existing ported shots in `src/sc/shots/*.tsx` are references for how a card was ported before; they are NOT reusable content (their surface is the live page textures) - re-port from the card + demo for your own surface, and copy helpers you need into your own file.

## Deliver
1. `src/sc/studio/reels/<Id>Reel.tsx` (you may split into more files in `src/sc/studio/reels/<id>/`) exporting `<ID>_ITEMS: StudioItem[]` and `<ID>_BEATS` (sum of beats).
2. A private dev entry: `src/dev/<id>-reel/index.ts` (registerRoot) + `Root.tsx` registering `<Composition id="<Id>Reel" component={...<StudioFilm items={<ID>_ITEMS} bgm />} durationInFrames={studioFrames(<ID>_ITEMS)} fps={30} width={1920} height={1080} />`.
3. Verify with stills, ONE AT A TIME (the machine has ONE cpu core and other agents share it):
   `cd /home/user/remix-new-editor/video/project && npx remotion still src/dev/<id>-reel/index.ts <Id>Reel ../qa4/<id>-f<N>.png --frame=<N> --image-format=png`
   Render at least 2 frames per chapter (entry + settled) plus the result and the close. LOOK at each (Read tool): cut-off UI, soft text, blank areas, visible model names/counts, wrong labels, a step screenshot missing, wrong order. Fix and re-render until clean. Then `npx tsc --noEmit -p .` must pass. Do NOT run full renders (the lead renders serially).
4. Report (short): files, total beats, for each chapter: step image, card, what you kept from the demo, what you changed and why, frames checked, remaining risks. Do not claim anything you did not check.
5. Do not commit or push; the lead commits.

## Recipe assignments (all unique across studios)
| id | name | open | process chapters (assign in this order to the steps; reuse a card for a second step only if you have more steps than cards) | result | close |
|---|---|---|---|---|---|
| video | Video Studio | crane-rise-reveal | steep-tilt-glide, cursor-flyover, depth-layer-moves | spotlight-sweep-moves | logo-shrink-wordmark-lockup |
| image | Image Studio | brand-ink-open | runway-ground-skim, card-stack, page-turn-transitions | card-flip-reveal | white-flash-logo-simplify-cut |
| cinema | Cinema Studio | dataviz-landscape-open | crash-zoom-punch, overhead-camera-moves, tension-camera-moves | speed-ramp-freeze | grain-dissolve |
| director | Director | orbit-ring-title-open | fui-hud-moves, scanline-annotate-focus, terminal-3d | scan-bracket-sweep | neon-triple-marquee |
| storyboard | Storyboard | stroke-segment-build | timeline-travel, list-reveal, panel-grid-moves | montage-rhythm-moves | ui-strip-away-outro |
| edit | Edit Studio | magician-card-flourish | before-after-slider-scrub, mosaic-reframe, smear-multiples | cloner-depth-echo | edit-hook-moves |
| character | Character Studio | icon-field-colorize | avatar-bracket-carousel, avatar-grid-radial-build-colorize, floating-glossy-label-pills | beat-cut-moves | brand-frame-snap |
| influencer | AI Influencer | text-as-mask | deck-deal-flyin, chip-grid-single-select-blackout, doc-park-left-pill-deal | product-card-progressive-assemble | ui-to-brand-morph |
| avatar | Avatar Studio | fracture | quad-split-parallel-scenes, bubble-swarm-takeover, voice-waveform-live | circle-match-iris | outro-group-photo-launch |
| lipsync | Lip Sync Studio | split-flap-title | glass-pill-dictation-typing, ai-stream-response, radial-ripple-phone-chips | spectrum-morph-ui | line-carry-transition |
| aivfx | AI VFX | aurora-bloom-bg-flip | light-play-moves, particle-celebrate-hits, glow-flyline-moves | impact-feedback | slam-entrance-moves |
| effects | Effects Studio | glitch-cycle | riso-print-hits, line-boil, print-texture-transitions | tear-streak-transitions | cel-flash-stomp |
| workbench | Workbench | document-typewriter-reveal | canvas-materialize-moves, collab-cursor-moves, row-embed | autolayout-gap-dial | gradient-transition |
| templates | Templates | pill-chip-slot-cycle-handled | carousel-3d, cube-navigation, wall-reveal-moves | card-flock-tumble | neon-frame-orbit-drop |
| videoagent | Video Agent | letterspace-materialize | command-palette-summon, input-trigger-moves, type-and-filter | hashtag-to-pill-materialize | marker-underline-title |

Card category folders: camera, data, effects, interaction, opening, outro, rhythm, transition, typography, ui-entrance (find the card with `ls $SK/references/shots/*/<card>.md`). If a recipe truly cannot work on screenshots (e.g. it needs content that does not exist) say so in your report and use the closest card from the same category that no other studio is assigned; never silently drop it.
