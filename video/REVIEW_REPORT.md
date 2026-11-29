# Independent final review: hero-loop and feature-reel (out3)

Reviewer worked from the rendered files only (no producer rationale). Evidence is in `/home/user/remix-new-editor/video/qa_review/` (frames `H<shot>_f<n>.png` hero, `R<shot>_f<n>.png` reel, contact sheets `S_*.png`/`SR_*.png`, crops `crop_*.png`, `c*.png`, OCR sample `ocr/` + `ocr_all.txt`). Frame numbers are 0-based, 30 fps.

## Method and limits
- Frames: entry / quarter / two-thirds / end-4 / end for every shot in REVIEW_MAP, plus seam frames (1255/1256, 399/400, 252/253 etc.). 20 hero + 65 reel stills, 280 OCR samples (every 8th frame, both films, no-BGM masters), full-size crops for sharpness and mask patches.
- Cut detection: per-frame mean-abs-diff on a 192x108 gray decode (`reel_d.npy`, `hero_d.npy`).
- Audio: `volumedetect`/`astats`, WAV decode, BGM isolated as (with-BGM minus no-BGM) residual for kick timing, per-second RMS of the no-BGM masters, source SFX peak levels.
- Gallery reference clips: NOT available locally (`$SK/gallery/media` only holds `poster`). Shot fidelity is judged against card text + demo TSX + implementation headers, not against reference footage. Per final-review.md this is "cannot verify" for pixel-level motion fidelity (S3), so S3 below is code-based.
- `analysis/*.json` live at `video/project/analysis/` (not `video/analysis/`). `grid_drift.json` read; `beat_data.json` not re-derived. Note: frame md5 of with/without-BGM video streams differ (separate encodes) but PSNR is 44.8-62 dB, i.e. same timeline.
- OCR cannot read tiny perspective text reliably. "No claim strings" is "none found by OCR + eye on every sheet", not a proof.

## Checklist

### P - Product
| # | Result | Evidence |
|---|---|---|
| P1 product + selling point clear | PASS (hero), PASS-weak (reel) | Hero: wordmark -> real Video Studio -> page wall -> studio cards (H1..H4 sheets). Reel names 10 features by label chip. The one-liner "Every creative tool, one place." appears only once, in the hero, at 26 px (see Q11), so it barely lands. |
| P2 attention on confirmed feature priorities | PASS | Reel order follows DESIGN_SPEC mapping 1:1. |
| P3 no unconfirmed/misleading claims | **FAIL** | Third-party model names on screen: "Seedance Lite" (hero H2 f141-f248, H3 wall; reel f121-f266), "Nano Banana" (reel f41-f119, `R01_f119.png`), "GPT-6.1 Sol (Low Reasoning)" large and centred for the whole Video Agent shot (f1405-f1536, `crop_pair1.png`, `SR_12.png`), "LTX LipSync" and "Flux PuLID" chips (reel f857, `R07_f857.png`). These are not counts, but they are unconfirmed product/partner claims and a specific model/version string. Spec rule (b) literally bans counts only; the "Claims" row bans model claims "until the user confirms". Needs a decision. Also: Edit shot invents an interactive before/after slider the live UI does not have (see D3). |
| P4 decision table -> execution | PASS | Cards in REVIEW_MAP all present (see S1). |

### F - Function coverage
| # | Result | Evidence |
|---|---|---|
| F1 each must-show feature has a recognisable shot | PARTIAL FAIL | Reel: Image (f3-f119) OK, Cinema OK (f121-f217), **Director** is a black "No video loaded" player (`R02_f262.png`), **Storyboard** is an almost empty dark page at -60 deg yaw, no readable content (`SR_03.png`, `R03_f345`), **Avatar/Lip Sync** is a 4-pane quad of mostly empty pages (`R07_f857.png`). These three are labelled but do not make the feature understandable. |
| F2 new info per shot / no repeats | PARTIAL FAIL | Reel shot 7 (quad) re-shows Character Studio and Influencer Studio, the same pages as shot 6 (`R07_f808` panes 3-4). Reel shots 1-3 are one idea three times (dark tilted page, lime edge, soft shadows). Hero: Video Studio appears three times (A2 hero, A3 wall tile, A4 dimmed background `H4_f400.png`). Hero and reel share the same Edit tiles / "Instagram Reel Generator" / "Reaction Thumbnail" cards (acceptable across two films, flagged). Tagline used once (PASS). |
| F3 page state lets viewer understand the feature | PARTIAL FAIL | Image (typed prompt, real gallery) and Video Studio (typed prompt) are good. Workbench lands a blank cream canvas and an empty timeline then three clips (`SR_10.png`). Director/Storyboard/Avatar show empty states. |

