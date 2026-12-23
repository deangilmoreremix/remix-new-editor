# Slice final1 report

Branch `worktree-agent-a379ffafcd6e86756`. Real Chromium throughout (headless for stills/exports; headed Xvfb + PulseAudio null sink + parec for live audio). Evidence under `docs/remotion-upgrade/evidence/final1/`.

## 1. Live preview audio timing (fixed in the preview path; dropout root cause found, not fixed)

Findings (product `PersonalizationPlayer`, `?product=1` in `harness/browsers/live-audio.mjs`):
- Two separate effects were mixed up in the earlier "ramps ~0.1 s late" number (max err 0.167 of 0.4):
  1. The gain callbacks are evaluated from the frame clock, while Remotion only re-anchors the audio clock when it drifts more than `getAudioSyncAnchorTolerance` (about 0.3 s + device latency). Every ramp therefore trailed the sound by about 0.11 s (best-fit clock shift 0.11 s before, 0.02 s after).
  2. When the voice-over `<Audio>` mounts at 3.0 s, a delay-playback handle makes the Player emit `waiting`/`resume` and re-anchor every track: a measured ~0.11 s music dropout. (Recorded earlier; export has none.)
- Fix: `preview/audioClock.ts` (`audioClockLeadFrames`) plus 1 hook in `PersonalizationComposition.tsx`: the `volume` callback is evaluated at the audio-clock frame. Zero while rendering, so exports are unchanged.
- Also kept: a muted `WarmAudio` copy of late-starting tracks in the preview only (zero when rendering).
- Re-recorded (3 runs: before / after-run1 / after-run2): music max error 0.167 -> 0.033 and 0.037 (export 0.021); mean 0.014 -> 0.0038; rmse 0.0246 -> 0.0072; best clock shift 0.11 s -> 0.02 s (export 0.02 s); dropouts metric (10 ms RMS silences while music should sound): none in both after runs. VO-to-music spacing at the loop-tone/VO carrier 1.10 s (expected 1.10; before 1.27). Ducking depth 0.300, recovery 1.000.
- Caveat, honest: the 0.11 s dropout was reproducible before; after the change my analysis finds no dropout run, but I did not isolate whether that is from the warm copy or from the changed re-anchor timing. Listening by a human was not possible here (recording via parec only). Evidence: `evidence/final1/audio/{before,after-run1,after-run2}`, `relative-timing.txt`.

## 2. Mixed-direction text outline (done)

`strokeUnderlayEligible` now accepts mixed LTR+RTL (single `<text direction>` so the browser bidi runs the whole line; word entrance via per-word `<tspan>` fill/stroke opacity, new `rowWords` prop). Verified with `stroke2check` cases `mixed-*`: 18/19 pass; whole-frame MAD 0.2 to 0.5, stroke p95 6.40 px vs 6.5 requested, 0 spikes/holes. The one failing check (mixed gradient at frame 90, stroke-thickness p95 7.0) fails identically on the existing non-mixed `rtl-ar-grad` path and preview vs export MAD passes; likely measurement artifact (not proven). NOT done: mixed text with character stagger or justified still uses the ring. Evidence: `evidence/final1/mixed/`.

## 3. Gradient text + character stagger (fixed, preview and export)

Reproduced: Chrome `background-clip:text` does not reach into the `inline-block` unit spans, and the web exporter showed all units at full opacity at entrance frames (a pre-existing export bug as well). Fix: per-unit gradient (`preview/unitGradient.ts`, measured unit offsets) on an inner span; the block no longer carries the gradient. `harness/gradstagger-verify.py`: 8/8 pass; whole-frame MAD 0.09 to 0.62, text-region MAD 2.05 to 3.03, lit-pixel ratio 1.00 to 1.03. Only row layouts (`drawLines`) are covered. Evidence: `evidence/final1/gradstagger/`.

## 4. `@remotion/effects` and `fitText`

Probe (`harness/fx-probes.tsx`, image/solid, preview vs export; noise floor 0.06): cornerPin 0.0 (effect 45.1), tile 0.0 (no visible effect on a picture), chromaticAberration 0.0, pixelate 0.0, scanlines 0.0, duotone 0.0, halftone 0.0, gridlines 0.0, starburst 0.34. All parity-safe at the effect level.
- Implemented end to end: Look > Stylize (RGB split / scanlines / pixelate) with strength. `LookSettings.stylize?` optional (old projects unchanged), `normalizeLook` validates, UI in `LookPanel`, `lookStyleEffects.ts` passes official effects to the footage `<Video>`/`<Img>`. Verified in real Chromium: poster path (blurred 8 px compare, floor 0.19): rgb parity 0.27, scanlines 0.31, pixelate 0.15. Real MP4 export of footage (`final1fx.mjs`, `quality-busy.mp4`, preview vs ffmpeg-decoded export frame, floor 1.02): rgb 1.39, scanlines 1.94, pixelate 1.29; effect strength preview/export 10.0/10.3, 29.0/29.7, 5.8/6.0. Unblurred scanlines differs because the preview is half resolution (line period 3 px vs 6 px, same pattern at the same scale).
- Not implemented (not worth it): cornerPin (CSS perspective/rotation already exports), tile (no effect on pictures), duotone (hard 2-colour threshold; the Look already has grayscale/sepia/hue), halftone/gridlines/starburst (decorative, nothing the product's library lacks; starburst not exact 0.34).
- Limits: Stylize does not apply to the cut-out and focus backdrops; the still editor `StaticLookFx` is CSS only (no stylize preview there); needs WebGL2.
- `fitText`: stays `custom-equivalent` (21-string comparison in `evidence/docsapi/layout-compare.json`); the official one cannot wrap CJK/Thai/hyphens or keep line breaks, so not a drop-in.

## Proposed matrix row changes (not edited)
- TYP-002/TYP-004: mixed-direction true stroke done (not stagger/justified); gradient+stagger fixed in preview and export.
- Audio (live preview): gain follows the audio clock; error 0.167 -> ~0.035; dropout cause documented.
- New row: Look > Stylize, verified preview==export on poster and MP4 footage.
- effects audit: cornerPin/tile/duotone/halftone/gridlines/starburst not-worth with probe numbers; fitText custom-equivalent.

## NOT done
Firefox/WebKit, human listening, mixed + stagger/justified stroke, Stylize on cutout/focus backdrops and still editor, Remotion-internal buffering dropout (worked around, not removed).
