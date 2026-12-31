# fixb: Test B (every voice), ENG-079 (regions), LIB-022 (pitch), ENG-035 (picture timing)

All checks use the same pass rule as before: Whisper-small hears the line back at agreement >= 0.7, audio >= 0.8 s and audible. Agreement is intelligibility, not accent or pronunciation.

## Test B: every voice generates audio (voices/results.json)
Per voice: engine, id, language, Whisper score, seconds, status, whether it is enabled in the product and, if off, the reason the voice library shows.

| Engine | Listed | Enabled | Enabled and heard back | Turned off (reason in the library) |
|---|---|---|---|---|
| Piper | 124 | 119 | 119 | 5 |
| Kokoro (Local) | 54 | 53 | 53 | 1 (zf_xiaoni) |
| HeadTTS (Timed) | 20 | 20 | 20 | 0 |
| Supertonic (Multilingual) | 10 | 10 | 10 | 0 |
| Sherpa-ONNX | 55 | 45 | 45 | 10 |
| Total | 263 | 247 | 247 | 16 |

How each was run in this pass: Piper in Node (`scripts/speech-live/piperOffline.mjs`: the app's own phonemiser and id rules, onnxruntime-node, Whisper) with one line per voice in its language; Kokoro English (28) and Sherpa (45) in Node through `voiceMatrix.mjs --node`; Kokoro es/fr/hi/it/pt/ja/zh (26), HeadTTS (20) and Supertonic (10 voices, plus 30 language lines) in the real app in Chromium through `voiceMatrix.mjs`.

- Piper: 120 of 124 heard back in the Node pass. Three borderline voices (is_IS-bui-medium 0.67, lb_LU-marylux-medium 0.63 in Node; nl_NL-mls_5809-low 0.66 then 0.80) were re-run with the product rule, 3 fresh browser pages and a majority: bui 0.9/0.86/0.7, marylux 0.75/0.7/0.65, mls_5809 0.82/0.59/0.81 (all pass). Node results are repeatable for one voice (the same 5 runs gave the same score), so a Node re-run is one sample, not a majority.
- The 5 Piper voices that stay off (el_GR-rapunzelina-low 0.65, zh_CN-huayan-x_low 0.64, ne_NP-google-x_low 0.59, nl_NL-mls_7432-low 0.56 in Node; es_ES-mls_9972-low passed one Node sample at 0.9 but heard back in 1 of 3 browser pages) are low-quality x_low/low models whose sampling is unstable; the cause and the earlier per-voice investigation are in `docs/evidence/smart-speech/piper-root-cause/README.md`. They are not fixable in code. They remain disabled; the library shows "Turned off: <reason>" (tick "Show voices that were turned off").
- Not re-tested in the app this pass: the 16 turned-off voices (the registry refuses a turned-off voice, so the window cannot generate it). Their reasons come from the earlier run (date in the reason text is the date the generated file was rewritten, not the date of the measurement).
- Infrastructure failures that were NOT counted as voice failures: Hugging Face answered 429 (rate limit) for a voice file. First attempts of Kokoro im_nicola, pf_dora, pm_alex ("byte length of Float32Array should be a multiple of 4": the voice file was an error body) and HeadTTS af_river, af_sarah ("Error loading voice", "could not start") failed this way; the matrix now treats those messages as infrastructure (not recorded) and all five passed on the repeat (it 0.96, pt 0.96, pt 0.96, head 1.0, 1.0).
- Supertonic language line (scope "language", not a voice verdict): Danish with voice M4 scored 0.68 in this pass (below 0.7); the voice itself passes in English (10 of 10) and the other 29 language lines passed. Not turned off, since it is not a voice-level result; recorded in voice-matrix/results.json.

## ENG-079 Piper regional accents (region-pitch/)
A "Region" filter (en-GB, es-MX, pt-BR, ...) was added to the voice library. It reads each voice's own locale and offers only regions that exist. In the real window: en-GB listed 11 voices, es-MX 2, pt-BR 2, every row of the chosen region; one voice of each was previewed and Whisper heard the line in the right language (en_GB-alan-low 1.0, es_MX-ald-medium 0.8, pt_BR-edresson-low 0.76). Whisper cannot judge accent: accent authenticity needs a human listener.

## LIB-022 pitch (region-pitch/results-playwright.json)
No free engine has a pitch input, so none was added. The window shows no pitch slider for Local, Timed, Piper, Multilingual or Sherpa-ONNX (0 sliders each); only the paid MiniMax engine shows one.

## ENG-035 picture timing (head-sync-logo/)
The picture was added through the app's own "Paste logo URL" box (Advanced editing > Assets), answered by the test itself, so nothing is uploaded. In the exported MP4 the logo appears at 1.083 s: 9 ms before the HeadTTS word "Maple" (1.092 s), 157 ms before Whisper's word start for "Maple Dental" (1.24 s; Whisper-base word times are coarser), 83 ms after the app's plan (1.00 s).

Images were converted from PNG to JPG to keep this folder small.