### V - Visual direction
| # | Result | Evidence |
|---|---|---|
| V1 font/palette/radius/density per direction | PASS | #05070b, lime #d9ff00, Inter 900, rounded lime outlines throughout (`styleframe` match). |
| V2 motion speed/overshoot/hold | PASS | Main durations ~18 f, springs only where something lands; no handheld shake seen (Q3). |
| V3 no drift to Ink Press / cyan HUD | PASS with 2 notes | (a) Workbench preview is a large cream/white rectangle (`X_1255.png`, mean luma jumps 86.8 -> 27.7 at the 1255/1256 cut, and a white block in the hero wall `S_H3.png` bottom-right f288/f325). It is the real UI but it is the only off-palette big bright area in either film. (b) A cyan "Sign in" link is visible at top-right in `H4_f400.png` and `R03_f345.png`. |
| V4 forbidden colours/effects | PASS | none |

### S - Cards and variants
| # | Result | Evidence |
|---|---|---|
| S1 mapped card actually appears | PASS 17/17 | Visual identification of each technique in sheets `SR_01..13`, `S_H1..H4`. |
| S2 named variant/style-key | N-A | no variant was named by the user; light-play-moves variant A and ui-to-brand-morph variant B are declared in headers and match the picture (spotlight sweep `R08_f965`; input->mark `SR_13`). |
| S3 action grammar / key values kept | PASS (code evidence), cannot verify against clips | See per-shot table below. Constants spot-checked against demos (orbit LAND, Carousel RADIUS 190/perspective 950/rotateX -8, light-play 380 px / 55 f swing / 0.07 dark layer, Runway 1050/560/1.35, SteepTilt 1100/bezier) all present in both. |
| S4 known pitfalls ("已知坑") | PARTIAL FAIL | letterspace: terminal still must be >= 30 f (hero H1 is 20-28 f, see B3). waterfall: "chips only need to look like real pages, avoid same slice in two columns" respected. outro: "tagline must not duplicate" respected (no tagline). orbit-drop "do not chain with neon-frame-forerun" respected. carousel/avatar "text only as texture" respected. **Q2 pitfall**: card for steep-tilt/graze/runway demands real-texture sharpness; passed. |
| S5 adapted screenshots/coords/brand tokens natural | PARTIAL FAIL | Black rectangles where claim text was masked are visible as hard-edged dark bars under the page title in the two protagonist shots (`crop_masks.png`, `R01_f119.png` at about x270-510,y815-835; hero `H2_f141.png`/`H2_f178.png` "Video Studio" title). They read as redaction bars. |
| S6 reference-only styles | N-A | none used |

