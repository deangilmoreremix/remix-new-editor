# Slice final21: live audio after a main-thread stall (measurement defect), exact bidi overrides in the exporter

Base `f7480b889`, Remotion 4.0.540, no package change, no change to `hyperframes` / `renderCompat` / shatter designs. Real Chromium (headed Xvfb + PulseAudio null sink + parec for audio; headless for stills). The machine was shared with other agents, so single numbers carry some noise. Evidence: `evidence/final21/`.

## 1. Live voice-over after a 500 ms stall: the voice-over is NOT late; the analysis anchored on the wrong thing. No product change.

Method: `harness/browsers/live-audio.mjs` with `STALL_MS=500@2800`, then `analyze-live-audio.py`.

Cause found. The old analysis takes video t=0 from the voice-over (2 kHz pip, or when the pip is lost the 400 Hz carrier onset minus 0.1 s). After a stall the Player's frame clock catches up to the wall clock (about frame 100) and the voice-over `<Audio>` mounts there; `@remotion/media` seeks it to media 0.33 s (trace: first voice-over chunk is media 0.43 to 0.47, scheduled "now", its first buffer cut at offset 0.029), i.e. it joins in sync and skips what it missed, including the pip. The carrier-onset fallback then assumed media 0.1 s, which lands 0.23 to 0.29 s late and every later number (fade at 0.05/1.15 s, duck ramps +200/-200 ms, best shift -0.27 s, rmse 0.052) is that mis-anchor. Re-anchored on the MUSIC (new `T0=music` mode of the analyser: loop tone switch 1000 to 1500 Hz at media 2.0 s), the same recordings give the export's values. Cross-check: the voice-over fade-out (ends exactly on time) and the 400 Hz AM phase (a peak at media 0.5625 s heard at music t=3.57 s, i.e. media 0 at 3.005 s) agree with the music anchor.

Before / after, same 3 stall recordings (stall at 2.8 s, 500 ms), export in brackets:

| run | fade 10/90 % (s), export 0.25/1.45 | duck ramps (s), export 2.95/6.25 | music rmse (export 0.0056) | best clock shift (s) |
|---|---|---|---|---|
| a, old anchor | 0.05/1.05 | 3.15/6.05 | 0.0700 | -0.27 |
| a, music anchor | 0.25/1.45 | none/6.25 | 0.0244 | +0.02 |
| b, old | 0.05/1.05 | 3.05/6.05 | 0.0704 | -0.27 |
| b, music | 0.25/1.45 | none/6.25 | 0.0207 | +0.02 |
| c, old | 0.05/1.15 | 3.15/6.05 | 0.0571 | -0.29 |
| c, music | 0.25/1.45 | none/6.25 | 0.0286 | +0.03 |

What remains real after a stall: the gain is written from the main thread (`@remotion/media` sets `gainNode.gain.value` per frame), so while the thread is blocked the gain stays where it was. The music duck attack (2.7 to 3.0 s) is frozen at 0.46 for the stall (trace: gain 0.464 at ctx 2.88, then 0.24 at ctx 3.41) and arrives as one step, hence "none" for the down ramp and rmse about 0.02 to 0.03 instead of 0.006. The voice-over skips the first 0.33 s (it joins at the correct media time). Neither can be repaired from the product: the gain node and the scheduler are inside `@remotion/media`, and ahead-of-time gain automation would need its internals. `audioClockLeadFrames`, `WarmAudio`, the volume callbacks and `audioMix` are unchanged.

No stall (2 runs, no regression, code unchanged): run b fade 0.25/1.45, ramps 2.95/6.25, rmse 0.0062 (both anchors); run a rmse 0.0099 (music anchor; 0.0196 with the voice-over anchor because the voice-over was about 70 ms behind the music on that busy-machine run). Export unchanged (rmse 0.0056 / 0.0041, best shift +0.01 to 0.02).

Harness change: `analyze-live-audio.py` `T0=music` mode (documented in the file).

## 2. Typed LRO / RLO drawn exactly (was LRE / RLE), h-lro 72 -> 0 hot px

