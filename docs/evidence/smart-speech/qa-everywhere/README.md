# Quality check everywhere, fallbacks, failures, SEC (agent C)

Every run below is real headless Chromium against the Vite dev server (port 3204), real Piper / Kokoro / Supertonic / Whisper models, the real
renderer. Nothing is mocked. The network watcher recorded `paid: []` in every run (`network-hosts.json` in each folder). Specs:
`tests/e2e/smart-speech-extra-I-qa-everywhere.spec.js` (I1a, I1b, I2), `smart-speech-extra-J-batch-qa.spec.js` (J1, J2),
`smart-speech-extra-L-fallback-failure.spec.js` (O1, O2, P1), `smart-speech-extra-E-providers.spec.js` (K).

## What passed

| Run | Result | Numbers |
|---|---|---|
| I1a Smart Speech window | pass | paid-request line shown ("none to a paid AI service"); Listen and check asked first (confirm names Whisper base, 80 MB); heard 16 of 16 words, `$50` and `acmedental.com` confirmed; after the text price was changed to `$15` with the old audio, the recheck gave review rows and a price row (never "passed"); console 66 lines, no script text |
| I1b Personalization Modal | pass | Add -> project list showed "Listen and check" on the voiceover -> 100% (16 of 16) -> Render (26.6 s) -> export panel read the MP4 back (8.00 s, avc + aac, drift 0.000 s, level 0.057) -> Listen and check on the file; the same MP4 through Whisper-small in node: similarity 1.0; console 79 lines, no script text |
| I2 Timeline Editor | pass | the dialog's Listen and check on a narration clip (100%, 16 of 16); Export tab block "Checked the finished video": 15 passed, 1 not checked (black frames: this Chromium cannot decode H.264), listen row 100% |
| J1 batch (hostile CSV) | pass | CSV chosen through the real file chooser (`=1+1`, `@SUM(...)`, bidi controls, quoted comma); 3 cells reported as formula-like; 3 of 3 MP4s (h264/aac); each job row shows its own quality check (12 passed, 1 to listen to, 2 not checked); manifest.json and manifest.csv (columns `qa`, `qa_first_problem`) carry the same; ZIP passes `unzip -tq`, safe entry names, no formula cell in manifest.csv; Whisper heard each recipient's own name and no other; console 95 lines, none with a name, business or CTA |
| J2 genuine failure and Retry | pass | the connection to the voice-model host was refused by the browser (4 requests); 2 of 2 jobs failed with their own real error ("Failed: Failed to fetch"); connection restored; Retry failed made 2 of 2 MP4s (h264/aac); Whisper heard each name |
| O1 no WebGPU | pass | `navigator.gpu` hidden, no adapter; the window showed the hardware note; the Local voice still finished on WASM in 15.0 s (3.15 s of audio, mean -23.7 dB), Whisper heard "Hi Sarah, welcome to Acme Dental." (similarity 1.0) |
| O2 blocked codec | pass | the browser reported H.264 and AAC unsupported (VP9 supported); the render ended in 5.6 s with an 8.02 s VP9 + Opus file and the export checks (8 passed). This is a browser-API-level override by an init script; the app code is untouched |
| P1 provider failure | pass | Chatterbox with a bad token against the real `api.beam.cloud`: "Could not reach the worker. Check its URL, that it is deployed, and that it allows this site (ALLOWED_ORIGINS)." after 1.6 s; the provider stayed Chatterbox, no audio, no free engine's worker started, no other paid host; then Piper was chosen by the person and made audio; hosts in that flow: 127.0.0.1, cdn.jsdelivr.net, huggingface.co, us.aws.cdn.hf.co only |
| K providers in ONE window | pass | piper -> head -> multi -> local in one window, each with an engine-specific worker or model (piper.worker.js + piper-voices; Kokoro-82M-timestamped blob worker; supertonic.worker.js + Supertone/supertonic-3; Kokoro-82M-ONNX); generation 9.5, 13.8, 12.2, 12.0 s; Whisper agreement 1.0, 1.0, 0.92, 1.0 |

Unit tests added or extended and passing: `transcriptDiff.test.ts` (9), `speech-listen-window.test.js` (5), `workerSafety.test.js` (6),
`batchPersonalizedVideo.test.ts` (32, includes console silence, hostile zip names, CSV fuzz), `projectQa.test.ts` (11).
`src/lib/editor/agent`, `localAI`, `src/lib/editor/ml`: 40 files, 428 tests pass; `help-coverage.test.ts` passes (help cards added for the Quality check buttons).

## Found and fixed during the runs

1. **Customer data in a storage object name** (SEC). The audio file added to the project was named after the first words of the script, so
   `Speech--Hi-Sarah--welcome-to-Acme-Dental...wav` appeared in the upload address and in the browser console
   (`SEC-finding-before-fix-script-in-upload-name.txt`). The file is now `Speech.wav`; the track keeps its readable name (`opts.name`). I1b re-run: clean.