Per-shot fidelity (code vs demo vs card; images checked)
| Shot | Kept | Deviates |
|---|---|---|
| H1 letterspace | single shared progress p, START 16 / DUR 52, easeInOut, 78x64 skeleton glyphs, ~0.6 em gap, glow pulse, still hold target | hand-drawn T V I D "." glyphs (ok, card says reuse). Tagline added (26 px, 0.6 opacity, no final period). Wordmark fully static for ~20 f (see B3). |
| H2 neon-frame-orbit-drop | 14 f trace, orbit 0-128, rotY +38 -> -26, one shared LAND, soft shadows | typing recording inside composer (allowed). Lands correctly; shot-2 end is a still dim hold. Mask bar visible. |
| H3 page-waterfall-wall | 3 columns, perspective 1000, rotateX 20, scale 1.2, mask 200, push 1 -> 1.06, differing loop times | surfaces = top viewport of 12 pages (card prefers card-level cuts; text unreadable, fine for an ambience shot). Contains white Workbench block. Ends in constant motion (card: infinite state; spec "15 f still" does not apply by card semantics, noted). |
| H4 outro-group-photo-launch | fly-in cues, bezier(.34,1.4,.44,1), ghost trails, recede 42-50, crane 4 -> 0, stage light, dust, letterpress letters, rule | 8 elements not 9; wordmark = stack mark + "smartvid.app". Hold 72 f (PASS). Fade-out does not reach black (see loop). |
| R1 runway-ground-skim | START0 6, GAP 1.5, FALL 9, hovers 560+(i%3)*160, rise 66 -> 0, perspective 1050, real typing | clean; mask bar visible at the end frame. |
| R2 graze-face-tour | perspective 1050, origin 50/46, easeIO, staggered parallel landing, DOF, 7 f crossfade | only 2 segments (cinema, director). Director half is empty UI; DOF blur on a nearly empty page makes the second half dim and murky (`R02_f262.png`). |
| R3 steep-tilt-glide | constant camera, only translateX moves, speed ghosts, shade reveal, nonzero end slope | real Storyboard page is almost empty and dark; at rotateY -60 text is illegible, so the technique has nothing to glide over (`SR_03.png`). |
| R4 blur-slide title | one progress per word, dy 40, blur 10, word gap | clean, sharp (`SR_04.png`). |
| R5 before-after-slider-scrub | whip 8 -> 76 in 12 f, bounce, hold, slow scrub, stretch 1.18 | slider UI is synthesised from two halves of one real tile; the live app tile is a static split (`H4_f436.png` shows the app's own divider). |
| R6 avatar-bracket-carousel | STEP 76, springs, bracket breath, 3 snaps on beats | scaled 1.6 by CSS `transform: scale` in `Reel.tsx` (not layout zoom): portrait is small (~230 px, 21% of frame height) and soft in `crop_pair3.png`. Frame is ~85% black for 4.9 s. |
| R7 quad-split | hard 2x2, no transition, staggered key beats, then dead still | panes show top viewport only; pane TR is an extreme upscale of a banner face, visibly soft/blocky (`R07_f857.png`). Pane BL cropped mid-word ("dio", "th face ID preservation"). Label chip covers pane content. |
| R8 light-play (A) | dark 0.07, 380 px mask, 55 f swing x2, linear light fade, unmounted, 35 f still | cone polygon edge still reads as a hard diagonal on the left (`R08_f965`/crop_pair3 lower half). Acceptable. |
| R9 marker-underline | rise 36 px/22 f, underline 32-42 f, seeded stroke | clean (`SR_09.png`). |
| R10 canvas-materialize | ticks 12/22/32, press 46, fly 54/60/66, spring(16,60), mid-lift 170 | content is the real Workbench (OK) but wave-2 clips land over the label chip (see Q). Starts as pure black grid (f1109 black tile). |
| R11 carousel-3d | N=8, RADIUS 190, perspective 950, 1 revolution = D | scaled 1.35 by CSS transform; card text soft (`crop_pair1.png` lower). Tile images look low-res. |
| R12 command-palette-summon | timeline "frame for frame", dim/blur 12-22, panel pop, chips stagger | demo's typing replaced by focus-ring ignitions, so nothing is typed (the card's idea of "summoned input" loses its payoff). Scaled 1.5 by CSS transform: placeholder text soft. Model chip "GPT-6.1 Sol (Low Reasoning)" is the sharpest, most contrasty text on screen. |
| R13 ui-to-brand-morph (B) | press 0.82 + flash, spring(13,90,.9), 3 drops 10 f apart, outline -> solid, letter scale+blur, 2% push | OK. Stack mark rebuilt from 3 SVG primitives (not the captured asset); it looks right (`SR_13.png`). Wordmark hold 32 f (barely passes). |

