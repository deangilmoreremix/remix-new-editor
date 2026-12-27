# Timeline Editor: hold the last frame / play the video again

Spec: `tests/e2e/wave6-timeline-hold-loop.spec.js` (real Chromium, real Timeline Editor, real Piper voice, real Export tab, no paid host contacted).
A 3 s test video with an audio track is on V1, a second 2 s clip (also with audio) sits at 6.5 s, the first clip is selected, an 11 s line is generated, Video length is set to Flexible (up to 10 s), and "Hold the last frame" (then "Play the video again") is chosen.

- `freeze.mp4`: the extra seconds are the clip's last frame (time code 00:00:02.917 on the picture); frames 1 s apart there are identical.
- `loop.mp4`: the clip plays again from its first frame; the extra seconds keep moving.
- `results.json`: ffprobe lengths and frame comparisons. `*-fit-controls.png` shows the fit controls in the Timeline Editor window.
- Undo / redo (`results.json`, log lines "undo 1" and "undo/redo clip cards"): ONE undo removes the held frame / looped pieces and the narration (freeze 6 -> 4 clip cards, loop 9 -> 4) and the second clip goes back to 6.5 s; ONE redo brings them back (4 -> 6 and 4 -> 9) and the second clip to its moved place.
- Ripple (log line "ripple"): the second clip (picture and its sound) moved right by exactly the scene's new length (freeze 5.233 s, loop 5.033 s, read from the clip cards), and the exported file is as long as that clip's new end (freeze 13.733 s, loop 13.533 s by ffprobe, audio within 0.02 s of the video).
- Cause of the old loop-undo failure: the media backfill's background `UPDATE_ASSET` (pruning a stale processing job) was an undo step, so after every Undo it re-pushed the restored state and cleared Redo. Fixed in `workspace-history.ts`.
- Note: the fit status line shows an estimate ("Scene extended 4.3 s"); the scene that was added is longer (about 5.0 s) because the narration actually added is longer than the estimate. Narration and scene end within 0.1 s of each other.
