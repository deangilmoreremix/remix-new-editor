# Slice duck2: closing the open gaps of slice-duck (live ducking engine)

All numbers below were measured in real Chromium (Playwright, `/opt/pw-browsers/chromium`) with the real Remotion Player and an AudioWorklet that taps what reaches the
output on the audio thread. Harness: `harness/duck.mjs` (stall test), `harness/duck2.mjs` (transport, autoplay, leaks), `harness/duck-export.mjs` + `harness/duck-export-compare.py`
(export vs plan vs live). Raw data: `evidence/duck2/*.json`.

## (a) Footage with a Smart Speech hold now uses the envelope engine
- `PersonalizationComposition.tsx`: `envOn` no longer excludes `hold`. The footage's own sound is planned as envelope windows in composition frames (`holdSound`/`mainSound`):
  `freeze` stops the sound where the picture freezes; `loop` makes one window per pass of the loop. The windows sit OUTSIDE the `Loop`/`Sequence` that draw the picture
  (a first attempt inside the Loop remounted the sound on every pass: audible dropouts of 40-80 ms, found by the dropout scan and fixed).
- Side effect that is a fix: with `loop`, Remotion's volume function received the loop-LOCAL frame, so a duck window at 4 s never fired after the loop restarted at 3.7 s
  (measured, legacy: floor stays 0.97 of full level instead of 0.30). The envelope uses composition frames like the export's soundtrack mix, so the duck lands at 4 s.
- Stall test (footage's own sound, duck 0.7 over 0.5 s before 4 s, main thread blocked from frame 111). Worst drop in any 50 ms bin (smooth ramp = -0.07..-0.08):

| hold | path | stall 0 ms | 600 ms | 1500 ms |
|---|---|---|---|---|
| loop (3.7 s picture) | legacy | -0.067, floor 0.98 (never ducks) | -0.227 | -0.399 |
| loop | envelope | -0.085, 9 ramp bins, floor 0.30 | see note | see note |
| freeze (5.5 s picture) | legacy | -0.254 | -0.257 (17 ramp bins) | -0.309 (34 ramp bins) |
| freeze | envelope | 9 ramp bins | 9 ramp bins | 9 ramp bins |
(the freeze drops of -0.19..-0.22 at t=5.5 s are the sound ending where the picture freezes, by design). Plain footage / track, 0/600/1500 ms: -0.081 each, 9-10 ramp bins.
- Note, loop with a stall: the stall begins at frame 111, exactly the loop restart. Remotion pauses the timeline while the restarted picture buffers, so the ramp is played again
  from the timeline position (ramp bins 14, a 0.6 bump, floor 0.22) and one ~20 ms dip (0.06 of full level) remains at the restart. That is the picture waiting, not the ramp collapsing;
  the old path stepped the whole ramp. A stall elsewhere does not do this (freeze, plain: none).
- Restart without a hole: React runs every effect cleanup before the new effects, and a busy main thread can leave 20-60 ms between them. A restarted source now keeps the old one playing until the new one runs (max 50 ms); a re-anchor that did not move the sound (< 40 ms) keeps it running; a buffering flicker < 150 ms no longer cuts the sound. Dropout scan (bins < 20 % of neighbours) on hold runs: empty after the fix (was 4 bins in each run before).

## (b) Large files and files decodeAudioData rejects: streaming path
- Over 80 MB (counted while reading when there is no content-length; the body is cancelled, so the file is never held in memory) or rejected by `decodeAudioData`: the sound goes through an `<audio>` element + `MediaElementAudioSourceNode` into the same envelope gain and the Player's master gain. Same hold-steps envelope, seek/rate/loop/trim handled; drift pulled back above 150 ms; `crossOrigin='anonymous'` so a source without CORS raises a load error (then the old Remotion path plays) rather than playing silence through Web Audio.
- Measured: a real 88.2 MB, 1000 s WAV served by a Range-aware local server (2 requests: the cancelled fetch, then the element) and the small file forced through the element path (`__PZ_AUDIO_MAX_BYTES__ = 0`): stall 0/600/1500 ms all give worst drop -0.082, 9 ramp bins, floor 0.30, held low 2.02 s. Same as the decoded path.
- Bounded: a loop that skips the start of the file (trim > 0) cannot use the element's own loop, it jumps back on `ended` (a short gap at each repeat); the element start is not sample-accurate (the gain ramp is). Not tested: a real undecodable-but-playable container (none available); the `decodeAudioData` rejection path is exercised through the size limit and the forced setting only.

## (c) Export audio unchanged and equal to the plan
- The export never enters the new code (`useRenderingSafe` -> engine off; `mainSound()` returns null while rendering); `git diff` shows no change in `localAI/audio/*` or the export modules.
- Real export (production `exportPersonalizedVideo`, 1920x1080, 10 s, steady 440 Hz track ducked 0.7, AAC) decoded with ffmpeg, 133 ms Hann windows, vs the plan's per-frame gain (`trackGainAt`):
  the export is a ZERO-ORDER HOLD of each frame's gain (max error 0.09 dB, best lag -1 ms). The first engine used a linear curve between frame samples = 16 ms early and up to 0.48 dB off on the ramp. Fixed: the engine now schedules one `setValueAtTime` per frame (`holdSteps`, repeated values dropped).
  After the fix: live engine's played audio vs plan max 0.131 dB (rms 0.016), live vs export max 0.114 dB (rms 0.027 dB), offset 3 ms. The 0.1 dB target is missed by 0.014 dB at one frame, within the resolution of the 10 ms-RMS tap; lag is ~0 (a few ms, 1 ms search step), not exactly 0.

## (d) Autoplay, transport, cleanup (envelope vs legacy, `duck2.mjs`)
- Defect found and fixed: the Player's volume slider (`setVolume(0.5)`) was ignored by the engine (ratio 1.00 instead of 0.50); the legacy path gave 0.50. The engine now multiplies Remotion's `mediaVolume`; re-planned when it changes. After: 0.50.
- Mute 0.0, unmute 1.00; seek while playing: longest silent run 0 bins; seek while paused: silent, then play = 1.00; rate 2: 119 frames per 2 s, level 1.00; plan change mid-play (depth 0.7 -> 0.3): level in the window 0.70 as expected.
- Cold start. This headless Chromium starts an AudioContext as `running` even with `--autoplay-policy=document-user-activation-required` (the policy is not enforced here), so a genuinely blocked first start could not be observed. Simulated by holding the context suspended (resume disabled) while the Player auto-plays: no sound (0) while held, timeline runs; once allowed, ONE source starts at level 1.00 (not doubled, not silent). The legacy path stays silent after the same release (ratio 0). A suspend/resume while playing: silent while suspended, level 1.00 after.
- Cleanup: removing the track while playing: silent, source ended 1/1, the engine's gain disconnected (2 gains created = Remotion's master + ours, 1 disconnected, same as legacy). Player unmount: silent after 400 ms; the shared context is closed by Remotion (state `closed`); no source left running of ours.

## Not done / caveats
- The first user gesture in a real browser with a strict autoplay policy was not reproduced (see above); only the held-context simulation.
- Loop hold + stall exactly at the loop restart: ~20 ms dip remains (picture buffering).
- Streaming trim+loop gap, no real undecodable-container sample, Firefox/Safari not run.
