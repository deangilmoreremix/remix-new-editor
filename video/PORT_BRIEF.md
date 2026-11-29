# Port brief: shot cards -> real smartvid.app captures

You are porting ONE (or a few) video-shotcraft shot cards into the Remotion project at
`/home/user/remix-new-editor/video/project` (Remotion 4, 30 fps, 1920x1080 unless told otherwise).
Skill folder (read-only reference): `SK=/root/.claude/plugins/synced/4524cafa-7aa3-4f61-9feb-d5669726d085_83d3a5f1-5e71-4053-994b-0fac22621c2b/74655670-1540-4e3d-8509-c2f446898c2c`

## Non-negotiable rules (from the skill, SKILL.md "core ideas" and pipeline.md stage 5)
1. Read the card in full: `$SK/references/shots/<category>/<card>.md`. Then read the exact demo source named in its
   "参考实现" section under `$SK/demos/`. The demo is the tuned truth (easings, timings, hold budgets, how known pitfalls are avoided).
   Keep every parameter the card marks as tuned / "已知坑" / "命门" / "硬底线". Do not write the effect from the card name alone.
2. Adapt only the SURFACE: replace the demo's placeholder UI with REAL captures of smartvid.app, skin to the product
   (bg `#05070b`, lime `#d9ff00`, Inter 900 via `BRAND` in `src/sc/beat.ts`, rounded cards, lime neon outline). No paper/amber look.
3. The frames must show OUR APPLICATION: only use the page textures listed below (and the typing/picker recordings where stated).
   Never fake an app screen, never use the demo's `Fixtures`/fake UI as content, never invent results or generated media.
4. No invented copy. Allowed on-screen text only: `smartvid.app`, "Every creative tool, one place.", studio/feature names that already appear in the captures,
   "Edit. Animate. Finish.", "From idea to timeline." If the demo has caption text, drop it or use an allowed string.
5. Claims: textures already have every count/claim string baked out (do not use `*-raw.png`). Never render a model/tool/agent count, price, "free" or "open source".
   The recordings `public/cap/s01-typing.mp4`, `s03-picker.mp4`, `s04-typing.mp4` show full pages incl. claim text: only show them cropped to
   the composer/prompt row (Video Studio composer is page rect x100-1888 y360-550), never the banner subtitle or the gallery.
6. Deterministic: no `Math.random`, `Date.now`, `new Date()`. Seeded PRNG only (mulberry32).
7. Timing is in beats. `import { beatF, BEAT_INT, FPS, BRAND } from '../beat'` (one beat = 14.757 frames at 121.978 BPM). Shot duration comes from a prop
   `D` (frames). Where the demo's tuned timeline is in frames, keep those frames, then stretch only the final hold/rest to fill `D`.
   Respect the hold budgets: wordmark still >= 30 frames, batch effect ends with >= 15 frames still.
8. Sharp text under zoom: use the 2x page textures, `PageCam2D` (layout-level CSS `zoom`) and, for protagonists, 4x slices if you need them
   (capture script in `scripts/`). Never blur text to hide problems.
9. Do not edit any file outside your own files (listed in your assignment). Do not edit `src/Root.tsx`, `src/sc/Hero.tsx`, shared helpers or other agents' files.
   You may import from the shared helpers.

## Shared helpers (read them first)
- `src/sc/beat.ts` constants; `src/sc/Motion.tsx` (E easings, seg, lerp, rand, useT, DesignStage); `src/sc/PageCam2D.tsx` (2.5D page camera, copied from demos);
- `src/sc/Slice.tsx`: `PageTexture` (whole page texture) and `Slice` (a rect cut from a page texture); `pageH(page)`.
- `src/live-layout.json`: per page `{ pageH, els: [{tag,id,alt,x,y,w,h}] }` element rects in page CSS px (capture of the live app). Pages: video, image, cinema, director, storyboard, edit,
  character, influencer, avatar, lipsync, ai-vfx, effects, workbench, video-agent, community, templates, apps. (`templates` and `apps` also have `cards`, plus `hero`, `bento`.)
- Textures: `public/textures/live/<page>-full.png` (2x, width 3840). Page heights: see `pageH`. Most are 2400 tall (inner-scroll pages capped at 2400).
- Reusable library copies in `$SK/assets/lib/` (PageCam, ClipCard, FlatPanel, VerticalTicker, helpers): copy into your own file if you need them, do not import the skill folder.
- SFX are chosen later by the lead; you may export a `*_SFX_HINTS` array of `{ at: <frame in shot>, kind: 'whoosh'|'impact'|'riser'|'sparkle'|'pop'|'click', note }`.

## Deliver
1. Your component file(s) under `src/sc/shots/` exporting `React.FC<{ D: number }>` and a `*_BEATS` constant (recommended duration in beats, 1 beat = `beatF(1)` frames).
2. A private dev entry so you can render stills without touching `Root.tsx`:
   `src/dev/<name>/index.ts` (registerRoot) + `Root.tsx` registering a `<Composition id="<Name>" ... durationInFrames={beatF(<BEATS>)} />`.
3. Verify with stills (one at a time, the machine has ONE cpu core):
   `cd /home/user/remix-new-editor/video/project && npx remotion still src/dev/<name>/index.ts <Name> ../qa3/<name>-f<N>.png --frame=<N> --image-format=png`
   Render at least three frames (entry, action peak, settled end), LOOK at each image (Read tool) for composition, cut-off UI, soft text, blank areas,
   visible count text, wrong copy. Fix and re-render until clean. Also run `npx tsc --noEmit -p .` (must pass).
4. Report back (short): files written, recommended beats, the demo + card you followed, what you changed vs the demo and why, which tuned parameters you kept,
   frames you checked, and any remaining risk. Do not claim anything you did not check.
