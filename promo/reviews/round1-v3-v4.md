# Independent review: V3 engine clips (Create, Enhance, Produce, Automate, Scale) and V4 social cut

Reviewer note: I cannot listen. All audio findings come from measurement (ffmpeg ebur128/volumedetect/silencedetect, verify_sync.py cross-correlation, my own 50 ms RMS margin script). Nothing about timbre, taste or "sounds like a game" is verified. Gallery reference mp4s unavailable, so shot-card checks are against card text and TSX headers only. I did not read any REVIEW-*.md.

Measurements (bgm / nobgm renders)
| render | LUFS-I | true peak | max vol | mean vol |
|---|---|---|---|---|
| v3-create | -23.5 / -20.4 | -2.7 / -3.2 | -2.7 / -3.2 | -25.1 / -29.4 |
| v3-enhance | -24.1 / -20.3 | -2.7 / -3.2 | -2.7 / -3.2 | -25.3 / -29.9 |
| v3-produce | -24.1 / -20.3 | -2.7 / -3.2 | same | same |
| v3-automate | -22.8 / -22.9 | -3.4 / -3.5 | -3.5 / -4.1 | -25.7 / -30.8 |
| v3-scale | -23.4 / -20.4 | -1.7 / -3.2 | -1.7 / -3.2 | -25.1 / -29.2 |
| v4-social | -22.5 / -22.1 | -4.1 / -4.8 | -4.1 / -4.8 | -24.2 / -27.3 |
No clipping anywhere (worst true peak -1.7 dBFS). The nobgm LUFS-I is higher than the bgm one only because gating counts just the loud SFX bursts. All masters are quiet for web (about -23 LUFS), so players will sound low; not a defect, a note.
Silence (nobgm, <-50 dB, >0.1 s): Create 0-0.33, 0.98-1.91, 2.18-3.38, 3.62-6.42 s; Enhance/Produce 0.98-3.51 and 3.78-6.42; Automate 0-1.30 and 5.06-6.44; Scale 0-0.73, 2.11-3.51, 3.78-6.42; V4 gaps of 1.3-2.4 s at 0.59-1.9, 5.75-7.8, 8.4-10.7, 14.3-16.7 s. bgm versions have no silence except the faded ends (last 20 ms max 3.9e-5).
A8: video-stream framemd5 of bgm vs nobgm is identical for every clip and V4 (hashes equal). Pass.
Sync: verify_sync.py on all five V3 clips gives SFX offset 1.27-1.29 f (the documented encoder delay, which the `from` values already compensate) and BGM 0.34 f; analysis/sfx_table_v3_*.json match timeline3.ts values (e.g. Create 7/55/99).

## V3 (verdicts apply to all five clips unless noted)