### B - Storyboard consistency
| # | Result | Evidence |
|---|---|---|
| B1 order, duration, function | PASS | Cut frames found at 120, 267, 385, 474, 622, 769, 858, 1020, 1108, 1256, 1404, 1536 vs REVIEW_MAP x30 = 119.7, 267.3, 385.5, 474.0, 621.6, 769.2, 857.7, 1020.0, 1108.5, 1256.1, 1403.7, 1536.6: all within 1 frame. Hero: 105 (soft), 253, 400 = expected 105, 252.6, 400.2. |
| B2 action/state/source/transition/SFX consistent | PARTIAL | See A2. |
| B3 wordmark hold >= 1 s; batch effects end still >= 0.5 s | **FAIL (hero open), PASS others** | Hero H1: strokes complete ~f70, glow decays to f78, tagline fades 79-94, exit fade starts f96/99: the wordmark is complete for 28 f (0.93 s) and fully static for ~20 f (frame diff table in `qa_review`, region diff 193-243 then 12/0/0 at f95-98). Spec and card say >= 30 f. Hero H4: still f468-f540 = 72 f PASS. Reel close: settled f1645-f1676 = 32 f PASS (just). Reel title cards still 50 f PASS. Light-play still >= 29 f PASS. Quad: dead still after f~63 of a 6-beat shot PASS. |
| B4 unjustified add/removals | PASS | n/a |

### D - Data and asset safety
| # | Result | Evidence |
|---|---|---|
| D1 real/fictional/masked policy | PARTIAL | No count, price, "free", "lifetime", "open source" found by OCR or eye (grep of `ocr_all.txt` for those tokens: only noise). Model names remain (P3). The masks are visible (S5). |
| D2 sensitive info | PASS | no keys, emails, internal URLs seen |
| D3 real captures, not hand-built | PARTIAL FAIL | All pages are real textures (PASS). But Edit shot (reel f475-f621) builds a slider handle, lime bar and animated wipe that do not exist in the live Edit page, so it presents a fabricated interaction on a real asset. CAPTURE_REPORT row 07 also says "provenance unchecked" for the Edit before/after images (real-looking people, street photo). |
| D4 states/fonts/images fully loaded | PASS | no placeholder boxes; page images loaded. Banner title area shows no subtitle because of masks (see S5). |
| D5 public attribute checkable | **UNVERIFIABLE** | Edit tile image provenance and the portrait/character banner images (reel shots 6, 7, hero H4 cards) have no recorded public/licence provenance. |

