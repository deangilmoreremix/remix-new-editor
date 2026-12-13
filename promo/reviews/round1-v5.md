# Independent review: v5-tour.mp4 (1920x1080, 30 fps, 399.85 s, H.264 + AAC 48 kHz)

Reviewer note: I cannot listen. All audio findings are measurements (ffmpeg ebur128 / volumedetect / silencedetect and an ad hoc kick-band probe), not hearing. Frame numbers are video frame numbers (= out/review/v5/fNNNNN.png). I scanned all 100 key frames as contact sheets and viewed about 10 at full size. There is no OCR here, so text under about 12 px was not machine-read. I did not read REVIEW-*.md or promo/reviews/.

Studio frame ranges (from tour-data.json + the beat grid): open 0-118, Video 118-1800, Image 1800-2597, Cinema 2597-3704, Character 3704-4383, Product Shot 4383-5371, Avatar 5371-6197, Lip Sync 6197-7126, Upscale 7126-7878, Edit 7878-8645, Storyboard 8645-9235, Templates 9235-9825, Audio 9825-10445, Video Tools 10445-11138, Effects 11138-11817, lockup 11817-11995.

## P - Product goal
- P1 ✓ Positioning is clear: "AI video & image studio" (lockup f11940), 14 labelled studios, each with a title card and blurb (f135, f1815, f3735).
- P2 ✗ The stated purpose is "show how the studios work". The step captions do list the controls, but in many studios the picture does not show them legibly (see F3, Q-readability) and in Cinema/Edit/Storyboard/Audio/Avatar the result of an action is not visible. The tour reads as "a screen recording with captions" rather than a legible demo.
- P3 ✗ Claim risks:
  - Edit blurb "Twelve AI editing tools in one place" (title card f8655-ish, tour-steps.mjs:137). `EDIT_TOOLS` in src/components/EditStudio.js has about 16 entries. The count is unverified and probably wrong.
  - Effects blurb "Hundreds of ready-made effects" (f11775 area). The app's own copy says "200+" (EffectsStudio.js:163), so it is roughly supported but is still a count. Verify or soften.
  - The Video Studio tip "Video generation takes 1-3 minutes. The result will appear in your library when ready" is visible from step 6 on (f1575, f1695). It is the app's own text and was masked in steps 1-5 but not in 6-7. It reads as a timing claim.
  - Captions saying "The result appears in your library when ready" and "Your image lands in the gallery below" are the app's behaviour, not shown. Acceptable but unverified in picture.
- P4 ✓ The decisions in DESIGN-SPEC (real recordings, nothing generated, 14 studios in a fixed order, brand open and lockup, crash-zoom exits) are all present in the render.

## F - Completeness
- F1 ✓ All 14 studios have a title card and a recorded segment (sheets f135 ... f11775).
- F2 ✗ Repetitive: every studio repeats "Open Advanced options" and "Then press Generate", and the same title card line "Real app walkthrough. Nothing is generated here." appears 14 times. Cinema spends f3115-3704 (about 20 s) on one static Camera Builder modal under 3 different captions (see F3). Effects step 1 holds a near-static frame for about 14 s (f11555-11775 look identical).
- F3 ✗ The page state often does not match the caption:
  - Cinema step 4 "Fine-tune with Advanced" and step 5 "Then press Generate" (f3375, f3495, f3615): the Camera Builder modal stays open the whole time (opened at step 3). The Advanced panel and the GENERATE button are never shown. Both captions sit over the same modal.
  - Video step 7 "Then press Generate" (f1695): the cursor is on "Thumbnail", and no Generate button is visible. It is off-screen.
  - Product Shot step 5 (f5295 area): the banner and preset chips are shown, no "Generate Product Shot" button.
  - Lip Sync step 6 (f7035): the resolution dropdown is still open and the Generate button is not visible.
  - Avatar step 4 (f6135), Storyboard step 3 (f9135), Upscale step 4 (f7830): no button in frame.
  - Only Video Tools step 4 (f11055) clearly shows the cursor on the real "Process Video" button.
  - Audio step 2 "Describe the sound" (f10335 and the frames next to it): the step caption is positioned exactly over the prompt box, so the typed text ("Up...") is hidden by the caption.
  - Edit step 3 "Open a tool - each card opens its own studio" (f8415): only hovers are shown; no card is opened. Edit has 0 click events.
  - Lip Sync step 1 and Upscale step 1 (f6615, f7245, f7365): clicking VIDEO opens an upload modal ("Upload a video or picture", "No videos found yet") that covers the studio and is never explained.
  - Storyboard step 2 "Choose what to include": the VIDEO/AUDIO chips are tiny and off to the side (f8895).
  - Templates: typing "product" is followed by no visible change in the results (f9375, f9495).