P1 ✓ Engine name plus the landing card's one-liner is clear on every clip (f39 each).
P2 ✓ Each clip shows the card's apps; Create shows 6 studio banners (f159), Enhance 4 hub cards, Produce 5 hub cards, Automate the Video Agent input, Scale 9 template previews.
P3 ✗ Create: "Start from scratch with AI-powered generation" (f39+) is the landing string, but brief forbids live-generation claims; nothing is generated, and the clip is banners only. Automate: the typed "Make a 15 second teaser..." (f189) plus the cursor click implies a working agent; the title says "Streamline workflows with AI assistance". Produce f69: Video Tools card reads "Upscale, edit, translate, and enhance videos" (app text) while the Localize clip was pulled because translation is "coming soon"; same risk. Enhance/Scale/Create otherwise ✓.
P4 ✓ with note: decisions in V3-STORYBOARD (card-listed apps only, Render skipped, Localize relabelled) are traceable in the frames. Strings match SixEnginesSection.jsx exactly (checked all five name/description pairs).
F1 ✓ Each card's apps are identifiable. Enhance shows 4 of the card's 6 listed tags and Produce 5 of 6 (documented in the storyboard).
F2 ✗ Enhance and Produce use the same technique and the same layout (hub cards on a parallax rail, one card lifts); within the six-card set this is the P4 "one technique one star" repeat. Within a clip, Create f129-f189 and Enhance/Produce f129-f189 add no new information (about 2 s of static end state).
F3 ✓ Page states are real UI; Automate shows typing in the real input (f69-f159).
V1 ✓ Inter, #050505, #d9ff00 title, consistent across clips.
V2 ✗ Enhance/Produce/Create end in 2+ s of stillness (silence gaps and identical frames f129-f189), pace slow relative to a 6.4 s clip; Automate typing is 2 f per character (15 chars/s, about 180 wpm), faster than a human (R3 says real operation speed).
V3 ✓ No drift to Ink Press / cyberpunk.
V4 ✓ No forbidden colour or effect. Third-party model name leak is covered under D2/P3 below.
S1 ✓ (by TSX header) Create = wall-reveal-moves/bento-light-up, Enhance/Produce = depth-layer-moves, Automate = cursor-flyover, Scale = deck-deal-flyin; headers state kept/changed items. Gallery sample unable to verify.
S2 unable to verify (no user-named variant, no library.json / gallery mp4 to compare).
S3 ✓ with deviations declared in headers: Create cascade one cell per beat 14.75 f instead of demo 12 f (card says do not accelerate, equal spacing kept, ok); Enhance/Produce drive 112 f instead of 130 f, "In focus" badge dropped; Automate single station and no pull-back; Scale no board texture. Cannot compare numerically with the gallery.
S4 ✗ Known pit "demo tuned on placeholder, re-check on real assets" and "hero card ring": Enhance/Produce pills (near layer) are blurred to unreadable text (Enhance f9/f39 "Upscale Suite / Effects Studio / Edit Studio" and Produce f69 "Director"), and the pill labels do not track the card in view (Produce f69 shows pill "Director" under the Timeline Editor card; f9 pill "Storyboard Studio" while Storyboard card is first, but "Audio Studio" pill appears before the Audio card). Reads as unlabelled smear. Create: wall light-up once, fine (P4 rule).
S5 ✗ Automate f189: the blurred model dropdown is still partly legible as a ghost label ending in "(Low Reasoning)" at the left of the input row (found at 4x gain, faintly visible at normal gain in the 1280 px frame). The blur is a visible smudge rather than a clean removal. Scale f39: a cut-off cinema card appears behind the title at the top left (x 0-90, y 20-300 at 1280 px) and collides with the "Scale" title region. Create/Enhance/Produce ✓.
S6 unable to verify (no style marked reference-only identified).
B1 ✓ one shot each, 192 f (6.4 s) as stored in V3-STORYBOARD.
B2 ✗ Automate: the click SFX is at target f42 but the cursor press and the first typed character are at f42/f50 per AgentShot constants; frames f39 and f69 agree. Fine. However Scale f39 shows the first card dealt at about f36-40 while the swoosh target is 30 (f19 `from` plus peak lag); within 0.3 s, not verified more precisely. Marked ✓ for Create/Enhance/Produce/Automate, ✗ (minor, unverified) for Scale.
B3 ✓ Final end states are static from about f160. Wordmark hold is not applicable (no brand shot), poster-style end is held >0.5 s on all clips.
B4 ✓ Changes after earlier review are recorded in the storyboard.
D1 ✓ No customer/user data in any frame; all app UI in idle states; typing is simulated from a real capture.
D2 ✗ Automate f9 (and f129 region): third-party model name still ghosted (see S5); sidebar etc fine. Enhance/Produce: "AI TIMELINE" thumbnail brand text is the app's own art. Scale: template preview art includes a film-title clapper "FILM TITLE / DIRECTOR JONES" (app art, harmless).
D3 ✓ Real captures, no hand-built UI replica.
D4 ✓ Fonts and images loaded in all sampled frames; no placeholders. Create f9 shows dim wall at frame 0 (intentional fade-in).
D5 ✗ Stock faces and template previews (Create Character/Influencer, Scale woman, watch, Enhance before/after portrait) have unrecorded provenance; V3-STORYBOARD admits this. Unable to verify rights.
A1 ✓/unable to verify: BGM at 0.22 gain, BGM-only RMS about -24.4 dBFS, SFX swoosh +10 to +17 dB over BGM at 50 ms RMS. Taste unverified.
A2 ✓ (measured) SFX land within 0.5 f of target after offset compensation; cues pinned to actual frames (Automate click f42 matches cursor press, snap at f146 matches typing end 50+48*2=146). Create f55/f99 "mid cascade"/"last cell lit" snaps are pinned to targets 60/104 versus lit cells at about beat spacing; unable to verify to the frame.
A3 unable to verify / n.a. (one-shot clips, music is a bed; cuts none).
A4 ✗ No riser->impact->sparkle ending; the clips end with a snap at f103-f146 then 2.6 s of silence in nobgm and the music fade. The storyboard did not adopt that pattern, so ✗ only for the "energy peak at end" (Create/Enhance/Produce/Scale), ✓ for Automate (snap at typing end f146).
A5 ✓ keyboard.mp3 has explicit durationInFrames 94 (Automate); other SFX use default 90 f windows, none exceed 5 s.
A6 ✗ Measured at 50 ms RMS margin over BGM at the cue: Create f55 and f99 snaps +1.0 / +0.9 dB (effectively masked); Automate keyboard +2.6 dB; Scale whoosh-fast (volume 0.5) +3.6 dB; Enhance/Produce f103 snap +5.3 dB; others +10 to +17 dB. Peaks of the snaps are -5.6 dBFS, no clipping, but the Create snaps will not be heard over the music (nobgm versions are fine). Weakest cue: Create f55/f99.
A7 unable to verify timbre (cannot listen). click-camera.mp3 and keyboard.mp3 are named as real foley in CREDITS.md; transition-snap/swoosh are legacy Mixkit "Fast transitions swoosh" types, not synthetic bleeps by name.
A8 ✓ bit-identical video stream between bgm and nobgm on all five clips.
A9 ✓ OUTPUT_AUDIO_OFFSET_F=1.28 and per-file PEAK_F recorded in timeline3.ts and CREDITS.md; verify_sync residual 1.27-1.29 f equals the encoder delay (already compensated in `from`), BGM 0.34 f, no systematic same-direction error in the table. Only 2-3 probe types (swoosh, snap, click, keyboard) were cross-correlated; whoosh-fast measured once.
A10 ✗ SFX come only from the skill bundle, not Freesound; CREDITS.md admits keyboard.mp3, riser-cine, sparkle, whoosh-big have untraceable licence records, and no Freesound credits file. keyboard.mp3 is used by Automate, so Automate cannot be published with a verified licence. BGM "Lily J / Mixkit" licence "not independently re-checked". Others have hashes and Mixkit IDs. The stated reason (Freesound blocked) is in the docs.
Q (aesthetic-rules)
- R1/R3 ✗ Dead time: Create/Enhance/Produce static from about f129 to f192 (2 s of 6.4), Scale f129-f192, with no payoff; R3 rule slower is ok but 1 s hold is enough, minor.
- R2 ✓ Scale deal accelerates (per header); Create cascade is deliberately even.
- R4 ✓ No whole-frame beat pumps seen.
- Q1 ✓ real captures.
- Q2 ✓ Enhance/Produce card text sharp at f39/f69 at 1280 view; Scale tilted board is soft but fine (images only).
- Q3 ✓ no handheld shake seen in sampled frames.
- Q4 ✓ one comet stroke per Create cell (declared deviation: that is the card's own grammar), lime ring on the hero card only.
- Q5 ✓ single main idea per clip.
- Q6 ✓ info-dense Enhance/Produce shots are frontal.
- Q9 ✓ Scale cards land in slots.
- Q11 ✗ Titles are 112/40 px: the 40 px description is above the 32 px floor (3.7%); OK. But in the video content, card descriptions on Enhance/Produce are about 19 px effective ("Upscale, edit, translate...", f69) and Automate chips ("Typewriter text") about 18 px, below the 32 px support floor; the card names are about 24 px. For a 1920 clip shown in a card-sized (about 400 px wide) landing tile the card text would be unreadable. The title and the prompt (about 33 px effective) are the only readable text at tile size.
- Composition ✗ Automate f189: the title "Automate" sits 20 px under the chips row and over a ghost "View Code examples" line (visible behind the "Automate" letters), crowded bottom third.
- Composition ✗ Create f9-f39 title at x=110 over a wall that starts at x about 70-110 at f69 (wall left edge close to the title block; at f129 banner top is only about 40 px under the description).
- Lighting/transition seams: no seam seen. Deterministic render ✓ (framemd5 equal across the two renders).

## V4 (v4-social.mp4, 19.7 s, 1080x1920)

True composition ✓: Root.tsx registers V4Social at 1080x1920, ffprobe 1080x1920 30 fps 590 f; the source recording (1920x1080) is re-framed by a 2.0x cursor-following window, not letterboxed.
P1 ✓ SmartVideo + "AI video & image studio" lockups (f9, f579).
P2 ✓ Describe -> pick model -> choose scene -> plan -> edit.
P3 ✗ "Real app walkthrough. Nothing is generated." is honest, but the bottom-of-screen app copy "Video generation takes 1-3 minutes. The result will appear in your library" (f129) is a live-generation implication; the gallery thumbnail "...13 IS OPEN SOUR..." (f129, f159, f189) shows "OPEN SOURCE" wording, violating the hard constraint (it is the app's own art, but visible, at the bottom of the frame and under the caption). Model rows "Seedance pro I2V Fast / pro I2V / lite / Lite" (f189, f219) name third-party models, which V3 blurred out as unconfirmed.
P4 ✓ documented.
F1 ✓ four studios plus edit are each recognisable; F2 ✓ distinct; F3 ✗ UI body text is tiny at phone size (source 12-14 px UI drawn at 2.0x gives about 24-28 px; descriptions about 20 px; ≈7-9 pt on a phone), so only the captions are readable.
V1 ✓ Inter, #050505, #d9ff00 lock-up. V2 ✓ beat-cut rhythm (6 beats per clip). V3 ✓. V4 ✓.
S1 unable to verify (header says crash-zoom-punch exit, brand-ink-open style open, logo-shrink lockup; the frames show a plain fade-in brand card f9/f39 and a plain lockup f579, no shot-card motion seen at the sampled frames). S2 unable to verify. S3 unable to verify. S4 ✗: the crash-zoom exit scales 1.12x plus 5 px blur on every cut (f39-f69 etc.), a repeated whole-frame effect (R4: whole-frame impact allowed at most 3 times; here 5 clip cuts plus brand cuts, about 6). S5 ✗ the 2.0x enlargement of a 1920x1080 recording means 2x upscaled pixels; frames f129/f189 show soft text. S6 unable to verify.
B1 ✓ 4+30+6 beats, 590 f as coded. B2 ✓ captions match actions at the sampled frames (typing "A lone cyclist" under "Describe it" f129). B3 ✓ lockup holds from f549 to f589 (about 1.3 s at the end: lock 6 beats = 2.9 s). B4 ✓.
D1 ✓ no real user data. D2 ✗ none exposed except the third-party model names. D3 ✓ real recordings. D4 ✓ images loaded; a page heading is clipped at the left edge "toryboard Studio" / "t Studio" (f219-f309, f279) - the 2.0x window cuts the heading, looks like an error.
D5 ✗ stock faces in "Edit with AI" f459-f489 and gallery art; rights unrecorded.
A1 unable to verify taste; BGM 0.2 gain, BGM-only about -24 dBFS RMS. A2 ✓/unable: V4 SFX placed from recorded events with the same offset compensation; no V4 sfx table exists, so I could not cross-correlate; unable to verify to the frame. A3 n.a. A4 ✓ final impact (impact-cine at lockup+14) and sparkle at +40 pinned, per source. A5 ✓ durations explicit (dur) on every SFX. A6 unable to verify per-cue (no table); overall nobgm LUFS-I -22.1, silence gaps 1.3-2.4 s between cues; max -4.8 dB so audibility plausible but clicks (0.35 volume) are likely masked by BGM (V3 click at 0.35 vs keyboard measured +2.6 dB). A7 unable to listen. A8 ✓ identical video stream. A9 ✗ not cross-correlated in the render (DESIGN-SPEC says so); offset constant is the V1 value, so only inferred. A10 ✗ same legacy SFX licence gaps as V3 (keyboard, riser, sparkle untraceable; impact-cine, transition-soft Mixkit records); sparkle.mp3 and keyboard.mp3 used in V4.
Safe areas ✗: the caption pill ("Describe it"... 84 px bold, box about 130 px tall) has its bottom at 150 px from the frame bottom, so it spans about y 1625-1770, overlapping the bottom 250 px platform zone (y>1670) by about 100 px. The top disclaimer "Real app walkthrough. Nothing is generated." is at top:70, 34 px high: inside the top 150 px zone, at risk of covering by username/follow UI, and is the key honesty statement.
Phone legibility ✗/partial: captions (84 px, 4.4% of 1920) read fine at 480 px width; the disclaimer (34 px, 1.8% of height, in a non-bold grey) and all app text do not. Caption pills sit over the gallery filter row and hide part of it (f189 "Pick a model" over "Sor... All comedy").
Q: Q2 ✗ soft 2x upscaled text; Q3 ✓; Q4 ✓; Q6 ✓ 9:16 framing follows the cursor; Q11 ✗ see above. Composition ✗ cursor-follow window cuts UI controls mid-element at the right edge (f129 "A lone cyclist crosses a nec", f189 "Byte" model group header), left edge controls cut ("t to video").

## Must-fix
1. V4 f129/f159/f189 (and f219): "OPEN SOURCE" in the gallery thumbnail at the bottom of the frame ("13 IS OPEN SOUR"): hard-constraint violation; reframe or mask. Same frames show "Video generation takes 1-3 minutes" (f129).
2. V4 safe areas: caption pill bottom 150 px from the bottom edge (y about 1625-1770, overlaps the 250 px zone) and the disclaimer at y about 70-104 inside the top 150 px zone. Move the caption up to bottom >= 260 and the disclaimer to top >= 160.
3. V4 f189/f219: Seedance model names on screen, while V3 Automate blurred the same kind of text as unconfirmed. Decide once; either blur in V4 or un-blur and confirm.
4. V3 Automate f129-f189: the model dropdown blur is a visible smudge with a legible ghost "(Low Reasoning)" label; remove the element properly (mask or crop), and the title is cramped under the chips and over the faint "View Code examples" line (f189).
5. V3 Create f55/f99: snap SFX only +1 dB over the music at the cue (masked); raise the snap volume or lower BGM in the bgm version. Scale whoosh-fast +3.6 dB, Automate keyboard +2.6 dB.
6. V3 Enhance f9-f39 / Produce f9-f69: near-layer pills blurred to unreadable text and not matching the card in view; either show a sharp label or remove.
7. V3 Scale f39: stray cut-off card behind the title at top-left.
8. Licence record: keyboard.mp3, riser-cine, sparkle, whoosh-big have untraceable sources (used by Automate and V4); verify or replace before publishing; BGM licence not re-checked.
9. V4 f219-f309: clipped headings "toryboard Studio" / "t Studio"; shift the window so headings are whole.

## Suggested
- Cut the static tail (f129-f192) of Create/Enhance/Produce/Scale to 1 s or add one new beat; the 2.5 s silence gaps in nobgm confirm it.
- Make Enhance and Produce visually different (they share technique and layout).
- Slow Automate typing to 4-6 characters per second or accept as a stylised choice and note it.
- Replace the "Nothing is generated" disclaimer with a larger bolder line; raise V4 UI legibility (zoom more on the active control rather than 2.0x of the whole panel; record at 2x device scale for the source).
- Re-record V4 sources at 2x DPR to avoid soft text; reduce crash-zoom/blur from 6 cuts to at most 3.
- Master loudness about -23 LUFS is low for web; consider normalising to about -16 LUFS (true peak <= -1).
- Create description "AI-powered generation" is landing copy, but pair with a caption or no claim if the clip is used where no generation is shown.
- Add a V4 SFX table and run cross-correlation like V3.

## Unable to verify
- Anything audible: timbre, taste, whether SFX feel like game sounds (A1, A7), actual audibility (only measured).
- S1-S6 against Gallery reference mp4s, library.json style-keys and demo timing (not available); S2 and S6 entirely.
- Stock image, face and template-preview rights (D5).
- Third-party licences (Mixkit records) and BGM licence.
- V4 SFX sync to the frame and V4 A6 per-cue audibility (no SFX table, not cross-correlated).
- A3 beat-cut error for V3 (no cuts) and for V4 (cut points not re-measured against the render's music).