### A - Audio and rhythm
| # | Result | Evidence |
|---|---|---|
| A1 BGM direction and level | PASS | house-vibez, 0.34 gain, 30 f fade-in, 50 f fade-out; BGM-only residual RMS -21.3 dB (hero) / -22.1 dB (reel) vs SFX-only -24.5 / -27.2 dB. SFX stay audible on loud SFX, quiet ones are masked (A6). |
| A2 SFX pinned to real keyframes | PARTIAL | Hero SFX are pinned per shot in `Hero.tsx`. Reel SFX come from hint tables truncated to `pick(hints, cap 4)` and mapped to 6 samples, so the "note" intent (e.g. "page settled, typing finished") is not what plays; kinds are re-mapped to generic whoosh/impact/riser/sparkle/pop/click. Reel close impact at 54.49 s coincides with the BGM kick at 54.51 s: good. |
| A3 cut error <= 3 f on a strong-beat track | PASS with limits | Visual cuts match map +-1 f (B1). Kick-vs-cut from residual envelope: hero +0.9/+0.9/-0.8 f. Reel: +0.7, -1.5, -2.7, -2.4, -2.5, +0.5, -2.6, +2.3, -1.1, +0.6 f (all <= 3 f; 12.85-28.59 s lean early, 4 cuts at 2.4-2.7 f; envelope peaks lag onsets so true offset is smaller but not proven). Cuts at 46.79 and 51.22 fall in a kick-less BGM passage (kicks stop ~48.6 s, return 54.5 s), so these two cannot be verified by ear; the film still lands the logo on a returning kick, which is good design. Kick phase vs fitted grid: median -0.006 beat, std 0.17 (peak picker noise); no systematic offset. |
| A4 riser -> impact -> sparkle ending | PASS | Hero: `riser-cine` at 4, `impact-cine-big` 0.65 at slam f50, `sparkle` at 61. Reel close: land impact at BGM kick. |
| A5 long samples have explicit durationInFrames | **FAIL** | `keyboard.mp3` is 19.7 s and `riser-cine` 4.9 s, `impact-cine-big` 8.0 s, `sparkle-touch` 2.4 s; `Hero.tsx`/`Reel.tsx` call `<Audio>` with no `durationInFrames`, so they are cut only by the shot's Sequence end. Result: hero shot-2 keyboard runs from local f70 to the shot end (f148) although typing in the recording is done by ~f140; hero final `impact-cine-big` is truncated by the end of the film at -23 dB RMS (last 50 ms of the audio track is still -23 dB, `hero-loop` WAV tail analysis), i.e. an abrupt chop on a loop. |
| A6 each SFX audible in the render, no clipping | PARTIAL FAIL | Output peak -4.0 / -4.1 / -5.4 dB (no clipping, flat factor 0). But quiet sources at low gain: `hit-weak` (peak -5.6 dB) x0.36 -> about -14.6 dB peak, `transition-snap` (-4.0) x0.18-0.2 -> -18..-19 dB, `click-camera` (-5.7) x0.3 -> -16 dB, `sparkle` (-6.7) x0.4. Under a -22 dB BGM RMS these will be buried. Reel "impact" for every shot is the same `hit-weak`. |
| A7 no game / synthetic UI tones | PASS | Only whoosh/sweep/swoosh/riser/impact/sparkle/keyboard/click-camera/transition. No `ui-*` tone. |
| A8 both deliveries from one timeline | PASS | Video PSNR 50.6 dB (hero), 62.3 dB (reel) average, min 44.8/46.1; audio length identical 18.325/56.192 s; the residual of (with BGM - without) is pure BGM. The no-BGM masters have no continuous music (per-second RMS -24..-90 dB with true digital silence at hero 10-12 s and reel 44-45 s). Note: the no-BGM versions therefore have 3 s of dead air (hero 10-13 s, page wall has one SFX at its start) and 2 s in the reel at the carousel. |
| A9 output offset measured and booked separately | PASS (documented) | `beat.ts`: SOURCE_BEAT0 7.9379 untouched, OUTPUT_AUDIO_OFFSET 0.0588 s with method comment; ~1.76 frames, consistent with AAC priming. A repeat of the independent back-test was not run here. |
| Audio loop seam (hero) | FAIL | Hero audio starts from silence and ends mid-impact tail (-23 dB). A looped playback will click/chop. |

