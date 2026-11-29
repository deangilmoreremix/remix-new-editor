# Design spec (free-creation pipeline, stages 0-3)

Mode: **autonomous free creation** (`references/pipeline.md`), chosen by the user. Ink Press is not used. Skill: video-shotcraft plugin copy (157 cards). Source of truth for frames: real captures of the live app (smartvid.app), signed out.

## Stage 0 - Product brief and decision table
| Item | Decision | Evidence |
|---|---|---|
| Product | smartvid.app, an AI creative studio: video, image, cinema, storyboard, edit tools, character/influencer, avatar and lip sync, effects, templates, Workbench timeline editor, Video Agent | live site, `ALL_APPS`, captures |
| Audience / use | creators and agencies on the landing page; autoplay muted loops | user brief |
| Deliverables | A hero loop 15-20s 16:9; B feature reel 45-60s 16:9; C per-feature clips 6-10s; D social 20s 9:16 | user brief |
| Claims | no model/tool/agent counts, prices, "free", "open source" anywhere on screen or in copy until the user confirms | user brief; audit found these strings in the live UI |
| Data | public demo UI only, signed out; every count string masked; nothing generated is shown or implied | no keys or login available |
| Copy allowed | `smartvid.app`, "Every creative tool, one place." (site's own line), studio names, "Edit. Animate. Finish.", "From idea to timeline." | approved storyboard |
| Audio | bundled BGM + bundled SFX only; with-BGM and no-BGM renders | user brief |
| Music | `house-vibez.mp3`, fitted grid 121.978 BPM, beat 0 at 7.9379 s, kick 1.63x stronger on-beat than off-beat, 0 drift (`analysis/grid_drift.json`). The 98% match gate is not met literally (82% of beats have a kick; intro and breakdowns have none) | `analysis/` |

## Stage 1 - Visual direction
Three text directions were considered:
1. **Dark studio, lime** (chosen): near-black `#05070b`, lime `#d9ff00`, Inter 900, rounded cards, lime neon outline. Evidence: computed styles of the live app (`--primary:#d9ff00`, `--bg:#05070b`, Inter, weight 900, lime outlined buttons).
2. Neon HUD cyan: rejected, it invents a colour the product does not have.
3. Premium minimal hairlines: rejected, too quiet for a creator tool with imagery-heavy UI.

Styleframes: `video/styleframes/styleframe-{a,b,c}.png` (open, product frame, lockup). Direction approved by inspection.

**Motion tokens** (energy axis high, tone axis lively, preset "bold/energetic" nudged toward restrained): main duration ~18f, entrance `bezier(0.16,1,0.3,1)`, overshoot 1.12 only where something lands (y1 > 1), squash <= 0.1, holds: wordmark >= 30f, batch effects end with >= 15f still, hero action >= 3s. One motion voice across entrances, transitions and holds.

## Stage 2 - Feature to card mapping (all different from the previous attempt)
Each technique is the protagonist once. Cards were chosen from `references/shots/*` frontmatter; demo sources are in `demos/`.
| Feature | Card (primary) | Why | Needs |
|---|---|---|---|
| Brand open | letterspace-materialize | quiet, premium wordmark with a still hold | none |
| Hero product | neon-frame-orbit-drop | one-page grand entrance, dark neon, matches the lime outline | page texture, ClipCard of the real typing recording |
| App breadth | page-waterfall-wall | "many pages, volume", loops | page textures |
| Hero finale | outro-group-photo-launch | multi-feature "family photo" then wordmark slam (riser, impact, sparkle) | element slices |
| Image Studio | runway-ground-skim | content lands onto the interface | Image page texture |
| Cinema + Director | graze-face-tour | UI flown as terrain, feature zones in turn | Cinema, Director textures |
| Storyboard | steep-tilt-glide | long page glide | Storyboard texture |
| Edit tools | before-after-slider-scrub | the product's own before/after tiles split into two layers | 4x slices of Edit tiles |
| Character / Influencer | avatar-bracket-carousel | one slot, many roles | portrait slices |
| Avatar / Lip Sync | quad-split-parallel-scenes | parallel streams | four page textures |
| AI-VFX / Effects | light-play-moves | light as brush over the effect wall | VFX, Effects textures |
| Workbench | canvas-materialize-moves | results land on a canvas/timeline | Workbench texture |
| Templates | carousel-3d | looping tile ring | template tile slices |
| Video Agent | command-palette-summon | whole product in one input box | Video Agent texture |
| Breathing cards | blur-slide, marker-underline-title | quiet reveal / one-word emphasis | none |
| Reel close | ui-to-brand-morph | "the UI you use is the brand" | UI element slices |
| Social | neon-frame-orbit-drop (v), before-after-slider-scrub, quad-split (2-up), fui-hud-moves, white-flash-logo-simplify-cut | per brief shots 1, 7, 9, 6 | vertical textures |
Dropped vs the brief's suggestions: picker-carousel (no open picker capture), type-and-filter / research-card-stack (need results), collab-cursor (static demo), glass-pill-dictation (Chat/Assist has no capture), card-stack (duplicates carousel-3d), deck-deal-flyin (needs a feed of results).

## Stage 3 - Storyboard (beats at 121.978 BPM; 1 beat = 14.76f; every cut is whole beats)
**A. Hero loop, 36 beats = 17.7s, 16:9**
| # | Beats | Card | Content |
|---|---|---|---|
| A1 | 0-7 | letterspace-materialize | `smartvid.app`, quiet, still hold |
| A2 | 7-16 | neon-frame-orbit-drop | Video Studio page lands in a lime frame; typing recording plays inside |
| A3 | 16-26 | page-waterfall-wall | studio pages cascade |
| A4 | 26-36 | outro-group-photo-launch | studio cards assemble, wordmark slam, hold >= 1s, fade for loop |
BGM from music beat 48 (high-energy bars).

**B. Feature reel, 113 beats = 55.6s, 16:9**: Image(8) Cinema/Director(10) Storyboard(8) title "Edit. Animate. Finish."(6) Edit(10) Character/Influencer(10) Avatar/Lip Sync(6) VFX/Effects(10) title "From idea to timeline."(6) Workbench(10) Templates(10) Video Agent(9) close(10). BGM from beat 0 so the low intro carries the quiet opening and the drop lands on the feature climb.

**C. Clips, 14 beats (6.9s) each**: one per usable feature, same card as in B. **D. Social 9:16, 40 beats = 19.7s**: orbit-drop, slider-scrub, 2-up quad, hud call-out, simplify-cut lockup.

Hold/rest budget: wordmark holds >= 30f; hero lap >= 3s; batch endings >= 15f.

## Stage 4 - capture plan (before any scene code)
Per the skill: full-page 2x textures, element slices (4x for protagonists), `layout.json`. Pages: video, image, cinema, director, storyboard, edit, character, influencer, avatar, lipsync, ai-vfx, effects, workbench, templates, video-agent. Every captured page must carry real content, and every count string is masked in code.
