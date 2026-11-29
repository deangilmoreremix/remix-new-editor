# SmartVideo promo: design spec (V1 hero, V2 feature reel, V3 engine clips, V4 social cut, V5 guided tour)

Mode: autonomous free creation (video-shotcraft `references/pipeline.md`). Project: `./promo` (Remotion 4.0.484, 30 fps). Storyboards and honesty records:
`V1-STORYBOARD.md`, `V2-STORYBOARD.md`, `V3-STORYBOARD.md`; independent reviews: `REVIEW-V1.md` .. `REVIEW-V5.md`; audio records: `CREDITS.md`; packaging: `portable-manifest.json`.

## Deliverables
| id | size | length | picture source | composition / files |
|---|---|---|---|---|
| V1 hero | 1920x1080 | 27.6 s | real app captures, shot-card moves | `V1Hero`, `src/V1Hero.tsx`, `src/timeline.ts` |
| V2 feature reel | 1920x1080 | 53.2 s | real captures + one seeded Backlot shot | `V2Feature`, `src/V2Feature.tsx`, `src/timeline2.ts` |
| V3 six engine clips | 1920x1080 | 6.4 s each | real captures (Localize = real Lip Sync recording) | `V3-<engine>`, `src/V3Clips.tsx`, `src/timeline3.ts` |
| V4 social cut | 1080x1920 (own Composition) | 19.7 s | windows of real screen recordings, re-framed | `V4Social`, `src/V4Social.tsx` |
| V5 guided tour | 1920x1080 | about 6.4 min | real screen recordings of 14 studios | `V5Tour`, `src/V5Tour.tsx`, `scripts/record-tour.mjs`, `scripts/tour-steps.mjs` |
Each has a with-music and a no-music (SFX kept) render plus a poster. No-music renders use `--props=props-nobgm*.json`.

## Stage 0 findings (no code fix needed, so no fix commits)
- Director `escapeHtml is not defined`: not reproducible on current develop. `src/components/DirectorPage.js:9` imports `escapeHtml` from `../lib/security.js`; used at lines 586 and 879.
- `LANDING_THUMBNAIL_AUDIT.md` is stale: `public/thumbnails/studios/lipsync.webp`, `studios/render.webp`, `pages/templates.webp.png` all exist.

## Design tokens (source: `tailwind.config.js`, `index.html`; `src/lib/tokens.tsx`)
- Background `#050505` (app-bg), panel `#0a0a0a`, card `#141414`; accent `#d9ff00`; secondary text `#a1a1aa`. Font Inter 400-900. Radii 16/24/32.
- Logo: the in-app header mark (white rounded square, black layers glyph; `src/components/Header.js`), rebuilt as `AppMark` in `src/lib/tokens.tsx`.
- The videos show the app, so they use the app palette (lime on black), not the landing page's cyan.

## Claims check (every on-screen claim and the file it comes from)
- Counts: none shown. "601 model entries" is verified from `src/lib/models.js` but unused; "33 apps" is NOT verified (hero says 34, hub shows 28 cards) and is never shown. App count badges are hidden in every capture and recording by the HIDE script (`scripts/capture.mjs`, `scripts/record-tour.mjs`).
- No prices, no "free", no "open source". The app's own text "OPEN SOURCE" appears inside a gallery thumbnail (Video Studio example gallery); V5 frames that include the gallery show it in the app's own art. Known, listed in `REVIEW-V5.md`.
- V3 engine names and one-line descriptions (Create, Enhance, Produce, Automate, Scale) are the landing card strings from `src/components/landing/sections/SixEnginesSection.jsx`.
- V3 Localize: the card text "Adapt content for global audiences" is NOT used. Dubbing is "Coming soon" in the app (route `/advanced-dubbing`, checked by screenshot), so no video claims localization. The clip is relabelled "Lip Sync / Animate portraits or sync lips to audio" (hub description in `src/components/AppsHub.js`) and shows a real recording of the Lip Sync studio (prompt typing, model list, resolution).
- V5 captions describe what the recorded UI does (opening menus, typing, picking presets); each studio ends by hovering Generate, which is never pressed. The title card says "Nothing is generated here."
- V4 repeats "Real app walkthrough. Nothing is generated."; no result is shown.
- App text visible in recordings that is not ours to claim: "Video generation takes 1-3 minutes" (Video Studio tips), "Ask SmartVideo" button, "Seedance" model names.