## V - Visual direction
- V1 ✓ Inter, #050505, lime #d9ff00 accent used for captions, step badges, studio titles and cursor ripples. Title cards and caption plates are on-brand.
- V2 ✓ Calm cursor-following camera, smooth zoom (1 to 1.4 over 24 f). The exit is fast.
- V3 ✓ No drift to Ink Press or neon.
- V4 ✓ No banned colours or effects. Note the 14 blur+scale "punch" exits are a stylistic choice (see R4 under Q).

## S - Shot cards
- S1 ✓ brand-ink-open at f15 (crosshair, "sm" letterpress glyph blur) and logo-shrink-wordmark-lockup at f11817-11995 are present; crash-zoom-punch on each cut (6-frame push 1 to 1.12 plus blur). Source headers in BrandOpen.tsx and LockupShot.tsx name the demos and what was changed.
- S2 unable to verify (no user-named variant given; no gallery reference mp4).
- S3 unable to verify against reference mp4. By source header the timings are kept from the demos.
- S4 unable to verify (no pitfalls checked against the card text beyond the header).
- S5 ✓ In-app mark (white rounded square + layers glyph) used, Inter wordmark, lime ring. Natural at f11940.
- S6 ✓ No "reference only" card used.

## B - Storyboard consistency
- B1 ✓ Order matches the brief (Video, Image, Cinema, Character, Product Shot, Avatar, Lip Sync, Upscale, Edit, Storyboard, Templates, Audio, Video Tools, Effects). Lengths vary 19.7 s (Storyboard, Templates) to 56.1 s (Video).
- B2 ✗ Captions, steps and SFX do not always match the picture (see F3). The title card line is mid-fade in several key frames (f8655, f10445), which is expected.
- B3 ✓ The wordmark is complete by about f11900-11908 and holds to f11995, about 3 s (frame-diff to the last frame: 1.33 at f11908).
- B4 ✗ Frame accounting: `beatF(ceil(rec/beatF(1)))` rounds beat length to 15 f but the grid beat is 14.75 f, so segments can be shorter than their recording. Video loses 20 f (0.67 s) of the recording: the last "Then press Generate" hover is cut short. Lip Sync -10, Product Shot -9, Effects -8, Cinema -7, Edit -7, Video Tools -7. Not a rendering fault, but the Generate hover is the last thing in each studio and gets truncated in Video.

## D - Data and asset safety
- D1 ✓ No customer or account data visible in the frames I could read. Sidebar shows generic nav only.
- D2 ✓ No keys, billing, credits or account names seen. Unable to verify at text under 12 px.
- D3 ✓ Real recordings, not mock-ups.
- D4 ✗ Some assets are not loaded or are empty states: Video Studio tips row and gallery are hidden with solid #050505 rectangles (V5Tour.tsx covers) so steps 1-5 show a mostly empty lower half (f735, f855); "No videos found yet" empty state (f7245); Effects preview area "No media loaded" (f11655). Not defects of honesty, but the frames look sparse.
- D5 ✗ Rights/provenance of the in-app stock faces, headphone/desk photos and template previews is "unrecorded" per DESIGN-SPEC. Flag for the owner.

Hard-constraint scan:
- Price / "free" / "open source": none found in the frames I could read. DESIGN-SPEC says the gallery thumbnail text "OPEN SOURCE" is masked in Video steps 1-5. I saw no such text in any key frame. Unable to verify the gaps between key frames (a frame every 4 s): gallery/text could appear for less than 4 s. The mask cover is applied to Video only; Image Studio shows an "EXAMPLE GALLERY" heading (f2175-f2415) but no thumbnails in frame.
- "generated in N seconds" / duration claims: "Video generation takes 1-3 minutes" visible at f1575, f1695 (app text, step 6-7). Flag.
- Credits/billing/counts: none seen. "Twelve" and "Hundreds" blurbs are counts (P3).
- Third-party model names shown in the app's own pickers: Seedance (f975, f1215), Nano Banana (f2175), Flux PuLID (f3855), Kling, LTX, VEED, Creatify, LatentSync (f5535-5655), Minimax, Suno, FLUX 3 Audio (f10095), Topaz, WAN, Luma (f10575). Decision item for the owner, not a defect.
- Sign-in walls / error toasts: none seen.
- "Nothing is generated here" is on every title card; no claim of live generation. ✓

