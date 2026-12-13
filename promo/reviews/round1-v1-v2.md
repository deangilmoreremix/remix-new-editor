# Independent review round 1: V1 hero and V2 feature reel
Reviewer: fresh-context general-purpose subagent following references/final-review.md and aesthetic-rules.md (it could not write the file; this is the lead's condensed record of its hand-back, nothing added). It could not listen to audio; Gallery reference mp4s were unavailable.

Counts: V1 5 x (P3, S5, D5, A10, AR-R2); V2 14 x (P3, F3, S5, B1, B3, D1, D5, A6, A10, AR-R3, AR-Q6, AR-Q8, AR-Q11, AR-C2). Unable to verify: S2, S6, all Gallery comparisons, listening.

Measurements: V1 music -19.2 LUFS / -0.5 dBTP; V1 nobgm -17.6 / -1.4; V2 music -19.0 / -0.7; V2 nobgm -18.7 / -1.9; no clipping. SFX offsets 1.27-1.29 f (documented encoder delay), BGM +0.34 f. Kick-vs-cut error within 2.3 f (indicative). A8: V1 picture bit-identical across versions; V2 69 of 1593 frames differ at md5 level (3D carousel, PSNR >= 46.3 dB).

V1 findings: P3 f297-440 typed prompt + tower clip reads as cause and effect; label said "EXAMPLE FROM THE GALLERY" not "sample"; tagline "DESCRIBE IT. DIRECT IT." is invented copy and "direct" implies Director. S5 f153-225 chips sliced at the edges. D5 clip and stock image rights unverified. A10 four SFX untraceable. AR-R2 wall cadence constant. Extra: 3-frame cadence stutter in the clip; 12 black frames f108-119.
V2 findings: P3 f864-998 Backlot is a local OpenMontage tool, not part of the app (no route found). F3/Q11 f819 Camera/Lens fields ~12 px; f1170 tool names 12-14 px. S5 f1134/f1170 title and pill cover the first grid card; f940/f998 caption overlaps script. B1 storyboard says 12 tool cards, frames show 9. B3 carousel still rotating at the cut. D1 "sample project" label missing on Backlot; example-image pill only from f1134. A6 keyboard ~6 dB under BGM. AR-R3 typing 2 f/char. AR-Q6 Edit deck oblique, unreadable names. AR-Q8 no roll-call. AR-C2 "Eight steps, one board." abstract slogan.

## Fix log (lead)
| item | action | evidence |
|---|---|---|
| V1 P3 label | chip now "SAMPLE CLIP, NOT GENERATED" (`src/shots/PromptShot.tsx`) | re-render |
| V1/V2/V5 invented tagline | lockup tagline is the app's own kicker "AI VIDEO & IMAGE STUDIO" (`src/shots/LockupShot.tsx`) | re-render |
| V2 P3/D1/S5(940,998) Backlot | shot removed; reel is 48 s; later cuts renumbered (`src/timeline2.ts`, `src/V2Feature.tsx`); Backlot SFX removed | re-render |
| V2 S5 f1134/f1170 | deck shifted right (`shiftX=170`), pill moved left, example-images pill visible from frame 8 (`src/shots/DealShot.tsx`) | still at deck frame 100 |
| V2 A6 | keyboard volume 0.6 -> 0.85 | re-render + verify_sync |
| V2 B1 doc | storyboard note: 9 tool cards (see V2-STORYBOARD.md) | doc |
| open (not fixed) | V1 S5 chip slicing, V1 clip cadence stutter and black frames, V2 carousel rest, V2 Edit deck text size (F3/Q11), V2 typing 2 f/char, V2 Q8 roll-call, D5 image rights, A10 licences (four SFX untraceable; BGM licence not re-checked) | listed in portable-manifest.json |