## Seeded / sample media (frames that are not a live result)
- V1: the example clip in the prompt shot is the app sample clip (`public/sample-tower.mp4`, gitignored), labelled as an example in frame; nothing is a live generation.
- V2: the Backlot shot shows a fictional project "The Last Lighthouse", run in the local Backlot tool (`python -m backlot`, `scripts/capture-backlot.mjs`), built by a scratch driver adapted from `scripts/backlot_simulate_run.py`. It is labelled as a sample project.
- V3: no seeded media. V3 Scale shows the app's own Cinema template preview images, chip "TEMPLATE PREVIEWS".
- V4/V5: none. Typing and clicks are real input events on the real UI (V5/V4); in V1-V3 the typing/click reveals are simulated from real captures and nothing is submitted.
- Image rights: stock images, faces and template previews inside the app have unrecorded provenance.

## Capture and recording
- Captures (V1-V3): `scripts/capture.mjs` with `?dev` auth bypass, `sessionStorage setup_popup_shown=1`, puppeteer-core + preinstalled Chromium, layout in `src/live-layout.json`.
- Recordings (V4/V5): `scripts/record-tour.mjs`, Playwright screen recording at 1920x1080, injected cursor + click ripple, walkthrough scripts in `scripts/tour-steps.mjs`, timing in `public/tour/*.json` (merged to `src/tour-data.json`). A DANGER regex refuses to click Generate/Create/Delete/Publish/Upload/Download/Export/Apply/Connect etc. Studios use `pace` 0.55 to 1.6 (slow ones are longer so they can be followed).

## Shot cards used (header of each `src/shots/*.tsx` lists what was kept and changed against the demo)
brand-ink-open, type-and-filter, wall-reveal-moves (bento-light-up), cursor-flyover, depth-layer-moves, crash-zoom-punch, tilt-reveal, timeline-travel, deck-deal-flyin, quad-split-parallel-scenes, carousel-3d, logo-shrink-wordmark-lockup.
V5/V4 use brand-ink-open (V5 open), logo-shrink-wordmark-lockup (V5 lockup), and a crash-zoom-punch exit on every cut. The studio demo segments themselves are screen recordings, not shot cards (a deliberate choice: the brief was to show how the studios work).

## Music and SFX
- BGM: house-vibez, "House Vibez" by Lily J, Mixkit Stock Music Free License (record in the skill's `assets/audio/ATTRIBUTION.md`; not independently re-checked). 122.00 BPM, first beat `SOURCE_BEAT0 = 7.9356 s`, max grid residual 15.6 ms, kick coverage 87.6 % (the 98 % gate was not met by my simple metric; grid used for regular cuts, sparse hits pinned to measured transients). `bgm-tech-house.mp3` rejected: source untraceable. The track is 111 s; V5 loops it every 210 beats (beat aligned).
- SFX: only the files bundled with the skill (Freesound is blocked here; `sfx-source.py` not run). Untraceable licence records: keyboard.mp3, riser-cine.mp3, sparkle.mp3, whoosh-big.mp3 ("legacy record says Mixkit; original entry cannot be traced"). Verify or replace before publishing. Full table in `CREDITS.md`.
- Sync: measured output audio delay +1.28 f (`OUTPUT_AUDIO_OFFSET_F`); `analysis/verify_sync.py` cross-correlates SFX in the renders. Cuts are `beatF(n)` of the grid. No person has listened to any audio.

## Open items
See `REVIEW-V*.md` for each video. Not done by design: V4/V5 SFX are placed from recorded event times with the same offset compensation but not cross-correlated in the render (listed as unverified in `REVIEW-V5.md`).
