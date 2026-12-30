# Slice final36: exported audio with real speech, bidi residues, Firefox / WebKit re-run

Base `3b6b688a7` (Round 14). Remotion 4.0.540, no package change. Real Chromium 158 for audio and bidi, Firefox 162.0.1 and WebKitGTK 2.52.6 for part 3. Evidence `evidence/final36/`. No AI or paid calls (eSpeak-ng speech, a real music excerpt from a local mp3).

## 1. Audio

### 1a. Live duck ramp frozen by a main-thread stall: NOT mitigable without hooking Remotion. Nothing changed.
Re-read `@remotion/media` 4.0.540 (`dist/esm/index.mjs`): each `<Audio>` creates its own `GainNode` inside `createAudioIterator` (line 1040, a closure local), and the only writers are `gainNode.gain.value = ...` in `setMuted` / `setVolume` (lines 1388, 1396), which run when React renders a frame with a new `volume`. The node is not returned, not on a ref, not in a context. `sharedAudioContext` exposes only the MASTER gain (all tracks), which cannot duck the music alone. Same conclusion as final24 section 3: scheduling `setValueCurveAtTime` ahead needs the node, obtainable only by patching `AudioContext.createGain` globally and guessing which node belongs to which track (nothing ties a node to the `volume` callback of a track), i.e. a fragile hook into private code; a private gain graph for the preview would be a second audio engine and not the export's `audioMix` path. I did not implement a prototype, so there is no new live measurement; the final21 numbers stand (500 ms stall: duck attack arrives as one step, music rmse 0.02 to 0.03 against 0.006 without a stall). The exact limit: the live Player's gain automation is only as continuous as the main thread. Needs an upstream gain/ramp API.

### 1b. Exported audio against the source with real speech (measured)
`harness/browsers/audio-export-speech.mjs` exports (production `exportPersonalizedVideo`, headless Chromium) a 12 s project three times (music only, voice only, mix) and `analyze-export-speech.py` compares the decoded AAC with an expectation computed independently from the spec (linear fades, loop, duck), not from the product's gain functions. Music: 4 s excerpt of a real track, volume 0.8, fade-in 1.5 s, fade-out 1.5 s, loop. Voice: eSpeak-ng sentence (9.1 s file, trimmed to 6 s at start 3.0 s), fade-in 0.5 s, fade-out 1.0 s. Duck level 0.3, attack 0.3, release 0.6. Full output `evidence/final36/audio/analysis.txt` (stereo decoded and averaged; ffmpeg's own mono downmix would add 3 dB, and a mono file up-mixed by ffmpeg loses 3 dB; both were avoided).

| Measure | Expected | Exported |
|---|---|---|
| Content alignment (cross-correlation), music and voice | 0 ms | 0.00 ms, and 0 samples of shift in each of the 6 windows between the loop seams |
| Music gain over 572 windows of 1000 samples: mean dB error / rms | 0 | -0.05 dB / 0.31 dB (gain >= 8 % of source: rms 0.19 dB, max 1.56 dB at 0.15 s) |
| Voice gain (fade-in 3.0 to 3.5 s, fade-out 8 to 9 s), gain >= 10 %: mean / rms / max | 0 | -0.09 dB / 0.42 dB / 4.11 dB (3.04 s, first frame of the fade, gain 0.08) |
| Fade curve timing (best shift of the expected music fade) | 0 ms | +14 ms (the gain is a per-frame step, half a frame = 16.7 ms) |
| Ducking depth (music inside the mix, 3.3 to 8.7 s) | -10.46 dB | -10.41 dB |
| Duck attack / release mid-point | 2.857 s / 9.300 s | 2.862 s / 9.301 s (+5 ms / +1 ms) |
| Recovery after release (10.0 to 10.4 s) | 0 dB | 0.00 dB |
| Music loop seams (4 s and 8 s), max sample difference to the expected waveform within +-10 ms | - | 0.043 and 0.179 (peak 0.34); elsewhere 0.032 to 0.090 (AAC and the gain steps) |
| Whole-track waveform SNR | - | music 20.9 dB, voice 26.1 dB (AAC) |

The seams are sample exact (no shift); the 8 s seam shows twice the usual AAC error in 20 ms, not investigated. The voice was not checked perceptually (no listening). The live Player was not re-recorded in this slice.

## 2. Bidi (real Chromium, preview Player vs export still, gate unchanged: <= 60 hot px, glyph agreement <= 2 px)
New 56-case suite `harness/final36check.mjs` (plain mixed-direction rows without any override, LRE / RLE / LRI / RLI / FSI embeddings and isolates, each as plain headline, word, per-word, per-char entrance, caption cue, studio caption). Baseline on the unchanged code: 42 pass, 14 fail. Now: 52 pass, 4 fail. The 59-case final27 suite (forced overrides, kerning, captions): see "Checks".