## A - Audio and rhythm (I cannot listen)
- A1 ✗/unable: BGM is mixed at volume 0.2 with a 12-frame fade-in, 30-frame fade-out. Integrated loudness is -24.5 LUFS, true peak -4.7 dBFS, LRA 2.9 LU, mean volume -25.9 dB, max -4.7 dB. That is about 8-10 LU quieter than normal web delivery (-14 to -16 LUFS). It is not clipping and leaves SFX room, but the whole video is quiet. Whether the music suits the "demo" tone is unverifiable without listening.
- A2 unable to verify in the render (the sync script cannot run, see A9). By construction SFX are pinned from recorded click times (V5Tour.tsx) with the 1.28 f offset.
- A3 unable to verify / partial. The cut frames are `beatF(n)` of the 122 BPM grid, so the design error is at most half a frame of rounding (about 17 ms) plus the grid residual (15.6 ms per DESIGN-SPEC). I probed the rendered mix: the 40-130 Hz envelope peak nearest each of the 15 major cuts is +4.6 to +5.3 f after the cut for 11 cuts, +1.1 f at the lockup, and -2.9 to -4.5 f (f5371, f7126, f9825) for 3 cuts. A band-pass envelope peak lags the kick onset by several frames, so this probe cannot confirm or refute the 3-frame limit. The three negative ones suggest the nearest strong event is not on the same beat parity. I would measure the render properly with the skill's grid-fit method before signing off.
- A4 ✓ Ending: lockup uses V1's impact cue at the lockup start; no riser/sparkle (the V5 code keeps only impact-cine). A short, clean finish. The riser->impact->sparkle phrase is not used, so the ending energy is lower than the skill's recipe. Not a defect.
- A5 ✓ Every SFX Sequence has an explicit `dur` (60 f swoosh, 40 f click, 120 f impact).
- A6 unable to verify. The SFX volumes (swoosh 0.5, click 0.35, impact from V1) against BGM 0.2 are not measured in the render. The click SFX is a camera shutter at 0.35: probably quiet under the BGM. Needs the cross-correlation run.
- A7 ✓ Camera shutter click and a quick swoosh are real-object textures (Mixkit), no synthetic bleeps. Typing has no sound at all (keyboard.mp3 is excluded for an untraceable licence). Typing scenes (about 14 s total) are silent apart from music.
- A8 ✗ The no-music file is not the same timeline. out/v5-tour-nomusic.mp4 on disk is stale: dated Nov 25, 325.08 s long vs 399.85 s for v5-tour.mp4. A re-render was running (about 3900/11994 frames at 21:20, about 26 min remaining), so it should be re-checked when finished.
- A9 ✗ `analysis/verify_sync_tour.py v5` could not complete. It crashed (empty cross-correlation window) because it was pointed at the stale 325 s no-music file. No render-based offset measurement exists for V5. The 1.28 f constant is carried from V1 (DESIGN-SPEC says V4/V5 SFX were not cross-correlated).
- A10 ✗ Not Freesound. The user's constraint allows audio bundled with the skill, but CREDITS.md notes untraceable licence records for keyboard, riser-cine, sparkle, whoosh-big (not used in V5 except via V1 cues: check that V1_SFX[0] and impact are the traceable ones: transition-soft = Mixkit 2608, impact-cine = Mixkit 1143, click-camera 1133, swoosh-quick 166 are traced). BGM house-vibez is a Mixkit license, "not independently re-checked". No hashes missing for the used files (CREDITS lists them).
- Silence/gaps: silencedetect (-50 dB, 0.3 s) finds three roughly 1 s full-mix dropouts at 102.28-103.34 s (f3068-3100, Cinema), 205.55-206.50 s (f6166-6195, end of Avatar) and 308.82-309.88 s (f9265-9296, start of Storyboard/Templates). They fall exactly at the 210-beat BGM loop points (103.28 s). So the music has a clear 1 s hole every loop. Must-fix.

## Q / aesthetic-rules
- R1 ✓ Wordmark hold about 3 s. Title cards hold about 2 s (59 f).
- R2 n/a (no batch entrance).
- R3 ✓ Typing at 65-90 ms/char, human-speed clicks. Studios 20-56 s are followable, except Video (56 s, 7 steps) which is long.
- R4 ✗ 14 full-frame punches (scale 1.12 + blur 5 px on the last 6 f of every studio plus the cut), against the rule of at most 3 whole-frame impacts. It is a deliberate repeated cut grammar (not recorded as a deliberate violation in DESIGN-SPEC), so record it or reduce it. On a long 6:40 piece it also fatigues.
- Q1 ✓ Real recordings.
- Q2 ✗ Text sharpness: the recording is 1920x1080 and is scaled up 1.4x by CSS transform (V5Tour.tsx ZOOM = 1.4). Small UI text is upscaled raster and is soft (f1335, f255). The "Camera Builder" modal (f3375) is acceptable. Dense tiny text at full view (f375, f1215, f4695) is unreadable at 1080p.
- Q3 ✓ No handheld shake. The camera glide follows a +-0.7 s smoothed cursor, which is stable in key frames. Not verified for micro-jitter between key frames.
- Q4 n/a. Q5 ✓ (open is a single hero wordmark). Q6 ✓ (flat, front-on). Q7, Q8 n/a. Q9 n/a.
- Q10 n/a.
- Q11 ✓/✗: step captions are 58 px (5.4% of frame height) and subs 34 px (3.1%): ✓. But the UI text being demonstrated is about 10-14 px effective at 1.4x (f375, f1215, f2175, f4575, f4815): the viewer cannot read the controls named in the captions. The studio badge top-left (34 px) overlaps the app's own sidebar labels (f1095, f1335, "EXPLORE"). Caption plates cover content (Audio f10335 typed text; Storyboard f8775 premise; Lip Sync f6855).
- Cropped studio titles / cut-off UI: the 40-frame full view ends and the zoom (24 f) crops the page header for the rest of each studio: "o Studio" (f255), "eo Studio" (f375), "Studio" (f1695), "acter Studio" (f3855), "tudio" (f8775), "udio" (f6735), "o" (f11655). The camera also hides the left part of the form (prompt start) and the right part (Generate button) in most steps. The title banner is the one place with large text and it is almost always cut.
- Transition seams: cuts are hard with a punch; no seam artefacts seen. Black cover rectangles on the Video studio are visible as flat empty areas (f735, f855) but not as seams.
- Determinism ✓ (Remotion, recorded inputs).