### Q - Technical visual quality (aesthetic-rules.md applied)
| # | Result | Evidence |
|---|---|---|
| R1 hold wordmark | FAIL hero open (see B3), PASS elsewhere | |
| R2 acceleration / end hold | PASS | spring/bezier everywhere; batch lands hold. |
| R3 slow enough | PASS | main arcs >= 3 s (orbit-drop 4.9 s). Reel shots are 3-5 s. |
| R4 <= 3 whole-frame impacts | PASS | only outro crane (hero) and morph land (reel) plus 2% push. |
| Q1 real screenshots | PASS (pages) / see D3 for synthesised slider | |
| Q2 sharp text under zoom | PARTIAL FAIL | Sharp: hero H2/H3 pages, Image shot, titles. Soft: Video Agent (CSS scale 1.5), Templates (1.35), Character carousel portraits (1.6) via `Zoom` in `Reel.tsx`; quad TR pane upscaled banner (`R07_f857.png`). Rule says use layout-level `zoom`, not transform scale. |
| Q3 steady camera | PASS | no shake seen |
| Q4 glint/sweep limited and clipped | PASS | one spotlight per film (reel), one light sweep (hero outro); cone edge hard but contained |
| Q5 single protagonist opening | PASS | H1 single wordmark |
| Q6 camera serves legibility | **FAIL** | Storyboard at rotateY -60 and Director/Cinema at 4-8 deg tilt with DOF blur make every UI text unreadable; steep tilt is used on a page with nothing to read (`SR_03.png`). |
| Q7 object close-up (4 elements) | N-A | |
| Q8 outro = family photo at energy peak | PASS | `S_H4.png`: edit, character grid, templates, studio composer around wordmark. Image / Cinema / Storyboard / Workbench are not represented. |
| Q9 fly-ins land in true slots | PASS | |
| Q10 mock content | N-A | no mock UI |
| Q11 minimum text height | **FAIL (tagline), PASS others** | Hero tagline "Every creative tool, one place" = 26 px (2.4% of height), opacity 0.6, tracking .22 em: below the 32 px (3%) auxiliary floor, and in the "middle state" (neither texture nor readable). Labels 44 px (4.1%) pass. Titles pass. |
| Occlusion / collisions | FAIL (minor) | Label chip is covered by the landing Background clip in Workbench (`X_1230.png` "Workb"), sits on the first gallery tile in Image (`R01_f119.png`), over pane content in the quad (`R07_f857.png`), and on a gallery row in VFX (`R08_f859`). |
| Masks / patches | **FAIL** | see S5; plus the gallery band is blanked (video page y905-1265) so the lower third of A2 is empty black below the filter chips. |
| Voids / too dark | FAIL in 5 shots | hero H1 (by design) ; reel shot 2 second half (Director), 3 (Storyboard), 6 (portrait is ~21% of frame, 85% black), 7 (3 of 4 panes empty), 10 first 0.5 s and cream glare. Per-shot luma: Storyboard 6-8 mean on 255. |
| Seam frames | PASS | no black flash. Several cuts pass through the flat bg (mean 6.0) at 12.85, 15.8, 25.64, 34.0, 36.95, 51.22: dip-to-colour, intentional. Hard cut 1255 -> 1256 is bright (86.8) to dark (27.7). |
| Deterministic | PASS (code grep) | seeded mulberry32 only |
| Loop friendliness (hero) | **FAIL** | Last frame f547 is a 28%-brightness dim finale (max luma 38 in the wordmark region, mean 8.27, `H_last_bright.png`), first frame f0 is flat #05070b (mean 6.0, `H_first.png`): visible pop at the loop point. Fade-out set to "last 8 f" ends mid-fade (f544 luma 17.4 -> f547 8.3). |

### Hard constraints in DESIGN_SPEC
| Constraint | Result |
|---|---|
| (a) every frame a real capture | PARTIAL: pages and imagery real; slider UI in reel shot 5, stack-mark rebuilt from primitives (reel close), the label chips and wordmark graphics are overlays (acceptable); slider is the one fabricated UI. |
| (b) no counts, prices, free, lifetime, open source | PASS by OCR/eye; model names remain (P3). |
| (c) only approved copy | PARTIAL FAIL: "Avatar. Lip sync." and "AI-VFX. Effects." chips are not in the approved list (the others are studio names); hero tagline drops the period of "Every creative tool, one place."; the UI's own text (e.g. "What do you want to create?", "Describe your animation...", "Prompt Examples ... Doge screensaver") is on screen at readable size in reel shot 12. |
| (d) hold budgets | FAIL hero A1 (20-28 f), others PASS. |
| (e) one protagonist per technique per film | PASS. Tilted-page-with-lime-edge language is a family used by runway/graze/steep-tilt (shots 1-3), flagged as monotony not a violation. |
| (f) hero loop-friendly | FAIL (visual pop and audio chop at seam). |

## Findings by priority

