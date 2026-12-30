# Slice final16: export verified beyond 30 fps / 16:9 / tone audio

Branch `worktree-agent-a35f5dd810b6f0cd6`, from `de5bcb740`. Remotion 4.0.540, no `package.json` change, no product source change (nothing needed fixing), so no new unit tests. Harness only: `harness/mp4matrix.mjs`, `ecanalyze.py`, `aspectanalyze.py`, `srcanalyze.py`, `gen-round9-media.sh`; `harness/main.tsx` gained `__exportOpts` (production export with gif / codec / cancel options), `__am`, `__ec`, `__entr`, `__heap`. Numbers: `EXPORT_VERIFICATION.md` "Round 9", files in `evidence/round9/`.

## What was verified (real Chromium 158, production export, ffmpeg-decoded)
- Logo delay: 24, 25, 30, 60 fps, 8 full MP4s. Analytic ghost frames {3,4}, {3,4}, {4}, none; the decoded logo opacity follows `card x entrance` within a mean 0.017 to 0.049 (max 0.164); delay 2 removes the ghost at 24, 25 and 30 fps in the decoded files; the decoded delay-2 curve is shifted 1, 1, 1, 2 frames like the analytic one.
- 9:16, 1:1, 4:5 at 720p and 1080p: exact sizes, frame counts, 3.000 s video, 0 decode errors, MAD vs still 1.1 to 1.9.
- Source clip with click and flash marks: audio/video skew 0.0 frame at 24, 30 and 60 fps (click correlation offset within 0.05 ms), trim and speed within 6 ms (0.18 frame); mix (music fades and volume points, ducking, voiceover, video fades) within 0.016 of the `audioMix.ts` gain curves; live Player and `PersonalizationPlayer` recorded from a null sink track the same curves within a 10 ms best shift.
- Cancellation (signal, `cancelActiveExport`, early, late): clean, settles in under 40 ms, next export runs, heap and RSS level, no worker or extra target.
- WebM (vp9, vp8) and GIF each decoded.

## Proposed matrix row changes (not applied)
- Export frame rates: "30 fps only" becomes "24, 25, 30, 60 fps verified for the end-card delay in decoded MP4s".
- Export aspect ratios / resolutions: 9:16, 1:1, 4:5 at 720p and 1080p verified (decode, size, frame count, MAD vs still).
- Audio / video sync in the exported MP4: Done for a source clip with click track (0.0 frame), trim and speed included; "real speech/music" stays Partial (synthetic speech-like carrier).
- Audio mix and ramps vs the preview clock: export within 0.016 of the gain curves; live ramps within about 0.1 s (product player) and 0.01 s (plain Player) of them; the older "ramps 0.1 s late" note is obsolete for the plain Player.
- Cancellation: Verified (4 modes). WebM and GIF through the production export: Verified on one case each.

## Not done
Real human speech or commercial music; Safari, Firefox, WebKit for these cases; real GPU / hardware encoding; listening; sources at 24 or 25 fps; clips longer than 8 s; cancelling during the library-animation second pass; GIF through the UI.