Found and fixed:
1. **`1,234.5` was cut in two by the number isolate** (`businessLayout.ts`, `NUMBER_RUN`): the regex had no comma, so only `234.5` (it holds a ".") was wrapped in the LRI...PDI isolate and the preview drew `234.5,1` in a Hebrew or Arabic sentence while the export drew `1,234.5`. A comma directly before a digit now belongs to the number. Hebrew rows with such a number: export vs preview 3081 -> 0 hot px (plain, word, per-word), 1572 -> 1217 (per-char, still above the gate, see below).
2. **Numbers and brackets in a left-to-right run of a right-to-left paragraph** (`RunAnalysis.ltr`, `realRuns`): the exporter draws a word as one token anchored at the paragraph side, and its canvas advance for `1,234.5` is narrower than the browser's box (about 0.5 px per character at 97 px), so the glyphs sat 2 to 4 px off. Each such digit, separator or bracket (resolved at an even level by `resolveLevels`) is written in its own `direction: ltr` span (no `unicode-bidi`, ordering and shaping unchanged, Arabic-run numbers keep their letter-spacing runs). `שלום 1,234.5 עולם`: 726 -> 0 hot px, `שלום עולם 12,345 [x] שלום` 72 -> 0. Unit modes do not nest the spans; a unit made only of such characters gets `direction: ltr` itself (`MotionText.ltrOnly`).
3. **Explicit embeddings and isolates in word and unit entrance** (`analyzeRuns` / `openAtLines`): the "controls still open" carry that overrides had now also covers LRE, RLE, LRI, RLI and FSI, and a text with one uses the plain inline unit path. `Save RLE(20%) today only PDF now`: word / per-word / per-char entrance drew `Save (20%) today` / `)20%( today` against the plain `today (20%)` (13 glyphs off, 8000 hot px); now 0 glyphs off (22 hot px of ink). A zero-width isolate control directly before a character is part of that piece, so a line starting with an isolate no longer gets it twice (that left the first isolate open to the end of the line and mispositioned the stroke copy).

Remaining failures of the new suite (not fixed):
* `mix-he-wrap-uchar` 1217, `mix-lat-uchar` 595, `iso-rli-uchar` 949 hot px export vs preview, per-character entrance only. Glyph positions agree (max 0.8, 0.7, 0.2 px); the difference is ink (the stroke ring and Arabic letters drawn one character at a time).
* `emb-wrap-uword`: a long RLE that spans a wrapped line, per-word entrance, 83 glyphs off against the plain text: the layout engine's line break differs from the browser's logical wrapping of the plain text (the plain headline puts `for` on the second line, the per-word rows on the first). Per-word and per-char modes of the same text pass.
* `Latin word followed by "(d)"` in a Hebrew sentence (`שלום עולם abc (d)`): the `(` glyph is 1 to 2 px (preview scale) right of the browser's in the export, 133 to 171 hot px (gate 60). The `direction: ltr` span did not change it; cause not found. Same in the baseline.
* Kerning for non-forced plain mixed rows: measured, no case needs it (all plain mixed cases pass within the numbers above); no code written.

## 3. Browsers: see `BROWSER_COMPATIBILITY_MATRIX.md`, section "Re-run with the Round 10 to 14 code"
Firefox 162.0.1 (headed, Xvfb): 16:9 and 9:16 export, text within 1.1 / 1.5 px of Chromium, audio offset 0.0 ms, video frame colour a few levels off (mean abs 5 to 5.6, tags differ). WebKitGTK 2.52.6: stills only (text up to 4.03 px, 2.08 px off Chromium); the export did NOT run: llvmpipe crashes the WebProcess in this VM (`trap invalid opcode`), softpipe loads pages but the export call lost its page. Playwright WebKit/Firefox could not be downloaded; Safari unavailable.

## Checks
`npx eslint --quiet` on the changed files clean; unit tests added in `businessLayout.test.ts` (comma in numbers), `exporterParity.test.tsx` (ltr spans), `bidiLevels.test.ts` (carry for embeddings and isolates); `npm run check:docs` up to date. Vitest by folder (the machine was at load 14 to 16 and one whole-tree run hung, so it was run per folder with 2 workers): `preview` 117 files / 1286 tests pass, `templates` 36 / 937 pass (6 skipped), `captions` 16 / 146 pass, `guided` 109 of 111 files pass with 2 failing tests (`libraryAnimationsPanel` "Unable to find an element with the display value: Acme", `stepChooseVideoDemos` pagination timeout 30 s) that fail identically with the three source files reverted to the base commit, so they are not from this slice. `shared/personalization/__tests__`, `components` and `shared` were started but not finished (hung under memory pressure) and are NOT verified. The 59-case final27 browser suite: 59 of 59 pass after the changes.

## NOT done
Surviving a stall in the live gain automation; live-Player audio re-recording; WebKit export and audio; Safari; the four residues above; listening.