## Must-fix (with frames)
1. Cinema f3115-3704: the Camera Builder modal stays open under captions "Fine-tune with Advanced" and "Then press Generate" (f3375, f3495, f3615). Close the modal after the builder step, then show the Advanced panel and the GENERATE button.
2. "Then press Generate" is shown without the button in most studios (Video f1695, Product Shot f5295, Lip Sync f7035, Avatar f6135, Upscale f7830, Storyboard f9135, Cinema above). Make the camera frame the actual button with the cursor on it, as Video Tools does (f11055); in Video the cursor lands on "Thumbnail", so the hover selector is wrong.
3. Audio step 2: the caption covers the prompt box being typed into (f10335 and nearby). Move the caption or the camera.
4. Music dropouts of about 1 s at 102.3 s, 205.5 s and 308.8 s (BGM loop seams). Fix the loop (crossfade or trim the silent tail).
5. Legibility of the demonstrated UI: raise the zoom (or crop per step) so the named control is large (target text at least 24 px effective). The title banner is cropped in nearly every studio (f255, f375, f1695, f3855, f6735, f8775, f11655).
6. Remove or verify the count blurbs: "Twelve AI editing tools" (code shows about 16 entries) and "Hundreds of ready-made effects".
7. The Video Studio "Video generation takes 1-3 minutes" line is visible from step 6 (f1575, f1695); mask it like steps 1-5.
8. Re-render and ship a matching no-music file (the file on disk is the old 325 s render); then run verify_sync_tour.py and report the offsets.

## Suggested
- Shorten Video Studio (56 s) and the static holds (Cinema modal 20 s; Effects f11555-11775).
- Truncated recordings: add up to 20 frames to the segment length formula (use `Math.ceil` on frames, not beats) so the final Generate hover is not clipped (Video loses 20 f).
- Edit: show one tool opening (a click), since the caption says "Each card opens its own studio". Templates: show the filtered result after typing.
- Reduce the 14 punches (R4) or record the deviation.
- Typing has no sound; add traceable keyboard foley or accept silence. Consider a stronger click SFX (0.35 camera shutter under BGM); the same single sample repeats 70+ times (no alternation).
- Raise the overall level toward -16 LUFS (BGM 0.2 gives -24.5 LUFS).
- Lip Sync/Upscale step 1: avoid the upload modal ("No videos found yet"), or caption it.
- Record provenance of stock faces/previews (D5); record the decision on third-party model names.

## Unable to verify
- Anything audible (music tone, SFX audibility, balance, "machine-gun" repetition), A2, A3 (proper), A6, A9.
- Gallery reference mp4 comparisons (S2, S3, S4).
- Text under about 12 px (no OCR); the 4-second sampling gap between key frames for "OPEN SOURCE"/price/"free" text.
- Whether Freesound-style provenance exists for the BGM beyond the Mixkit licence string (not re-checked).
- The no-music render (stale; re-rendering).

## Summary
Marked ✗: P2, P3, F2, F3, B2, B4, D4, D5, A1 (partial), A8, A9, A10, R4, Q2, Q11 (UI readability) = 15 items, plus unable-to-verify on A2/A3/A6/S2-S4. Top must-fix: (1) Cinema modal stuck under the Advanced/Generate captions, (2) "Then press Generate" without a visible button in most studios, (3) caption covering the typed text in Audio, (4) three 1 s BGM dropouts at the loop seams, (5) UI text too small and every studio title cropped, (6) unverified "Twelve"/"Hundreds" counts and the visible "1-3 minutes" line, (7) stale no-music file and no sync verification.
