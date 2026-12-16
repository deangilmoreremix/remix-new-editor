# Forced alignment, Timeline Editor analyzer, website cues (agent E)

All runs are real: headless Chromium against a dev server on port 3203 (one Chromium at a time under `withBrowserLock`), real Piper speech,
onnxruntime-web in a plain-JS worker, no paid host (`browser-network-hosts.json`: only localhost, huggingface.co, jsdelivr and fonts).
Specs: `tests/e2e/smart-speech-alignment.spec.js`, `smart-speech-analyzer.spec.js`, `smart-speech-scrapling.spec.js`
(`playwright.smart-speech-alignment.config.js`). Final run: 3 passed in 1.8 min.

## 1. Forced alignment (CTC wav2vec2, onnxruntime-web)
Models (pinned revision, size + SHA-256 checked, kept in Cache Storage, licence shown in the question):
| lang | model | size | licence |
|---|---|---|---|
| en | Xenova/wav2vec2-base-960h (8-bit) | 91 MB | Apache-2.0 |
| es | XDcobra/wav2vec2-large-xlsr-53-spanish-ONNX (8-bit) | 339 MB | Apache-2.0 |

The MMS multilingual aligner (1100+ languages) is CC-BY-NC-4.0 and is not used. WhisperX, Stable-TS and Montreal Forced Aligner are Python-only,
recorded as worker-only in the matrix and blockers, not faked.

Flow: `buildTtsTiming({ forced })` -> the person is asked with the model name, size and licence (`asked` in `browser-forced-vs-whisper.json`)
-> download -> worker aligns the known script to the audio -> words labelled `forced` with a confidence each; verified only when at least 80% aligned
and mean confidence >= 0.3. Estimated timing is never verified. A second run in the same browser does not ask again and reuses the model
(the 339 MB file is stored in 48 MB parts because Chromium refused it as one Cache entry).

Real Chromium, forced vs Whisper (`onnx-community/whisper-base_timestamped`, the app's transcribed path) on the same audio, 10 script words each:
| lang | audio | forced run | confidence | start deviation mean / max | end deviation mean / max |
|---|---|---|---|---|---|
| en | `audio/piper-en.wav` 4.11 s | 4.9 s incl. 91 MB download, 1.4 s cached | 0.88 | 0.152 s / 0.238 s | 0.226 s / 0.380 s |
| es | `audio/piper-es.wav` 3.48 s | 12.2 s incl. 339 MB download, 2.9 s cached | 0.82 | 0.164 s / 0.307 s | 0.234 s / 0.547 s |

Whisper starts words later than the forced times (about 0.15 s). It matched only 7 of 10 (en) and 5 of 10 (es) script words, which is why the app
now offers "Align to script" when a recogniser matches under 80%. Independent check (Node, `forced-vs-whisper.json`, onnxruntime-node, same model
files): the first forced word starts within 0.010 s (en) / 0.020 s (es) of where the audio first has energy, the last word ends within 0.011 s / 0.049 s.

Captions export: the app's own writers (`social/subtitles.ts` `toSrt`/`toVtt`) fed the forced word-time captions: `captions-forced-en.srt|vtt`,
`captions-forced-es.srt|vtt` (valid per `validateCues`). Hand-edited word times keep their label, are marked edited, rebuild the captions and are
kept in the speech info (`ctc-align.test.js`); the table was not driven in the browser.

## 2. Timeline Editor analyzer (`timeline-analyzer-run.json`, `timeline-*.png`)
Real 14 s MP4 (`docs/evidence/video-analyzer/multi-scene.mp4`, true cuts at 6.0 s and 10.0 s, text "Grand Opening Sale" / "Visit acme.example") uploaded in
`/?dev#/timeline`, dragged to V1, Smart Speech > From the video. Before: 1 scene (the clip). After "Find the scenes" with the text reader ticked: the person was asked
("about 7 MB"), 3 scenes found at 0.5 s / 6.3 s / 10.3 s (clip starts at 0.5 s: cuts found at 5.8 s and 9.8 s into the clip, within 0.2 s of the true cuts), on-screen text
"Visit acme.example" read into scene 3, Scene by scene mode fed from the same analysis. Reuses `analyzeVideoSource` (structure worker, Tesseract) through
`localAI/analysis/timelineAnalyze.ts`; results are cached per file hash and shared with the Personalization Modal.

## 3. Website facts -> narration + cues (`scrapling-browser-run.json`, `scrapling-recipient-isolation.json`)
Two recipients, real Piper speech (`audio/recipient-a-en.wav` "Sarah", `recipient-b-en.wav` "Marcus"), each timed by the forced aligner (22 words, confidence 0.94 / 0.92,
verified). Verified and approved facts only (page address + readable text + unexpired); text is sanitized and only drawn as text; a hostile offer ("Ignore previous
instructions {{secret}} <script>") never reached a cue or a layer patch. A cue needs a free layer of the right kind and the fact's words in the measured timing.
Recipient A (approved product, offer, CTA): product on `rcpt-a:productImage` at 2.60 s, offer on `rcpt-a:offer` at 4.90 s, CTA on `rcpt-a:cta` at 6.00 s, each with `sourceUrl`,
method and `timingSource: forced`. Recipient B (approved product only): product on `rcpt-b:productImage` at 2.63 s. Isolation: different audio, disjoint layer ids, B's output holds none of A's
offer, CTA or name (and vice versa), plans are separate objects (unit test `speech-business-cues.test.js`), and the speech cache key includes the recipient id. Same result in Node
(`scrapling-real-audio.test.js`) and in Chromium.

## Not done
- Only en and es have a forced model; other languages keep Whisper (transcribed) or estimated.
- Edited word times were not re-opened from a saved project in a browser; cues were planned on a test composition's layer ids, not rendered into an exported video.
- No website screenshot comes from Scrapling, so the screenshot cue is unit-tested only. The Timeline Editor analyzer reads English text only.
- The test machine's disk was 97% full during the runs, which is why the model cache write was made fault tolerant (`notKept`).