### Critical (fix before any release)
1. **Visible mask bars on the protagonist shots.** Hero A2 `H2_f141.png`/`H2_f178.png` and reel shot 1 `R01_f119.png` (see `crop_masks.png`): a hard-edged near-black rectangle under "Video Studio" / "Image Studio". Re-bake the textures with the banner gradient continued behind the cleaned subtitle (inpaint from neighbouring columns, or sample the gradient), and also feather the video-page gallery band (y905-1265) so the lower third is not an empty void.
2. **Model names on screen** (P3): "GPT-6.1 Sol (Low Reasoning)" fills the Video Agent shot (f1405-f1536); "Seedance Lite" in both films; "Nano Banana" f41-f119; "LTX LipSync", "Flux PuLID" f770-f857. Decision needed from the user. If the claims rule extends to names: mask the model pill in the composer slices (video, image, cinema, lipsync, character, video-agent) the same way counts were masked, and for Video Agent crop the box to the textarea only.
3. **Hero loop seam is not clean.** `hero-loop.mp4` last frame f547 shows a 28%-bright finale and the first frame is flat bg; audio is cut mid-impact tail (-23 dB RMS in the last 50 ms) and starts from digital silence. Fix: extend the outro fade so it reaches full #05070b at f547 (fade 8 -> 12 f, ending on the final frame) and put a 10-15 f audio fade on the impact/riser tail and BGM at the loop end; decide whether the audio starts cold (fade-in 2-3 f).
4. **Hero A1 wordmark hold is short and its tagline fails legibility.** Hold fully static is ~20 f vs >= 30 f required. Option: raise `LETTERSPACE_BEATS` from 7 to 8 (adds 14.8 f of hold, shifts everything after; re-pin cuts/BGM start/SFX), or compress the start (START 16 -> 8) to get +8 f. Raise the tagline to >= 32 px (36 px), opacity >= 0.85 or drop it, and restore the period.
5. **Reel shots 3 (Storyboard), 2b (Director), 6 (Character/Influencer), 7 (quad) do not show their feature.** Storyboard = dark empty page at -60 deg (`SR_03.png`); Director = black "No video loaded" player (`R02_f262.png`); shot 6 = 21% portrait in 85% black (`crop_pair3.png`); shot 7 = three of four panes empty and one upscaled soft banner. Re-compose from real regions that carry content: Storyboard: the banner photo + prompt/format row at a gentler tilt (or swap to the settled settings area); Director: the "Quick actions" list or AI Agents grid at <= 25 deg, no DOF blur; shot 6: remove the CSS 1.6 transform and scale the bracket stage so the portrait fills >= 45% of frame height, show the real portrait grid behind it; shot 7: use banner + form area slices per pane (not top viewport only), avoid pane 3/4 reuse of shot 6.