2. **Dev server reloaded the page under test** when a spec wrote evidence into `docs/evidence` or when it re-optimised a dependency. The server now
   ignores `docs/evidence`, `test-results` and `tests/e2e`, and allows the real path of a linked `node_modules` (a worktree loaded the Timed voice's language module with a 403).
3. `connectionAudit.mjs --fail`: `localAI/qa/batchQa.ts` is now reached (from `personalizedVideoBatch.ts`); no module added or touched by this work is listed. The five still listed belong to other work.

## Connection path (rows marked verified)

| Row | Control (selector) | Handler | Service | State | Preview | Export artefact |
|---|---|---|---|---|---|---|
| Independent speech check, Smart Speech window | `[data-act="listen"]` | `smartSpeechModal.js` `listenAndCheck` (~l.369) | `speechQaRun.js listenLine` -> `localAI/qa/listenCheck.ts` -> `speechTiming.js transcribeAudioUrl` (confirm first) -> `transcriptDiff.ts heardChecks` | `ui.listen` keyed by audio key (stale when text/audio change) | `[data-listen-results]`, `[data-listen-note]` | the same audio is added to the mix; Whisper-small heard the exported MP4 |
| Paid-request detector in the window | `[data-qa-paid]` | `qaForLine` (`speechQaRun.js`) | `paidWatch.ts` + `projectQa.ts paidCheck` | `ui.qa` | `paidHtml()` `smartSpeechModal.js` ~l.383 | `network-hosts.json` `paid: []` |
| Project list (Personalization Modal) | `[data-testid^="qa-action-listen-"]` | `guided/qaActions.ts` `case 'listenCheck'` (l.89) | `transcribeAudioUrl` with `confirmDownload` | `useProjectQa.ts` heard store (valid while track url and script unchanged) | `ProjectQaPanel.tsx` rows `qa-pass-heard-agree-*` | gate before Render lists the same rows |
| Export panel, Personalization Modal | `[data-testid="export-qa-action-exportHeard"]` | `ExportQaPanel.tsx` (op `listenExport`, l.28-33) | `listenCheck` on the exported blob (`listenTargetFor`) | `DemoPersonalizeProvider.tsx` `exportListen` | `export-qa-*` rows | `i1.mp4` (ffprobe, ffmpeg levels, Whisper in node) |
| Timeline dialog | tick button `[data-testid="timeline-qa-open"]`, row `tqa-*` | `timeline-qa-dialog.tsx` `listenCheck` op (l.104) | `timeline-qa.ts` -> `projectQa.ts` | per-clip heard state valid while asset url and resolved script unchanged | dialog rows | n/a (project state) |
| Timeline Export tab | `[data-testid="timeline-export-qa"]` (`export-tab.tsx` l.153) | `export-file-qa.tsx` | `probeExport` + `exportChecks` + `paidCheck` + `listenCheck` | `job.outputUrl` blob | block "Checked the finished video" | the rendered MP4 read back |
| Per-recipient batch QA | `[data-testid="batchvid-job-qa"]` | `personalizedVideoBatch.ts` `qaForRecipient` (~l.343) | `localAI/qa/batchQa.ts` | `VideoJobResult.qa` (persisted per job) | `BatchVideoPanel.tsx` l.369 | `manifest.json` item `qa`, `manifest.csv` columns `qa`, `qa_first_problem`, each MP4 |
| Hardware note (O1) | `[data-hw-note]` | `smartSpeechModal.js hardwareNoteHtml` (l.347) + `requestAdapter()` probe (l.474) | Kokoro worker on WASM | `ui.gpu` | note under the voice list | `local-wasm.wav` |
| Codec fallback (O2) | Render approve button | `webExport.ts` encodable-codec detection | `@remotion/web-renderer` | export job | export checks | `o2.out` (VP9 + Opus) |
| Provider failure (P1) | `[data-provider="chatterbox"]`, `[data-act="preview"]` | `smartSpeechModal.js` generate -> `workerSpeech.js` (l.65) | Beam worker (no fallback call) | `d.provider` unchanged | `.speech-modal__errors` | none (no audio) |
| Retry failed (J2) | `[data-testid="batchvid-retry"]` | `BatchVideoPanel.tsx` | `videoBatchRun.ts` queue | persisted jobs (failed -> done) | job rows | 2 MP4s |
| Provider switch (K) | `[data-provider="piper|head|multi|local"]` | `smartSpeechModal.js` | per-engine workers | `d.provider` | audio element | `piper.wav`, `head.wav`, `multi.wav`, `local.wav` |

## Not done / limits

- Black-frame checks stay "not checked": this sandbox Chromium cannot decode H.264 frames.
- Chatterbox / Qwen3 need a deployed GPU worker; P1 proves the failure path against the real Beam host, not a working worker. The reply was a network/CORS refusal; the 401 text is unit-tested only.
- Worker timeout and cancellation (SEC) are unit-tested against a stalled stand-in worker; not triggered in a real browser.
- Name/business/offer/CTA wrong-word checks are unit-tested (`transcriptDiff.test.ts`); in the browser the price and address rows were driven (I1a). The wrong-language row is unit-tested only.
- Whisper-base mishears brand names (for example "AcneDental"); the diff treats squashed brand words leniently, so a pass means "heard as written or close", not proof of pronunciation.
- O1/O2/P1 ran before main was merged into this branch; I1b/I2/J/K ran after.