The exporter (`@remotion/web-renderer`) segments text into words (Intl.Segmenter), positions each from the DOM and draws it with `fillText` as its own token; it ignores `unicode-bidi: bidi-override` and the control characters, and a lone ZWJ in front of a letter becomes a token of its own. So an override cannot be handed to the canvas. Fix (`OutlineStrokeUnderlay.tsx`): `resolveLevels` can report the override that forces each character; `analyzeRuns` returns it as `forced`; `realRuns` writes each forced word in its on-screen order (`overrideRun`): reversed for RLO with the brackets mirrored (an RLO character sits at an odd level), kept for LRO, inside a left-to-right isolate; a group of right-to-left letters is written reversed in an isolate of its own (browser and canvas put it back in order), Arabic letters as presentation forms chosen from the letters around them (lam-alef ligature included), built at run time from U+FE80..FEFC and their NFKC decompositions. The original control characters stay in the text, so the browser still lays the words out as the override says, and the SVG stroke copy (drawn by the browser) is exact. A LRO in a text with no right-to-left letter is left untouched. `neutralizeBidiOverrides` is no longer called (kept exported); the three call sites (headline layers, caption cues, studio caption words) now draw the true override.

Real Chromium, preview (live Player) vs export still, `harness/final18check.mjs` (27 cases, 5 new: h-lro-latin, h-rlo-ar, h-lro-nested, h-rlo-digits, cap-rlo, cap-lro-ar, studio-rlo), limit 60 hot px: 27/27 pass. h-lro 72 -> 0, h-rlo 0, h-unterminated 0, new override cases 0, studio-rlo 53 (word-per-paragraph captions), all others as before (0 to 15). Without the rewrite (true overrides, exporter ignoring them) h-lro 1805, h-rlo 3248.

String table (browser draws the original vs the exporter-view rewrite, `bidiprobe.mjs`): the 104 table `bidiprobe-cases.json`: 0 wrong. The 67 table `bidiprobe-cases2.json`: 4 wrong (was 0): all four are an LRO over Arabic letters (`خدمة ‭(خدمة)‬ خدمة`, `‭(خدمة) [x]‬`, `a ‭خدمة (b)‬ c`, `‭خدمة ≤ خدمة‬`, 700 to 1250 px). New `bidiprobe-cases3.json` (16 override strings: Latin, digits, Arabic, Hebrew, nested, unterminated): 4 flagged. One is a failure of the probe's own model on plain text (`Save (20%) today now` with no control at all gives the identical 561 px, inverted rewrite equal), one is a sub-pixel word shift (571 px, looks identical, plain text version 122) and two are LRO over Arabic again (2559 / 2652 px). Cause of the Arabic ones: a forced-LTR Arabic run is shaped by the browser with LTR direction (advances about 0.6 px per word wider at 40 px, measured 89.2 vs 88.6) and the presentation-form string is shaped like normal RTL text; the glyphs are the same but sit up to about 2.5 px apart. In the product the preview and the export draw the same rewrite, so they agree (h-lro 0 hot px); only the comparison with a browser-drawn true LRO over Arabic letters shows the shift. NOT met: "67 table 0 wrong".

## Tests and checks
`bidiLevels.test.ts` (+5: forced analysis, RLO reverse and mirror, LRO order, Hebrew and Arabic presentation forms, realRuns wrapping, never throws), `StudioCaptionLine.test.tsx` (override test rewritten). `npx eslint --quiet` on the changed files clean; `npm run check:docs` up to date.

## Proposed matrix row changes (not applied)
- Live preview audio, voice-over after a stall: "starts 0.2 to 0.3 s late" -> measurement artefact (analysis anchored on the voice-over); voice-over joins at the correct media time (skips the missed 0.33 s). Residual: gain automation is frozen while the main thread is blocked (duck attack arrives as a step, rmse 0.02 to 0.03); needs `@remotion/media` internals.
- Bidi: typed LRO / RLO exact in the exporter (h-lro 72 -> 0); LRO over Arabic letters differs from a browser-drawn override by up to about 2.5 px letter placement (presentation forms), the probe flags it.

## NOT done
Surviving a stall in the gain automation; the 4 + 2 LRO-over-Arabic table strings; overrides that span wrapped lines (the override state is not carried into the next line's block); Hebrew and other scripts were checked only in the table; per-word strokes still use the ring for text with an explicit control; Firefox / WebKit; listening.
