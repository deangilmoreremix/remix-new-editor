# Baseline audit (before the change)

**Scope actually executed:** the personalization text pipeline in `remix-new-editor` — the production `PersonalizationComposition` in the production Remotion `Player` (live preview) and the production `captureCompositionFrame` (`@remotion/web-renderer` `renderStillOnWeb`, the same engine as the download) in real Chromium, driven by `harness/`. The baseline is `HEAD` (99ce5bd6) in a separate worktree, measured with the identical harness.

**Not executed** (no source video in the harness — it renders the poster/placeholder frame): source-video selection, business/asset discovery, token resolution UI, template selection, Simple/Advanced mode UI flows, a decoded MP4, audio, batch. See `BLOCKERS.md`.

## Method
For each case the harness mounts the composition at frame 90 (all entrances finished), reads the DOM rectangle of every text run, counts runs that leave the frame, then exports the same frame through the web renderer and saves the PNG.

## Results (text runs outside the frame)

| Case | Aspect | Baseline | After |
|---|---|---|---|
| short name | 16:9 | 0 | 0 |
| medium name | 16:9 | 0 | 0 |
| very long name + headline + offer + CTA | 16:9 | 0 | 0 |
| very long name + headline + offer + CTA | 9:16 | **5** | 0 |
| long URL as headline | 16:9 | **1** | 0 |
| Arabic / Hebrew | 16:9 | 0 | 0 |
| Japanese | 16:9 | 0 | 0 |
| end card, long name/URL/address/CTA | 16:9 | 0 | 0 |
| end card, long name/URL/address/CTA | 9:16 | **7** | 0 |

Raw data: `evidence/baseline-dom-report.json`, `evidence/final-dom-report.json`. Visuals: `evidence/*-before-export.png` / `*-after-export.png`.

Baseline defects seen in the exported frames: a long business name ran off the bottom of the 9:16 frame; a long URL headline was clipped mid-word at the right edge (`…/schedu`); on the 9:16 end card the name took 8 lines, the website line was cut off at both edges and the CTA pill was clipped.
