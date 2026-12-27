# Timeline Editor: hold the last frame / play the video again

Spec: `tests/e2e/wave6-timeline-hold-loop.spec.js` (real Chromium, real Timeline Editor, real Piper voice, real Export tab, no paid host contacted).
A 3 s test video is selected, an 11 s line is generated, Video length is set to Flexible (up to 10 s), and "Hold the last frame" (then "Play the video again") is chosen.

- `freeze.mp4`: the extra seconds are the clip's last frame (time code 00:00:02.917 on the picture); frames 1 s apart there are identical.
- `loop.mp4`: the clip plays again from its first frame; the extra seconds keep moving.
- `results.json`: ffprobe lengths and frame comparisons. `*-fit-controls.png` shows the fit controls in the Timeline Editor window.
- Limit: for the looped add, pressing Undo did not change the timeline in this run; the held-frame add undoes in one step.