### Should fix
6. **Q2 soft text from CSS transform scale.** `Reel.tsx` wraps shots 6, 11, 12 in `<Zoom k=1.6/1.35/1.5>` (transform scale). Replace with layout-level zoom or re-render the Slice at the final size from the 2x/4x textures; target: Video Agent placeholder and chip text as sharp as the Image shot (`crop_pair1.png` vs `crop_pair2.png`).
7. **Edit shot invents an interactive slider (D3) and has unchecked provenance (D5).** Either keep the synthetic scrub and add a note to the brief that it is a presentation device built from the app's own tile halves, or replace it with the app's own static before/after tile and a camera push. Verify licence/provenance of the Edit tile images and the portraits before publishing; log in CAPTURE_REPORT.
8. **Workbench glare and occlusion.** The cream preview rectangle drives luma 87 and a hard bright/dark cut at f1255/1256; the Background clip lands over the "Workbench" chip (`X_1230.png`). Dim the preview slice to <= 35% luma until the end (or tint to #12151b), and render the label chip above the page layer with a 24 px safe margin from landing clips.
9. **SFX audibility and monotony.** Reel `SFX_MAP` reuses `hit-weak`, `air-woosh-quick`, `transition-snap` for every shot, at -14 to -19 dB peak under a loud BGM. Pre-normalise `hit-weak`, `transition-snap`, `click-camera`, `sparkle` to -3 dB peak (or gain x1.5-2), vary sources (use `swoosh-quick`, `sweep-short`, `transition-soft`), and drop the per-cut `transition-snap` on the 6 cuts that already dip through the background. Give `keyboard`, `riser-cine`, `impact-cine-big` explicit `durationInFrames` (keyboard: end with the typing, ~70 f; impact: fade the tail over 12 f).
10. **Approved copy.** "Avatar. Lip sync." and "AI-VFX. Effects." are not on the approved list. Use two separate chips in sequence ("Avatar", "Lip sync" / "AI-VFX", "Effects") only if those are studio names in the app (they are: Avatar Studio, Lip Sync Studio, AI-VFX, Effects Studio), and add them to DESIGN_SPEC, or reduce to the page titles.
11. **Opening of the reel is three similar shots in a row** (runway, graze, steep-tilt: dark tilted page, lime edge, soft shadows). Swap shot 3 for a different language (for example a flat, centred Storyboard banner + settings with a slow push) or move the Edit slider shot to position 3.
12. **Hero A4 and A3 content repetition**: Video Studio appears as hero, wall tile and finale background. Replace the A4 background with the Image or Cinema texture, or darken it so it does not read as the same page.

### Nice to have
13. Sign-in link visible (`H4_f400.png`, `R03_f345.png`): mask or crop the nav strip.
14. Light-play cone edge: add 20-40 px feather on the left polygon edge (`R08_f965.png`).
15. Command palette: restore at least a 1-line typed text (the card's payoff) using the real recording of the agent input, if available.
16. No-BGM versions have 2-3 s of dead air (hero 10-13 s, reel 44-45 s); add a soft sweep at the start of the page wall and the carousel so the silent master is usable on its own.
17. Hero A3 wall: the white Workbench rectangle bottom-right (`S_H3.png`) is the brightest object in the shot; substitute another page or dim it.
18. `analysis/` is at `video/project/analysis/` while the review brief says `video/analysis/`; fix the reference in REVIEW_MAP/DESIGN_SPEC.

## Not verifiable here
- Pixel-level comparison to Gallery reference clips (not present locally).
- Re-measurement of the 58.8 ms audio offset (documented, not re-run).
- Tiny perspective text for claim strings (OCR limits).
- Provenance/licence of Edit tile and portrait images.

## Verdicts
- **hero-loop.mp4 / hero-loop-nobgm.mp4: SHIP AFTER FIXES.** Strong, coherent 18 s. Must fix: mask bars (1), loop seam visual + audio (3), wordmark hold and tagline (4), model-name decision (2). Everything else is polish.
- **feature-reel.mp4 / feature-reel-nobgm.mp4: REWORK (partial).** Timeline, cuts, title cards, Image, Edit, VFX, Templates and close are good. Shots 2b, 3, 6, 7 must be re-composed (5), Video Agent text and model chip must be addressed (2, 6), Workbench glare/label fixed (8), SFX re-leveled (9). After that it is SHIP AFTER FIXES.

## Top 8 for the summary
1. Visible black mask bars under page titles in hero A2 and reel shot 1 (`crop_masks.png`).
2. Model names ("GPT-6.1 Sol (Low Reasoning)", "Seedance Lite", "Nano Banana", "LTX LipSync", "Flux PuLID") on screen; Video Agent shot is built on one.
3. Hero loop seam: last frame still 28% bright finale vs flat first frame; audio chopped mid-impact (-23 dB) at the end.
4. Hero wordmark hold ~20 f fully static (spec >= 30) and 26 px 0.6-opacity tagline (below 32 px floor, missing period).
5. Reel shots 3 (Storyboard), 2b (Director), 6 (Character/Influencer), 7 (quad): near-empty, tiny, dark or soft, features not understandable.
6. CSS transform scale on shots 6/11/12 makes text/portraits soft; quad TR pane is a blocky upscale.
7. Edit shot fabricates an interactive slider and image provenance is unchecked; Workbench shot is a bright cream rectangle with an occluded label.
8. SFX: quiet sources at low gain (-14..-19 dB peaks) and the same three samples reused per shot, per-cut snap; long samples (keyboard 19.7 s, impact 8 s) have no durationInFrames.
