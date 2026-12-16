// Status of each requirement, keyed by section prefix + the exact label in requirements.mjs. Anything not listed is NOT STARTED.
// Only IMPLEMENTED AND VERIFIED and EXISTING AND VERIFIED count as done; a row is verified only with evidence of real output.
export const OV = {};
const set = (sec, label, s, o = {}) => { OV[`${sec}|${label}`] = { s, ...o }; };
const IV = 'IMPLEMENTED AND VERIFIED', CN = 'CONNECTED BUT NOT VERIFIED', NC = 'IMPLEMENTED BUT NOT CONNECTED', EX = 'EXISTING AND VERIFIED', IP = 'IN PROGRESS', BL = 'BLOCKED BY EXTERNAL DEPENDENCY';
export const STATUSES = ['NOT STARTED', IP, NC, CN, 'FAILED TESTING', IV, EX, BL];

const SP = 'localAI/speech/SpeechProvider.ts';
for (const l of ['Provider ID', 'Model ID', 'Model version', 'Supported languages', 'Supported locales', 'Supported voices', 'Voice characteristics', 'Supported accents', 'Supported execution environments', 'Hardware requirements', 'Model download size', 'Download state', 'Speech synthesis', 'Actual audio duration', 'Audio sample rate', 'Audio format', 'Word timestamps', 'Phoneme timestamps', 'Viseme timestamps', 'Timestamp accuracy or source', 'Speed controls', 'Pitch controls where supported', 'Expression controls where supported', 'Pronunciation controls', 'Streaming generation where supported', 'Batch generation', 'Progress reporting', 'Cancellation', 'Error reporting', 'SpeechProviderRegistry exists', 'Never claims an unsupported feature'])
  set('PROV', l, NC, { src: SP + ', SpeechProviderRegistry.ts', tests: 'speechFoundation.test.ts', rem: 'Typed in the interface and unit-tested; no production provider is wrapped in it yet (Supertonic and Kokoro still dispatch through smartSpeech.js).' });

// Supertonic
const SU = 'src/lib/editor/ml/supertonic.worker.js, agent/multilingualSpeech.js';
set('ENG', 'Supertonic: ONNX inference in the browser', IV, { src: SU, ev: 'docs/evidence/smart-speech: real Chromium speech for en/es/ja/ar; MP4 render', commit: 'f53838b0' });
set('ENG', 'Supertonic: WASM execution', IV, { src: SU, ev: 'same runs (no WebGPU in this sandbox)', commit: 'f53838b0' });
set('ENG', 'Supertonic: WebGPU where supported', 'NOT STARTED', { rem: 'Worker runs ORT WASM only; WebGPU cannot be tested in this sandbox.' });
set('ENG', 'Supertonic: all preset voices', CN, { src: SU, rem: 'Only voice F1 generated through the app; F2-F5, M1-M5 not yet generated and heard.' });
set('ENG', 'Supertonic: all 31 languages', IV, { src: 'docs/SMART_SPEECH_LANGUAGES.md', ev: '31 languages generated, Whisper agreement >= 0.92 for 29; Danish and Hindi flagged for review', commit: 'f53838b0' });
set('ENG', 'Supertonic: speed adjustment', CN, { src: 'smartSpeechModal.js', ui: 'Speed slider', rem: 'Slider wired; speed change not measured on real audio (the fit re-speak uses it).' });
set('ENG', 'Supertonic: language-aware provider selection', NC, { src: 'SpeechProviderRegistry.ts', rem: 'Registry not connected to the UI.' });
set('ENG', 'Supertonic: audio duration measurement', IV, { src: 'useSpokenLine.ts probeDuration', ev: 'real runs: durations used for fitting and timeline lengths' });
set('ENG', 'Supertonic: external timestamp alignment', IV, { src: 'alignment/alignNarration.ts, agent/speechTiming.js', ev: 'real Whisper-base run matched 10/10 words', commit: 'e02ce48d' });
set('ENG', 'Supertonic: voice previews', CN, { src: 'smartSpeechModal.js', ui: 'Preview button', rem: 'Unit-tested; not driven in a real browser UI.' });
set('ENG', 'Supertonic: pinned stable revision', IV, { src: SU, ev: 'revision 3cadd1ee..., sizes and SHA-256 checked on download' });
set('ENG', 'Kokoro: existing integration preserved', CN, { src: 'localVoices.js, LocalVoiceEngine.ts', rem: 'Not changed; not re-run in this pass.' });
set('ENG', 'VoiceAuthorizationService preserved', EX, { src: 'localAI/voice/VoiceAuthorizationService.ts', ev: 'file not touched by any commit on this branch' });
set('ENG', 'Voice cloning kept out of scope', EX, { ev: 'no cloning code added' });

// Library
set('LIB', 'Voice previews', CN, { src: 'smartSpeechModal.js', ui: 'Preview', rem: 'Not driven in a real browser UI.' });
set('LIB', 'Speed control', CN, { src: 'smartSpeechModal.js', ui: 'Speed slider' });
set('LIB', 'Pronunciation dictionary', IV, { src: 'src/lib/editor/agent/pronunciationDictionary.js, audioGen.js, smartSpeech.js', ui: 'Pronunciation box in the Smart Speech window (Piper, Timed, Multilingual and Local voices)', tests: 'pronunciationDictionary.test.js (9 tests), local-speech.test.js', ev: 'docs/evidence/smart-speech/pronunciation/README.txt: through the real app path, Piper en_US-lessac-medium, Whisper-base heard "schedule" 8/8 with the dictionary and 0/8 without (n=8)', rem: 'Audio effect verified for one word, one voice and one recogniser. The window now has a "voice will say" line, a dictionary editor (everyone / this language / this engine), import and export, and a "Hear it as written" A/B button; these are DOM-tested (pronunciation-panel.test.js), not yet driven in a real browser. The business and recipient layers exist in code and storage but the window has no editor for them. IPA is refused (these engines take spelling only).' });
set('LIB', 'Model requirements shown', CN, { src: 'multilingualSpeech.js', ui: 'download confirmation', rem: 'Consent states the size; no persistent requirements panel.' });

// Languages with a Supertonic voice: speech generated and checked; the rest of the row is not
const SUP = { 'American English': 'en', 'British English': 'en', 'Australian English': 'en', 'Canadian English': 'en', 'Indian English': 'en', 'Irish English': 'en', 'South African English': 'en', 'European Spanish': 'es', 'Latin American Spanish': 'es', 'Mexican Spanish': 'es', French: 'fr', 'Canadian French': 'fr', German: 'de', Italian: 'it', 'Brazilian Portuguese': 'pt', 'European Portuguese': 'pt', Dutch: 'nl', Swedish: 'sv', Danish: 'da', Finnish: 'fi', Polish: 'pl', Ukrainian: 'uk', Russian: 'ru', Romanian: 'ro', Hungarian: 'hu', Bulgarian: 'bg', Czech: 'cs', Slovak: 'sk', Croatian: 'hr', Slovenian: 'sl', Estonian: 'et', Latvian: 'lv', Lithuanian: 'lt', Greek: 'el', Japanese: 'ja', Korean: 'ko', Hindi: 'hi', Indonesian: 'id', Vietnamese: 'vi', Arabic: 'ar', Turkish: 'tr' };
for (const [l, c] of Object.entries(SUP))
  set('LANG', l, CN, { src: 'docs/SMART_SPEECH_LANGUAGES.md', rem: `Speech generated and transcription-checked (Supertonic '${c}'). Not yet verified for this language: accent distinct from the base language, translation, word alignment, caption rendering, exported video.` });
set('LANG', 'Language list generated from verified capabilities', IV, { src: 'docs/SMART_SPEECH_LANGUAGES.md, multilingualSpeech.js', ev: 'list built from the 31 generated and checked languages', commit: 'f53838b0' });

// Alignment
set('ALN', 'Whisper transcription timestamps', IV, { src: 'agent/speechTiming.js', ev: 'real whisper-base_timestamped run', commit: 'e02ce48d' });
set('ALN', 'Word-level alignment', IV, { src: 'alignment/alignNarration.ts', ev: '10/10 script words matched to heard words; confidence 0.8', commit: 'e02ce48d' });
set('ALN', 'Alignment confidence', IV, { src: 'alignNarration.ts', ev: 'confidence reported and capped at 0.4 for estimated' });
set('ALN', 'Canonical SpeechTimingPlan', NC, { src: 'localAI/speech/SpeechTimingPlan.ts', rem: 'Clips store the compact `speech` info; the full plan is not consumed by preview or export.' });
set('ALN', 'Timing source labelled native / forced / transcribed / estimated', IV, { src: 'audioMix.ts SpeechTrackInfo', ev: 'unit tests + real transcribed run' });
set('ALN', 'Estimated timing never shown as verified', IV, { src: 'audioMix.ts normalizeSpeechInfo, speechQa.ts', ev: 'unit tests: estimated can never come back verified; QA lists it for review' });
set('ALN', 'Explicit consented download for the timing model', IV, { src: 'speechTiming.js, useSpokenLine.ts', ev: 'real run downloaded whisper-base only after the confirm returned yes' });
set('ALN', 'Visible warning when audio decoding fails', IV, { src: 'speechTiming.js onIssue, smartSpeechModal.js [data-timing-warning], speechQaRun.js', ui: 'Fit panel warning + quality check', ev: 'tests/e2e/smart-speech-cues.spec.js (2nd test) in real Chromium: a corrupt audio file made decodeAudioData fail; the window showed "The audio could not be decoded (Unable to decode audio data)..." and the label stayed "Timing not measured yet" (data-verified=false). Evidence: decode-failure.json/png' });
set('ALN', 'Realign after speed change', CN, { src: 'smartSpeechModal.js', rem: 'The fit re-speaks faster and re-times; unit-tested only.' });
set('ALN', 'Silence trimming', CN, { src: 'alignment/silence.ts, speechFit.js', rem: 'Unit-tested; not measured on real audio.' });
set('ALN', 'Low-confidence detection', CN, { src: 'speechQa.ts', ui: 'quality check list' });

// Fitting
for (const l of ['Remove silence', 'Natural speed adjustment', 'Extend eligible scenes', 'Flag unresolved conflicts', 'Configurable maximum speech speed', 'Configurable scene extension limit', 'Overflow detection', 'Duration warnings', 'Fixed video duration', 'Flexible video duration', 'Fitting before insertion', 'Preserve required personalized content', 'Never truncate names, numbers, prices, URLs, offers, CTAs'])
  set('FIT', l, CN, { src: 'agent/speechFit.js, smartSpeechModal.js', ui: 'Add in the Smart Speech window; "If the line is longer than the video"', tests: 'speech-fit.test.js, local-speech.test.js', rem: 'Unit and window tests only; not yet checked in a real exported video.' });
set('FIT', 'Actual audio duration measurement', IV, { ev: 'real durations from generated audio' });
// Target detection (resolveSpeechTarget): selected clip/scene, playhead, other voiceover windows, video length. Hosts: Personalization Modal
// (useSpokenLine getTarget + guided/speechSelection.ts), classic Timeline Editor (TimelineEditorPage getTarget), Timeline Studio Editor (timeline-host-actions.ts).
const TG = { src: 'agent/speechTarget.js resolveSpeechTarget; useSpokenLine.ts, TimelineEditorPage.jsx, cinegen timeline-host-actions.ts getTarget', tests: 'speech-target.test.js' };
set('FIT', 'Selected scene detection', CN, { ...TG, ui: 'Fit panel in the Smart Speech window: "N s of room <where>"', rem: 'Modal: a layer picked by hand with a bounded window is the scene. Unit-tested; in the real browser only the default (whole video) target was shown, a hand-picked layer was not driven.' });
set('FIT', 'Selected clip detection', CN, { ...TG, rem: 'Both Timeline Editors pass the selected clip(s) start-end. Unit-tested; the selection was not driven in a real browser.' });
set('FIT', 'Playhead position detection', CN, { ...TG, rem: 'Playhead to next voiceover / end of video. Unit-tested; not driven in a real browser. The line is added where the room starts.' });
set('FIT', 'Existing speech overlap detection', CN, { ...TG, rem: 'The room stops at the next voiceover window (unit-tested); not driven in a real browser.' });
set('FIT', 'Scene duration locks', CN, { src: 'smartSpeechModal.js "Lock this scene\'s length"', tests: 'speech-target.test.js', rem: 'Lock removes the extension option so a long line becomes "needs review". Unit/window-tested only.' });
set('FIT', 'Manual duration controls', CN, { src: 'smartSpeechModal.js speed override, extension limit, lock, "Press Add again to add anyway"', tests: 'speech-target.test.js', rem: 'Window-tested in jsdom; not driven in a real browser.' });
set('FIT', 'Pitch-preserving time stretching', CN, { src: 'speechFit.js (documented method)', rem: 'No time-stretch exists. The line is spoken AGAIN at the voice model\'s own faster speed (the models speed up natively, so pitch is kept; nothing is resampled). Not available for a voice without a speed control, and a clip is never stretched afterwards.' });
set('FIT', 'Fitting before insertion', CN, { src: 'smartSpeechModal.js previewFit / Add; speechFit.js planSpeechFit -> fitNarration', ui: 'Fit panel: "Fits as is", "Sped up 1.2x", "Scene extended 1.2 s", "Needs review"', tests: 'speech-target.test.js, local-speech.test.js', rem: 'Real Chromium + real Piper line showed "Fits as is (4.2 s line) in 5.0 s of room the whole video"; the speed-up / extend / needs-review wordings are jsdom-tested only.' });
set('FIT', 'Never truncate names, numbers, prices, URLs, offers, CTAs', CN, { src: 'speechFit.js (estimated timing never trims), speechTarget.js protectedPhrases/protectedCut, smartSpeechModal.js', tests: 'speech-target.test.js', rem: 'Silence is trimmed only with measured timing, and with measured timing every protected phrase is checked to stay inside the heard window (blocks Add until pressed twice). Unit/window-tested; no real run where a phrase was at risk.' });

// Visual
for (const l of ['Recipient name when spoken', 'Business name when spoken', 'Logo when introduced', 'Headline sync'])
  set('VIS', l, IV, { src: 'localAI/speech/applySpeech.ts planVisualSync, useSpokenLine.ts', ev: 'docs/evidence/smart-speech/synced-frames.png, synced-plan.json: layers appear at the spoken word in a real MP4', commit: 'e02ce48d' });
set('VIS', 'CTA when spoken', CN, { src: 'applySpeech.ts', rem: 'Same mechanism; not rendered and checked.' });
set('VIS', 'Offer when announced', CN, { src: 'applySpeech.ts', rem: 'Same mechanism; not rendered and checked.' });
set('VIS', 'Adjustable cue duration', IV, { src: 'applySpeech.ts planVisualSync cueSec, smartSpeechModal.js "On-screen text stays for", useSpokenLine.ts', tests: 'applySpeech.test.ts, speech-target.test.js, smart-speech-cues.spec.js', ev: 'docs/evidence/smart-speech/cues/README.txt: real Personalization Modal run, Piper line "Hi Sarah, welcome to Acme Dental. Book your appointment today.", Verify timing (Whisper base), render, exported MP4 h264+aac 12.01 s; Whisper heard "book" at 2.36 s and the picture changed at 2.42 s (offset 0.06 s; planned 2.30 s).', rem: 'Measured on the exported MP4 for the headline layer; other layer kinds (logo, product image, offer, CTA) are planned by the same code but were not each measured.' });
set('VIS', 'Every cue references a real layer and time range', IV, { src: 'applySpeech.ts', ev: 'synced-plan.json lists layer ids and frames' });
set('VIS', 'Rendered synchronization', IV, { ev: 'frames at 0.6 s / 1.5 s / 2.0 s / 2.6 s show the layers appearing in order', commit: 'e02ce48d' });
set('VIS', 'Preview synchronization', CN, { rem: 'Preview uses the same layer frames; not separately checked.' });

// Captions
for (const l of ['From generated speech', 'Word-by-word', 'Karaoke', 'Highlighted words', 'Captions come from the personalized speech, not the generic script'])
  set('CAP', l, IV, { src: 'applySpeech.ts speechCaptionCues', ev: 'real render frames show the word highlight following speech', commit: 'e02ce48d' });
set('CAP', 'Sentence-level', CN, { src: 'applySpeech.ts', rem: 'Sentence breaks unit-tested; not separately rendered.' });

// Audio
set('AUD', 'Automatic ducking', IV, { src: 'preview/audioMix.ts', ev: 'docs/evidence/smart-speech/mp4-ducking-bands.txt', commit: '101c63a4' });
set('AUD', 'Automatic music restoration', IV, { ev: 'music band -27.3 dB before, lower during, -27.5 / -27.2 dB after speech in the exported MP4' });
set('AUD', 'Ducking in the exported audio', IV, { ev: 'same file' });
for (const l of ['Ducking attack', 'Ducking release', 'Ducking depth', 'Ducking UI controls'])
  set('AUD', l, CN, { src: 'guided/AudioPanel.tsx', ui: 'Audio mix > ducking', tests: 'audioPanel.test.tsx', rem: 'Controls write the settings (unit-tested); exported only with default values.' });
const AM = 'docs/evidence/smart-speech/audio-mix/';
set('AUD', 'Loudness normalization', IV, { src: 'localAI/audio/loudness.ts, guided/TrackLevel.tsx', ui: 'Audio mix > Normalize to -16 LUFS (speech)', tests: 'loudness.test.ts (vs ffmpeg ebur128), trackLevel.test.tsx', ev: AM + 'measurements.json: real Supertonic narration -21.3 LUFS / -6.9 dBTP -> -16.2 LUFS / -1.7 dBTP in the exported MP4 (ffmpeg ebur128)', rem: 'The panel button was later clicked in the real app: see docs/evidence/smart-speech/real-app-extra/F-loudness (exported -16.1 LUFS, ffmpeg ebur128).' });
set('AUD', 'Limiting', IV, { src: 'localAI/audio/mixLimiter.ts, mixPlan.ts, webExport.ts, preview/useMixLimiter.ts', tests: 'mixLimiter.test.ts', ev: AM + 'README.txt: unlimited sum +4.23 dBFS (ffmpeg amix) -> exported MP4 peak -1.4 dBTP, 0 full-scale samples', rem: 'Per-frame (33 ms) gain, not sample-accurate.' });
set('AUD', 'Ducking attack', IV, { ev: AM + 'ducking-music-bands.txt: attack 0.1 s, release 0.4 s (not the defaults) exported and measured', rem: 'Values set in code; the panel fields were not typed into in a browser.' });
set('AUD', 'Ducking release', IV, { ev: AM + 'ducking-music-bands.txt: music -10.5 dB during speech, restored in the pause and after' });
set('AUD', 'Ducking depth', CN, { src: 'guided/AudioPanel.tsx', tests: 'audioPanel.test.tsx', rem: 'Exported and measured only at the default depth 0.7 (-10.5 dB).' });
for (const l of ['Trimming', 'Clip movement', 'Fade-in', 'Fade-out', 'Volume', 'Solo', 'Mute', 'Multiple tracks'])
  set('AUD', l, EX, { src: 'guided/AudioPanel.tsx', tests: 'audioPanel.test.tsx', ev: 'existing panel tests pass' });
for (const l of ['Silence detection', 'Clipping detection', 'Peak detection'])
  set('AUD', l, CN, { src: 'localAI/qa/speechQa.ts audioStats', ui: 'quality check in the Smart Speech window', rem: 'Unit-tested; not yet shown in a real browser.' });

// Rendering
set('REN', 'Speech audio reaches the exported MP4', IV, { src: 'PersonalizationComposition.tsx, webExport.ts', ev: 'docs/evidence/smart-speech/smart-speech-test.mp4 + ffprobe + Whisper similarity 0.98', commit: '0e3e6645' });
set('REN', 'Render engine resolves the audio source', IV, { ev: 'same render' });
set('REN', 'Encoder includes the audio stream', IV, { ev: 'ffprobe: aac 48 kHz stereo, 8.0 s' });
set('REN', 'Render preserves audio timing', IV, { ev: 'speech starts at the planned 1.0 s in the extracted audio' });
set('REN', 'Downloaded MP4 contains the narration', IV, { src: 'tests/e2e/smart-speech-app.spec.js', ui: 'Personalize > Smart Speech > Render branded video > download', tests: 'smart-speech-app.spec.js (Playwright, real app)', ev: 'docs/evidence/smart-speech/real-app/README.txt: the file saved from the app\'s own download, h264+aac 12 s, Whisper similarity 1 ("Hi Sarah, welcome to Acme Dental, schedule your appointment today."), mean -25.8 dB' });
set('REN', 'Add to timeline creates a playable clip', CN, { src: 'useSpokenLine.ts add', rem: 'Not clicked through in a real browser yet.' });
set('REN', 'Clip becomes a composition audio track', CN, { src: 'DemoPersonalizeProvider.tsx addAudioTrack', rem: 'Harness built the track directly.' });
for (const l of ['1080p', '16:9', 'H.264', 'AAC', 'MP4']) set('REN', l, IV, { ev: 'ffprobe: h264 1920x1080 + aac in mp4' });
set('REN', 'Output verification by reading the file back', CN, { src: 'localAI/qa/probeExport.ts, webExport.ts', rem: 'Added; not yet run against a real export.' });

// Translation
set('TRN', 'Browser Translator API', CN, { src: 'translation/providers.ts', ev: 'docs/evidence/smart-speech/translation/chrome-builtin-probe.json: the API exists in headless Chromium 158, availability is "downloadable" for every pair, create() got no download in 20 s', rem: 'No real browser translation seen: the language pack could not be downloaded here. Only a pair already "available" is used; unit-tested with a fake.' });
set('TRN', 'Browser Language Detector API', CN, { src: 'agent/speechTranslate.js', ev: 'chrome-builtin-probe.json: LanguageDetector exists, availability "unavailable", create() NotSupportedError', rem: 'Present but the model is not available in the sandbox browser; detection path unit-tested only.' });
const AZJ = 'docs/evidence/smart-speech/translation/auto-select-ar-zh-ja.json: 9 real runs in headless Chromium (3 lines x ar, zh, ja), M2M100 auto-selected, 480 MB download asked and real stages recorded, quality check unchanged and passed';
const TREV = 'docs/evidence/smart-speech/translate-real-run.txt: real OPUS-MT (120 MB, downloaded, WASM) in Chromium for en->es/fr/de; text read and tokens, brand and URL intact';
set('TRN', 'TranslationProviderRegistry with automatic selection', IV, { src: 'translation/TranslationProviderRegistry.ts, providers.ts, speechTranslate.js', ui: 'Translate this line', tests: 'speech-translate.test.js', ev: TREV, rem: 'Browser Translator API path still unverified (no language pack here). Auto-selection by availability, measured quality for the pair, size and device memory is unit-tested; the real runs chose OPUS-MT for es/fr/de and M2M100 for ar/zh/ja.' });
for (const l of ['Protected brand names', 'Protected URLs', 'Protected personalization tokens', 'Cancellation', 'Duplicate download prevention', 'Target language selection', 'Source language selection', 'Editable translations'])
  set('TRN', l, IV, { src: 'speechTranslate.js, protectedTokens.ts', ui: 'Translate this line', tests: 'speech-translate.test.js, translationQuality.test.ts', ev: TREV + '; ' + AZJ, rem: 'Verified for en->es/fr/de, and for en->ar/zh/ja on 3 test lines (tokens, brand, URL, name kept). Fluency of ar/zh/ja read by the author only, not a native speaker (see BLOCKERS).' });
set('TRN', 'Protected prices and offers', IV, { src: 'protectedTokens.ts (amounts stay in the sentence, number must return unchanged)', ui: 'Translate this line', tests: 'speech-translate-nonlatin.test.js', ev: AZJ + ' ("$49.99" came back as 49.99 in ar, zh and ja)', rem: 'Prices only. Offers like "15% off" are translated as ordinary text, not protected.' });
set('TRN', 'Real download progress and speed', IV, { src: 'TranslationProviderRegistry.ts statusFromProgress', ui: 'status line under Translate', ev: TREV + ' (stages not-downloaded, ask, initializing, downloading, translating, complete came from the worker)' });
set('TRN', 'Model state: not downloaded / downloading / ready / translating / complete / failed / cancelled', CN, { src: 'TranslationProviderRegistry.ts', ui: 'status line under Translate', ev: AZJ, rem: 'not-downloaded, initializing, downloading, translating, complete seen in real runs; failed/cancelled only unit-tested; the "ready" state is only reported by availability, not as an event.' });
set('TRN', 'Translation quality warnings', IV, { src: 'translation/quality.ts', ui: 'note under Translate', tests: 'translationQuality.test.ts', ev: 'Rejected real zh and ja garbage in docs/evidence/smart-speech/translate-real-run.txt; thresholds unchanged since; garbage cases still fail in speech-translate-nonlatin.test.js', rem: 'The check catches garbage, not wrong meaning: a passing Arabic OPUS line was nonsense (see BLOCKERS).' });

// Security
set('SEC', 'No paid call in the free path', IV, { ev: 'docs/evidence/smart-speech/mp4-external-requests.json: only huggingface.co hosts and a Remotion ping' });
set('SEC', 'Local processing by default', IV, { ev: 'same file' });
set('SEC', 'Model integrity verification', IV, { src: 'supertonic.worker.js', ev: 'size + SHA-256 checked on every file' });

// Model manager
set('MDL', 'Pinned revisions', IV, { src: 'supertonic.worker.js' });
set('MDL', 'Integrity validation', IV, { src: 'supertonic.worker.js' });
set('MDL', 'Caching', IV, { ev: 'second run read the cached model' });
set('MDL', 'Models not downloaded when the window opens', CN, { src: 'multilingualSpeech.js', tests: 'local-speech.test.js (asks before downloading)' });

// QA
for (const l of ['Tokens resolved', 'No unresolved tokens', 'Recipient name spoken', 'Business name spoken', 'Offer spoken', 'CTA spoken', 'Audio not silent', 'Audio not clipped', 'No unintended overlap', 'Speech fits scenes', 'Captions match narration', 'Captions inside the video', 'Visual events match phrases', 'Valid audio stream', 'Valid video stream', 'Correct duration', 'Drift within tolerance', 'Review state for uncertain results', 'Actionable corrections', 'Recalculates when the project changes'])
  set('QA', l, CN, { src: 'localAI/qa/speechQa.ts', ui: 'Smart Speech window; Audio mix panel', tests: 'speechQa.test.ts, local-speech.test.js, audioPanel.test.tsx', rem: 'Computed from real inputs (unit-tested); not yet exercised in a real browser session.' });
set('QA', 'Panel shown in the Smart Speech window', CN, { src: 'smartSpeechModal.js qaHtml', ui: 'under the text box after Preview / Add' });
set('QA', 'Panel shown in the Personalization Modal', CN, { src: 'guided/SpeechQaPanel.tsx in AudioPanel', ui: 'Audio mix' });
set('QA', 'Runs after generation', CN, { src: 'smartSpeechModal.js' });
set('QA', 'Runs on the rendered file', CN, { src: 'DemoPersonalizeProvider.tsx exportQa', rem: 'Wired after burned-in export; not run on a real export yet.' });
// Quality checks in the real Personalization Modal, driven in Chromium (break on purpose, see the panel name it, fix, see it clear).
const QEV = 'docs/evidence/smart-speech/quality-checks/break-fix-run-log.txt + screenshots 01-09'; const QX = 'docs/evidence/smart-speech/quality-checks/export-qa-checks.json, rendered.ffprobe.json, 10-export-qa.png';
const QSRC = 'localAI/qa/projectQa.ts, guided/ProjectQaPanel.tsx, guided/useProjectQa.ts', QT = 'projectQa.test.ts, exportQa.test.ts, tests/e2e/personalization-qa.spec.js';
for (const l of ['Tokens resolved', 'No unresolved tokens']) set('QA', l, IV, { src: QSRC, tests: QT, ev: QEV + ' (raw {{firstName}} in the headline = hard error, Approve disabled; fixed text clears it)' });
set('QA', 'No unintended overlap', IV, { src: QSRC, tests: QT, ev: QEV + ' (two overlapping voiceovers named, button moves one after the other)' });
set('QA', 'Audio not silent', IV, { src: QSRC, tests: QT, ev: QEV + ' (a silent uploaded file is named from its decoded samples; Remove track clears it)' });
set('QA', 'No missing audio', IV, { src: QSRC, tests: QT, ev: QEV + ' (an uploaded file whose link was revoked = hard error; the render dialog offers no override)' });
set('QA', 'No missing images', IV, { src: QSRC, tests: QT, ev: QEV + ' (picture layers with no picture named; "Hide these layers" clears it)' });
set('QA', 'Actionable corrections', IV, { src: 'guided/qaActions.ts', tests: QT, ev: QEV + ' (every action button used above did its fix)' });
set('QA', 'Recalculates when the project changes', IV, { src: 'guided/useProjectQa.ts', tests: QT, ev: QEV + ' (each edit re-ran the list without a button)' });
set('QA', 'Runs after synchronization', IV, { src: 'guided/useProjectQa.ts', ev: QEV, rem: 'Recomputes on every change to the audio mix, so it runs after a sync too; a real Smart Speech sync run was not repeated with the panel open.' });
set('QA', 'Panel shown in the Personalization Modal', IV, { src: 'guided/ProjectQaPanel.tsx in StepPreviewApprove; audio mix shows it when step 4 is not on screen', ev: QEV });
set('QA', 'Runs before rendering', IV, { src: 'guided/ProjectQaPanel.tsx useQaRenderGate', tests: QT, ev: QEV + ' (08-gate-hard-error.png, 09-gate-after-fix.png: hard errors cannot be overridden, fixes from the dialog, then Render)' });
set('QA', 'Runs on the rendered file', IV, { src: 'localAI/qa/probeExport.ts, speechQa.ts exportChecks, guided/ExportQaPanel.tsx', tests: 'exportQa.test.ts', ev: QX, rem: 'Frames could not be decoded in this sandbox Chromium (no H.264 decode), so black frames show as not checked.' });
for (const l of ['Valid audio stream', 'Valid video stream', 'Correct duration', 'Preview/export consistency', 'Drift within tolerance']) set('QA', l, IV, { src: 'speechQa.ts exportChecks', tests: 'exportQa.test.ts', ev: QX + ' (read back from the real exported MP4; ffprobe agrees)' });
set('QA', 'No black frames', CN, { src: 'probeExport.ts, mediaStats.ts', tests: 'exportQa.test.ts', rem: 'Unit-tested; the sandbox browser cannot decode H.264 frames, so the real file shows "not checked" here.' });
set('QA', 'No unintended paid API calls', IV, { src: 'localAI/qa/paidWatch.ts, paidHosts.ts', tests: 'exportQa.test.ts', ev: QEV + ' (resource timing, 5000-entry buffer from public/rt-buffer.js; no paid host seen; dev source files and the MuAPI icon CDN are not counted)' });
set('QA', 'Panel shown in the timeline editor', CN, { src: 'src/cinegen/components/edit/timeline-qa-dialog.tsx, overlay-lane.tsx', tests: 'timeline-qa.test.ts', rem: 'Reachable from the Overlays lane toolbar and after a Smart Speech add; unit-tested, not driven in a real browser.' });

// Timeline / modal
set('TLN', 'Smart Speech window opens from the Personalization Modal', CN, { src: 'guided/useSpokenLine.ts', rem: 'Not driven in a real browser.' });
set('TLN', 'Smart Speech window opens from the timeline editor', CN, { src: 'TimelineEditorPage.jsx openSmartSpeech', rem: 'Not driven in a real browser.' });
set('TLN', 'No manual download and re-upload of speech', CN, { src: 'useSpokenLine.ts add', rem: 'Add uploads internally; not clicked through.' });

// Modes
const MW = 'agent/speechModes.js, speechModeUi.js, smartSpeechModal.js';
const MT = 'speech-modes-window.test.js, speech-script.test.js (jsdom, mocked voice)';
const MEV = 'docs/evidence/smart-speech/modes/README.md: real Chromium, real Timeline Editor, Piper audio heard by Whisper';
const MR = 'Only unit/DOM-tested and offered in the real Timeline Editor; not run end to end in a browser.';
set('MODE', 'Mode 1: add voiceover', CN, { src: 'smartSpeechModal.js, useSpokenLine.ts' });
set('MODE', 'Mode 2: replace narration', CN, { src: MW + ', speechTiming.js transcribeAudioUrl', tests: MT, rem: MR + ' Muting the original via clip volume is not render-verified.' });
set('MODE', 'Mode 3: personalize words and phrases', CN, { src: 'perContact.js, smartSpeechModal.js, guided/spokenWordsBridge.ts', rem: 'Hand-off to the existing word editor in the Personalize window; unit/DOM-tested only.' });
set('MODE', 'Mode 4: narration from video content', CN, { src: MW + ', localAI/analysis/timelineIndex.ts, videoIndexBridge.ts', tests: MT, rem: MR });
set('MODE', 'Mode 4: deterministic fallback script', CN, { src: 'speechModes.js scenesToScript / template bank', tests: MT, rem: 'Template-based script from scene descriptions and OCR; unit-tested, not run in a browser.' });
set('MODE', 'Mode 7: multi-speaker narration', IV, { src: MW, tests: MT, ev: MEV + ' (two voices, "Anna:" and "Ben:" clips, Whisper similarity 1.0)', rem: 'Export of the result not re-rendered.' });
set('MODE', 'Mode 8: scene-specific narration', IV, { src: MW + ', cinegen/lib/occ/smart-speech.ts, timeline-host-actions.ts', tests: MT, ev: MEV + ' (scene 1 read from the uploaded clip, line generated and added; Whisper 0.83: Piper says "Schedule" badly)', rem: 'Export of the result not re-rendered.' });
set('MODE', 'Mode 9: recorded human narration', CN, { src: MW + ' addHuman (MediaRecorder)', tests: MT, rem: MR });
set('MODE', 'Mode 9: uploaded human narration', CN, { src: MW + ' addHuman (file)', tests: MT, rem: MR });
set('MODE', 'Mode 10: hybrid narration', CN, { src: MW, tests: MT, rem: MR + ' Lowering the original is not render-verified.' });
set('MODE', 'Mode 11: personalized introduction and outro', CN, { src: MW + ' bookendSegments', tests: MT, ev: MEV + ' (the fallback intro and outro were generated, added and heard; no {{token}} spoken)', rem: 'Per-contact personalized versions not run in a browser (no contacts in the test project).' });
set('MODE', 'Mode 4: local instruction model', 'NOT STARTED', { rem: 'No local language-model runtime exists in the repo; no button was shipped. The deterministic template script is the only generator.' });
for (const l of ['Scene-level script creation', 'Individual scene regeneration']) set('MODE', l, CN, { src: MW, tests: MT, rem: MR });
set('MODE', 'Manual editing', IV, { src: MW, tests: MT, ev: MEV + ' (typed scene and speaker lines reached generation)' });
for (const l of ['Individual sentence regeneration', 'Preserve approved scripts', 'Script version history', 'Script comparison', 'Preview resolved scripts', 'Approval before batch generation'])
  set('MODE', l, CN, { src: 'speechScript.js, speechModes.js, speechModeUi.js', tests: MT, rem: 'Unit/DOM-tested; not driven in a real browser.' });
set('MODE', 'Approved testimonial introductions', CN, { src: 'speechModes.js websiteSegments, scraplingFacts.ts', tests: 'speech-modes-window.test.js, speechModesAdapters.test.ts', rem: 'Only a user-approved testimonial is used; no Scrapling run, hidden in the Timeline Editor.' });

// Scrapling-driven narration
for (const l of ['Narration from business profile', 'Narration from products', 'Narration from services', 'Narration from approved offers', 'Product mentions matched to photographs', 'Service mentions matched to photographs', 'Speech matched to business imagery', 'Source provenance', 'User approval of information', 'Prevent unsupported claims', 'Scraped text treated as untrusted data'])
  set('SCR', l, CN, { src: 'personalization/scraplingFacts.ts, speechModes.js websiteSegments, speechScript.js sanitizeUntrusted, guided/useSpokenLine.ts', tests: 'speechModesAdapters.test.ts, speech-modes-window.test.js, speech-script.test.js', rem: 'Only facts that are verified (http(s) source, readable text, unexpired offer) AND ticked by the user reach a script. Unit/DOM-tested; no live Scrapling run and not driven in a browser.' });

// Variables
set('VAR', 'Uses the existing canonical token resolver', CN, { src: 'useSpokenLine.ts resolveTokensInText' });
set('VAR', 'Fallback scripts', IV, { src: 'smartSpeechModal.js, speechModes.js', ev: 'docs/evidence/smart-speech/modes/bookends-whisper.json: with no contact, the fallback intro and outro were spoken (Whisper 1.0)' });
set('VAR', 'Unresolved tokens never spoken or rendered', CN, { src: 'speechScript.js assertNoTokens, speechQa.ts', ev: 'modes/bookends-whisper.json: no token heard in the spoken fallback', rem: 'Spoken path heard in a browser; on-screen text not render-verified.' });
for (const l of ['Token autocomplete', 'Missing-token detection', 'Pronunciation overrides', 'URL pronunciation formatting', 'Phone pronunciation formatting', 'Currency pronunciation formatting', 'Resolved speech preview', 'Resolved on-screen text preview'])
  set('VAR', l, CN, { src: 'speechScript.js, speechModeUi.js', tests: 'speech-script.test.js, speech-modes-window.test.js', rem: 'Unit/DOM-tested; not driven in a real browser. URL/phone/currency spoken forms are English only.' });

// Tests
set('TST', 'Test A: free English narration MP4', IV, { src: 'tests/e2e/smart-speech-app.spec.js', tests: 'smart-speech-app.spec.js', ev: 'docs/evidence/smart-speech/real-app/README.txt: Piper in the browser, real app render, no inference host requested', rem: 'Personalization Modal path only; the timeline editor path is separate.' });

// Real-window run
set('TST', 'Test R: real browser UI', IV, { src: 'tests/e2e/smart-speech-app.spec.js, tests/e2e/smart-speech-timeline.spec.js, playwright.smart-speech.config.js', tests: 'smart-speech-app.spec.js and smart-speech-timeline.spec.js (both committed, both pass)', ev: 'docs/evidence/smart-speech/real-app/README.txt (Personalization Modal) and docs/evidence/smart-speech/real-app-timeline/ (Timeline Editor: uploaded 12 s video dragged onto V1, Piper line added, Draft 720p export: h264+aac, 12.50 s, mean -25.6 dB, Whisper heard the line, no inference host)', rem: 'Both the Draft 720p preset and the DEFAULT 1080p preset pass on a warm dev server (docs/evidence/smart-speech/real-app-timeline-1080p/: h264 1920x1080 + aac, render 18 s). A cold or contended machine stalled at 0% for 20 min in earlier runs; that cause was not isolated.' });

set('VAR', 'URL pronunciation formatting', IV, { src: 'speechScript.js formatUrls/formatEmails', tests: 'speech-script.test.js', ev: 'docs/evidence/smart-speech/spoken-forms/README.txt: Piper says "Acme Dental dot com" and the email, Whisper-small heard both (AcmeDental.com stays unchanged in captions and on-screen text)', rem: 'Heard in English only. Wording for es, fr, de, pt, it is unit-tested, not heard. A lowercase glued brand (acmedental.com) cannot be split.' });
// HeadTTS
const HEV = 'docs/evidence/smart-speech/headtts-run.txt, modal-headtts-qa.png, headtts-whisper.json';
set('ENG', 'HeadTTS: browser speech generation', IV, { src: 'agent/headRuntime.js, headSpeech.js, audioGen.js', ui: 'Smart Speech > Timed', tests: 'head-speech.test.js', ev: HEV, rem: 'q8 voice is less intelligible than Supertonic (Whisper 0.83 vs 0.98 on one line). WebGPU untested.' });
for (const l of ['HeadTTS: word timestamps', 'HeadTTS: duration detection', 'HeadTTS: sentence timestamps'])
  set('ENG', l, IV, { src: 'agent/headRuntime.js, headSpeech.js, speechTiming.js', ui: 'Smart Speech > Timed, clip.tts.timing', tests: 'head-speech.test.js', ev: HEV, rem: 'Word times not yet checked against an independent aligner.' });
for (const l of ['HeadTTS: phoneme timestamps', 'HeadTTS: viseme timestamps'])
  set('ENG', l, CN, { src: 'agent/headSpeech.js nativeTimingFromHead', tests: 'head-speech.test.js', rem: 'Collected and stored on the clip (timing.visemes / timing.phonemes); nothing consumes them yet (no avatar).' });
set('ENG', 'HeadTTS: synchronized captions', CN, { src: 'speechTiming.js captionCues', ui: 'clip.tts.timing.captions', rem: 'Captions are built from native words; not yet rendered in an export.' });
set('ENG', 'HeadTTS: preferred when precise timing is needed', CN, { src: 'agent/smartSpeechModal.js', rem: 'Offered as its own provider; no automatic selection yet.' });

// Piper
const PEV = 'docs/evidence/smart-speech/piper-run.txt, piper-whisper-4lang.json, piper-ar-mp4-whisper.json';
set('ENG', 'Piper: execution runtime', IV, { src: 'ml/piper.worker.js, ml/vendor/piper, agent/piperSpeech.js', ui: 'Smart Speech > Piper', tests: 'piper-speech.test.js', ev: PEV, rem: 'No checksum check on voice files; WebGPU not used.' });
set('ENG', 'Piper: available languages', IV, { src: 'agent/piperVoices.js', ui: 'Language list for Piper', tests: 'piper-speech.test.js', ev: PEV, rem: '34 listed; en, es, ar, zh generated and heard; the rest not individually tested.' });
set('ENG', 'Piper: available voices', CN, { src: 'agent/piperVoices.js', ui: 'voice card', tests: 'piper-speech.test.js', ev: PEV, rem: '124 listed, 6 generated. Every voice must be generated before this counts.' });
set('ENG', 'Piper: dynamic voice downloads', IV, { src: 'agent/piperSpeech.js', ui: 'confirm with size before each voice', tests: 'piper-speech.test.js', ev: PEV });
set('ENG', 'Piper: speed controls', CN, { src: 'ml/vendor/piper/vits-web.js (length_scale / speed)', ui: 'Speed slider', rem: 'Wired; not yet heard at another speed.' });
set('ENG', 'Piper: personalized speech', CN, { src: 'agent/smartSpeech.js', rem: 'Same token path as other voices; not run with Piper.' });
set('ENG', 'Piper: previews', CN, { src: 'smartSpeechModal.js preview', ui: 'Preview button', ev: PEV, rem: 'Preview exercised with Arabic.' });
set('ENG', 'Piper: regional accents', CN, { src: 'agent/piperVoices.js', rem: 'Locales (en-GB, es-MX, pt-BR...) are listed in voice labels; not offered as a separate accent filter.' });
set('LANG', 'Arabic', CN, { src: 'Piper ar_JO voices', ev: PEV, rem: 'Speech generated and an MP4 exported (Whisper 0.86). Translation en->ar passes the checks with M2M100 (real Chromium run); not read by a native speaker; captions/RTL not verified in an export.' });

// Sherpa-ONNX (WebAssembly): speech detection and recognition. TTS, streaming, speaker id, diarization, punctuation, tagging, separation: not started (see SMART_SPEECH_BLOCKERS.md)
const SH = 'src/lib/editor/ml/sherpa.worker.js, agent/sherpaSpeech.js, agent/sherpaModels.js, public/vendor/sherpa';
const SHEV = 'docs/evidence/smart-speech/sherpa-run.txt, sherpa-asr-vad-lid-run.json';
set('ENG', 'Sherpa-ONNX: browser WASM inference', IV, { src: SH, tests: 'sherpa-speech.test.js, sherpa-timing.test.js', ev: SHEV, rem: 'Runs in Chromium single-threaded, no COOP/COEP needed; production bundle of the worker checked too.' });
set('ENG', 'Sherpa-ONNX: offline speech recognition', IV, { src: SH, tests: 'sherpa-speech.test.js', ev: SHEV, rem: 'Whisper tiny/base (99 languages, segment text and times) and SenseVoice (zh, yue, en, ja, ko, with per-token times). Whisper-tiny similarity 0.98 on two English clips, 0.77 on 8 kHz audio. No UI control yet; used by timing when SenseVoice was already agreed to.' });
set('ENG', 'Sherpa-ONNX: voice activity detection', IV, { src: SH, tests: 'sherpa-speech.test.js', ev: SHEV, rem: 'Silero VAD: segment starts/ends checked on real clips (needs 512-sample feeding). Not exposed in the UI.' });
set('ENG', 'Sherpa-ONNX: language identification', CN, { src: SH, ev: SHEV, rem: 'Language tag per segment from SenseVoice (zh, ja, ko, yue, en all correct on one clip each) and Whisper (en, ja, ko). Not the standalone spoken-language-ID model (not in this build); one clip per language only.' });
set('ENG', 'Sherpa-ONNX: model downloading and caching', CN, { src: 'ml/sherpa.worker.js (Cache API), agent/sherpaSpeech.js (consent per model)', tests: 'sherpa-speech.test.js', ev: SHEV, rem: 'Asks with size and licence before each model; files pinned to a revision. Re-use across browser sessions and deletion not exercised.' });
set('ENG', 'Sherpa-ONNX: speech enhancement', IP, { ev: 'docs/evidence/smart-speech/sherpa-run.txt', rem: 'The GTCRN wasm runs in Chromium (SNR 0.5 -> 8.3 dB on synthetic white noise) but is not vendored or wired: needs its own 13 MB wasm and a UI decision.' });
set('ALN', 'Silero VAD', IV, { src: SH, ev: SHEV, rem: 'Through sherpa-onnx (Silero model inside the runtime).' });
set('ALN', 'Sherpa alignment', IV, { src: 'agent/sherpaSpeech.js sherpaWordTranscriber, agent/speechTiming.js', tests: 'sherpa-speech.test.js, sherpa-timing.test.js', ev: SHEV, rem: 'Real Piper zh and en speech aligned to its script from SenseVoice token times (11/12 and 6/10 words matched, rest interpolated). Only used when SenseVoice was already agreed to.' });

// Chatterbox / Qwen3-TTS / Beam worker (client + deployment spec written; the worker has NOT been deployed or run: needs owner approval of GPU cost)
const WK = 'agent/workerSpeech.js, agent/smartSpeechWorkerPanel.js, backend/beam/speech_worker';
const WR = 'Not deployed to Beam, so no real Chatterbox or Qwen3-TTS audio has been produced. Client unit-tested against a stub worker; worker service tested with a stub synthesiser.';
for (const l of ['Chatterbox: multilingual speech', 'Chatterbox: exaggeration controls', 'Chatterbox: optional worker execution', 'Qwen3-TTS: multilingual speech', 'Qwen3-TTS: instruction-controlled styles', 'Qwen3-TTS: multiple speakers', 'Qwen3-TTS: optional worker execution']) {
  set('ENG', l, CN, { src: WK, ui: 'Smart Speech > Worker voices', tests: 'worker-speech.test.js, backend/beam/speech_worker/test_worker.py', rem: WR });
}
for (const l of ['Beam: on-demand execution', 'Beam: capability detection', 'Beam: progress', 'Beam: cancellation', 'Beam: temporary media cleanup', 'Beam: explicit cost shown', 'Beam: never silent']) {
  set('SEC', l, CN, { src: WK, tests: 'worker-speech.test.js, backend/beam/speech_worker/test_worker.py', rem: WR });
}
set('SEC', 'Beam: shared backend', 'NOT STARTED', { rem: 'The repo has no Beam backend or open-model TTS function to share; the worker is a new, user-deployed Beam app.' });
set('SEC', 'Beam: job recovery', 'NOT STARTED', { rem: 'Leftover jobs are deleted on the next job and by the worker TTL; a finished job is not re-fetched after the window closes.' });

// Video analyzer (Analyze video panel in the Personalization Modal; src/features/personalization/shared/personalization/localAI/analysis, guided/VideoAnalyzerView.tsx)
const AN = 'docs/evidence/video-analyzer: multi-scene.index.json, presenter.index.json, presenter-florence2.index.json, multi-scene-clip.index.json, analyzer-*.png (real Chromium, tests/e2e/video-analyzer.spec.js)';
const ANS = 'localAI/analysis/structure.worker.ts, analysisPipeline.ts, VideoAnalyzerView.tsx';
for (const l of ['Metadata extraction', 'Duration detection', 'Frame extraction', 'Shot boundary detection', 'Scene detection', 'Scene thumbnails', 'Scene durations'])
  set('ANA', l, IV, { src: ANS, ui: 'Analyze video panel', tests: 'videoAnalyzer.test.ts, videoAnalyzerView.test.tsx, e2e/video-analyzer.spec.js', ev: AN, rem: 'Verified on a 14 s 3-scene clip (cuts found at 6.0 s and 10.0 s) and the presenter clip, in a Web Worker with WebCodecs.' });
set('ANA', 'Visual scene descriptions', IV, { src: 'readers.ts readDescriptions (Florence-2, CLIP)', ui: 'Describe each scene (opt-in, size shown)', ev: AN, rem: 'Opt-in only. Labelled as automatic suggestions. CLIP labels below 45% are dropped.' });
set('ANA', 'OCR with timestamps', IV, { src: 'readers.ts readOnScreenText (Tesseract)', ui: 'Read the text on screen (about 7 MB, asked first)', tests: 'e2e/video-analyzer.spec.js', ev: AN, rem: 'English only; text is per scene, not per frame.' });
for (const l of ['Existing offer recognition', 'Existing CTA recognition'])
  set('ANA', l, IV, { src: 'videoContentIndex.classifyText + ocrIntel', ev: AN, rem: '"Grand Opening Sale" read as an offer and "Visit acme.example" as a CTA from the multi-scene clip; held for confirmation, never added automatically.' });
for (const l of ['Original audio extraction', 'Original narration transcription', 'Speech detection', 'Silence detection'])
  set('ANA', l, IV, { src: 'readers.ts readSpeech (Whisper tiny), structure.worker.ts audio level', ui: 'Transcribe what is said (about 40 MB, asked first)', ev: AN, rem: 'Presenter clip transcribed ("I hope this short video is done for you."); silent scenes marked from the audio level.' });
for (const l of ['Scene summaries', 'Narration recommendations', 'Scene classification', 'Confidence indicators', 'Manual scene splitting', 'Manual scene merging', 'Manual scene descriptions', 'Reusable VideoContentIndex', 'Analysis reused across recipients'])
  set('ANA', l, IV, { src: 'analysisRecord.ts, sceneScript.ts, indexCache.ts, VideoAnalyzerView.tsx', ui: 'scene cards in the Analyze video panel', tests: 'videoAnalyzer.test.ts, videoAnalyzerView.test.tsx, e2e/video-analyzer.spec.js', ev: AN, rem: 'Cached per source hash in IndexedDB; a reload and another recipient reused it without reading the video.' });
set('ANA', 'Template timeline metadata preferred', CN, { src: 'templateMetadata.ts, VideoAnalyzerPanel.tsx', tests: 'videoAnalyzer.test.ts, e2e (harness template)', rem: 'Verified with a template object on the harness; not with a catalog Motion template chosen in the real modal.' });
set('ANA', 'No invented business claims', IV, { src: 'sceneScript.ts', tests: 'videoAnalyzer.test.ts', ev: AN, rem: 'Lines come only from on-screen text, original speech, or the business details already entered; prices and offers read from the picture are held back until the person adds them.' });

// Dubbing (free, local): real Chromium run of the pipeline, es and fr, MP4 probed, video stream copied, audio transcribed back
const DUBEV = 'docs/evidence/smart-speech/dub/README.txt: real Whisper + OPUS-MT + Piper + mediabunny in Chromium; es and fr MP4 (h264+aac), Spanish/French speech confirmed by Whisper, onset drift 0-0.05 s';
const DUBSRC = 'localAI/dubbing/*, guided/DubLocalPanel.tsx';
for (const [l, o] of Object.entries({
  'Detect source language': { rem: 'Guessed from the transcript words (en detected in the real run); no acoustic language ID, the person can pick it.' },
  'Extract original audio': {}, 'Transcribe original narration': {}, 'Detect speech segments': {}, 'Detect silence': {},
  'Translate narration': { rem: 'es and fr real; other offered pairs carry the unread-pair warning. en to ja, zh and ar run through the large M2M100 translator with names protected and the unchanged quality gate (docs/evidence/smart-speech/dub-arzhja: one 10 s line, real Chromium, MP4 exported, Whisper hears each language); none read by a native speaker; other sources into ar/zh/ja are not offered.' },
  'Generate dubbed speech': {}, 'Align translated speech': { rem: 'Dub start is placed on the speech onset measured from the audio.' },
  'Adjust duration': { rem: 'Trim, speed up to 1.25x, use the gap after the line; overflow is flagged, never cut.' },
  'Preserve background audio': { rem: 'Only OUTSIDE the speech windows. Without source separation, music inside a window is muted or lowered with the voice.' },
  'Translated captions': {}, 'Export dubbed MP4': {}, 'Multiple language versions': { rem: 'es and fr in one run; ja, zh and ar together in one run (dub-arzhja).' },
  'Described as audio replacement, not lip-sync': { ev: 'dubLocalPanel.test.tsx asserts the on-screen wording', src: DUBSRC },
})) set('DUB', l, IV, { src: DUBSRC, ui: 'Spoken personalization > Dub into other languages', tests: 'dubbing.test.ts, dubLocalPanel.test.tsx', ev: DUBEV, ...o });
for (const l of ['Preview original', 'Preview dubbed', 'Compare audio tracks'])
  set('DUB', l, CN, { src: DUBSRC, ui: 'Spoken personalization > Dub into other languages', tests: 'dubLocalPanel.test.tsx', rem: 'Unit-tested in jsdom; the panel was not driven in the full app in a real browser (sandbox memory, see BLOCKERS).' });
set('DUB', 'Separate narration and background', 'NOT STARTED', { rem: 'No source separation exists in the browser stack here; the original voice is muted or lowered in speech windows instead.' });
set('DUB', 'Identify speaker segments', 'NOT STARTED', { rem: 'Segments are by pause and sentence, not by speaker.' });

// Batch personalized MP4 videos (BatchVideoPanel, localAI/batch/*): real Chromium runs, evidence under docs/evidence/smart-speech/batch-video
const BV = 'docs/evidence/smart-speech/batch-video';
const BVS = 'guided/BatchVideoPanel.tsx, localAI/batch/personalizedVideoBatch.ts, videoBatchRun.ts', BVT = 'batchPersonalizedVideo.test.ts', BVE = 'docs/evidence/smart-speech/batch-video/A-10-recipients, B-interrupt-resume, C-benchmark-100';
set('BAT', 'CSV paste', IV, { src: BVS, ui: 'Batch personalized MP4 videos > CSV tab', tests: BVT, ev: BVE });
set('BAT', 'CSV upload', CN, { src: 'localAI/batch/csvSafe.ts readCsvFile', ui: 'Choose CSV file', tests: BVT, rem: 'Parser unit-tested (BOM, quotes, limits, formula cells); the file chooser was not driven in a browser.' });
set('BAT', 'Saved client selection', CN, { src: 'localAI/batch/recipients.ts recipientsFromProfiles', ui: 'Saved clients tab', tests: BVT, rem: 'Unit-tested; not driven in a browser.' });
set('BAT', 'Discovered business selection', CN, { src: 'recipients.ts recipientsFromProfiles', ui: 'This business tab', tests: BVT, rem: 'Unit-tested; not driven in a browser.' });
for (const l of ['Column-to-token mapping', 'Offer mapping', 'CTA mapping']) set('BAT', l, IV, { src: BVS, ui: 'Map columns', tests: BVT, ev: BVE });
for (const l of ['Language mapping', 'Voice mapping', 'Pronunciation mapping']) set('BAT', l, CN, { src: 'recipients.ts autoMapColumns', ui: 'Map columns', tests: BVT, rem: 'Unit-tested; real runs used one English Piper voice and no per-recipient voice, language or pronunciation column.' });
for (const l of ['Missing-token validation', 'Duplicate detection', 'Recipient preview']) set('BAT', l, CN, { src: 'recipients.ts checkRecipients', ui: 'Check list before approval', tests: BVT, rem: 'Unit-tested; real runs had complete, unique recipients (all rows ready).' });
set('BAT', 'Batch preview', CN, { src: BVS, ui: 'Make a sample video', rem: 'Sample button not driven in a real run.' });
set('BAT', 'Batch approval', IV, { src: BVS, ui: 'Approval box gates Start', ev: BVE });
for (const l of ['Recipient-specific script', 'Recipient-specific speech', 'One MP4 per recipient']) set('BAT', l, IV, { src: BVS, ui: 'Start', tests: BVT, ev: BVE + ': 10 and 100 distinct MP4s, Whisper and OCR checked for 10' });
set('BAT', 'Recipient-specific timing', CN, { src: 'personalizedVideoBatch.ts', ev: BVE, rem: 'Timing is estimated (labelled, never verified) for Piper; native timing only with the Head voice, not run in a batch.' });
for (const l of ['Recipient-specific visual sync', 'Recipient-specific captions']) set('BAT', l, CN, { src: 'personalizedVideoBatch.ts', tests: BVT, rem: 'Only applied when timing is verified; unit-tested, not rendered in a real batch.' });
set('BAT', 'Recipient-specific audio mix', CN, { src: 'personalizedVideoBatch.ts', rem: 'Speech track replaced per recipient; ducking not measured in a batch.' });
set('BAT', 'Multiple languages per recipient', CN, { src: 'personalizedVideoBatch.ts', tests: BVT, rem: 'Language column unit-tested; real runs English only.' });
for (const l of ['Batch progress', 'Per-recipient progress']) set('BAT', l, IV, { src: BVS, ui: 'Summary and job list', ev: BVE });
for (const l of ['Per-recipient errors', 'Retry failed']) set('BAT', l, CN, { src: BVS, ui: l, tests: BVT, rem: 'Unit-tested with fake renderers; not driven in a real browser.' });
for (const l of ['Resume', 'IndexedDB checkpoints', 'Resume after browser restart', 'Reuse completed jobs']) set('BAT', l, IV, { src: 'videoBatchRun.ts', ui: 'Resume banner and button', tests: BVT, ev: BVE + ': browser closed mid-batch; 3 finished MP4s kept byte-identical, only 3 made after resume; two out-of-memory browser crashes in the 100 run resumed' });
set('BAT', 'Speech cache with full key', CN, { src: 'localAI/batch/speechIsolationCache.ts', tests: BVT, ev: BVE, rem: 'Key (recipient, provider, model revision, voice, language, speed, pronunciation, text) unit-tested and recorded per recipient in the manifest; 0 hits in real runs because every recipient is distinct.' });
set('BAT', 'Recipient-isolated cache', IV, { src: 'speechIsolationCache.ts', tests: BVT, ev: BVE + ': 100 distinct keys and spoken lines; no other recipient words in any of the 10 transcribed and OCR-read videos' });
set('BAT', 'Shared analysis cache', CN, { src: 'personalizedVideoBatch.ts analyzeTemplate', tests: BVT, rem: 'Template analysed once per batch (unit-tested); not measured separately in the browser.' });
for (const l of ['Individual downloads', 'ZIP or streaming download', 'Recipient-to-video manifest']) set('BAT', l, IV, { src: BVS + ', zipStore.ts', ui: 'Download MP4, Download ZIP, Manifest', tests: BVT, ev: BVE + ': ZIP streamed to a file handle and as a Blob, both pass unzip -t; manifest sha256 matches all 100 files' });
set('BAT', 'Optional worker execution', 'NOT STARTED', { rem: 'Renders run on the page main thread, one at a time.' });
set('BAT', '10 distinct verified MP4s', IV, { ev: BV + '/A-10-recipients: ffprobe, Whisper-small, OCR, isolation check', rem: 'Whisper heard 9 of 10 first names and 10 of 10 business names (fuzzy); every transcript was closest to its own script.' });
set('BAT', '100-recipient benchmark', IV, { ev: BV + '/C-benchmark-100: 100 of 100 made, 0 failed, 18.6 min wall, 10.7 s per video (shared, memory-limited sandbox)', rem: 'Two browser out-of-memory crashes were resumed from the checkpoints; browser memory grew to about 7 GB.' });

// Real-app extra runs (tests/e2e/smart-speech-extra-*.spec.js, headless Chromium, no mocks, paid hosts [] in every run)
const XE = 'docs/evidence/smart-speech/real-app-extra';
const XS = 'playwright.smart-speech.config.js';
for (const l of ['Pause', 'Cancel']) set('BAT', l, IV, { src: BVS, ui: l, tests: 'smart-speech-extra-A-batch.spec.js (A2)', ev: XE + '/A-batch/A2-pause-resume-cancel-retry: pause lets the running video finish then holds 20 s, resume finished 4 of 4, cancel read "Cancelled · 0 of 4 done"; files checked with ffprobe and Whisper' });
set('BAT', 'Retry failed', CN, { src: BVS, tests: 'smart-speech-extra-A-batch.spec.js (A2)', ev: XE + '/A-batch/A2-pause-resume-cancel-retry: Retry after Cancel made 4 of 4', rem: 'Retrying cancelled videos was driven for real; a genuinely failed render (provider error) was not forced.' });
for (const l of ['Upload video', 'Assign target voices']) set('DUB', l, IV, { src: DUBSRC, ui: 'Spoken personalization > Dub into other languages', tests: 'smart-speech-extra-B-dub.spec.js', ev: XE + '/B-dub: real MP4 uploaded in the modal, Spanish picked, dubbed; export h264+aac, video stream byte-identical to the source, Whisper-small heard Spanish (similarity 0.98); analyze 181 s, dub 181 s', rem: 'Whisper-base misheard "Schedule" in the source; the translation followed what was heard.' });
set('REN', 'Audio asset persisted', IV, { src: 'cinegen/components/edit/timeline-host-actions.ts persistLocalMedia', tests: 'smart-speech-extra-D-persist.spec.js', ev: XE + '/D-persist: the Smart Speech clip file is stored in the browser media store and decodes to 4.08 s after a reload', rem: 'Real bug fixed: the narration blob was never stored, so the clip lost its audio after a reload.' });
for (const l of ['Save project state', 'Restore project state']) set('TLN', l, IV, { src: 'cinegen/lib/db-converters.ts (stage1_json tts)', tests: 'smart-speech-extra-D-persist.spec.js, smart-speech-clip-persist.test.ts', ev: XE + '/D-persist: text, provider, voice, word timing and captions saved in the project and identical after reload and reopening from the Project Manager; clip drawn on the timeline', rem: 'Real bug fixed: clip.tts was dropped on save. Timing is the estimated kind (no recogniser in the run).' });
set('TST', 'Test T: persistence', IV, { src: 'tests/e2e/smart-speech-extra-D-persist.spec.js', tests: XS, ev: XE + '/D-persist' });
set('TST', 'Playwright I: persistence', IV, { src: 'tests/e2e/smart-speech-extra-D-persist.spec.js', tests: XS, ev: XE + '/D-persist' });
set('TST', 'Playwright H: batch', IV, { src: 'tests/e2e/smart-speech-extra-A-batch.spec.js', tests: XS, ev: XE + '/A-batch: 10 recipients through the modal -> 10 distinct h264/aac MP4s in 63 s, Whisper heard every name; pause, resume, cancel, retry' , rem: 'Recipients were pasted; the CSV file chooser was not driven.' });
set('TST', 'Playwright J: recovery', IV, { src: 'tests/e2e/smart-speech-extra-A-batch.spec.js (A3)', tests: XS, ev: XE + '/A-batch/A3-reload-resume: page reloaded mid-batch, banner "1 of 4 videos are finished and kept in this browser", finished video byte-identical after resume, 3 more made, all verified' });
set('TST', 'Playwright E: translate and dub', IV, { src: 'tests/e2e/smart-speech-extra-B-dub.spec.js', tests: XS, ev: XE + '/B-dub' });
set('TST', 'Playwright K: provider switching', CN, { src: 'tests/e2e/smart-speech-extra-E-providers.spec.js', tests: XS, ev: XE + '/E-providers: piper -> head switched in one window (piper.worker.js + piper-voices, then blob worker + Kokoro-82M), multi (supertonic.worker.js) and local each generated audio Whisper heard', rem: 'All four providers in one page were OOM-killed twice on this shared machine, so the four-way switch in one page was not shown; providers were run in groups.' });
set('MODE', 'Mode 4: local instruction model', IV, { src: 'localAI/analysis/narrationLlm*.ts, narrationLlm.worker.js, lib/editor/agent/speechModeUi.js', ui: 'Personalize > Analyze video > Send to Smart Speech > From the video > "Write the lines with a small AI model on this device"', tests: 'narrationLlm.test.ts (19), narrationLlm.real.test.ts (real model, opt-in), smart-speech-extra-H-llm-narration.spec.js', ev: 'docs/evidence/smart-speech/llm-narration: real SmolLM2-360M run in the browser (confirmation with size, 16-22 s per line in WASM), fact check rejected a line with an unsupported word, approved lines spoken by Piper, exported h264+aac MP4, Whisper heard them, no paid host. Node CPU: 1 of 9 lines accepted over 3 videos; the checker rejected invented words, numbers and names.', rem: 'Yield is low with a 360M model (it mostly keeps the template); WebGPU path not tested (no GPU here); one English video set.' });

// Duration fitting, finished chain (docs/evidence/smart-speech/duration-fit, agent B)
const DF = 'docs/evidence/smart-speech/duration-fit';
const DFT = 'fitting/__tests__/fitChain.test.ts, dubbing/__tests__/dubFit.test.ts, speech-target.test.js, speech-ripple.test.js, clearOfVoiceovers.test.js';
const DFS = 'localAI/fitting/{durationFit,shortenLine,chooseWording,stretch}.ts, dubbing/pipeline.ts, guided/DubLocalPanel.tsx';
const DFE = DF + ': real Chromium dub of the 10 s sample into ja, zh, ar (ffprobe + Whisper segment times). Window ends 6.13 s. Extend 3 s: ja +0.08 s, zh -0.27 s, ar +1.49 s (was +2.66 s). Extend 0.5 s: ar flagged with the "It needs a decision" warning.';
for (const l of ['Shorten wording', 'Natural speed adjustment', 'Extend eligible scenes', 'Flag unresolved conflicts', 'Overflow detection', 'Duration warnings', 'Configurable scene extension limit']) set('FIT', l, IV, { src: DFS, ui: 'Dub into other languages: "Let a dub run past its line", "Shorten the wording", speed select; row warning', tests: DFT, ev: DFE, rem: 'Verified in the dub flow only. The Smart Speech window versions of these (speechFit, fit panel) are jsdom-tested, not driven in a real browser.' });
set('FIT', 'Preserve required personalized content', IV, { src: 'fitting/shortenLine.ts, chooseWording.ts, dubbing/terms.ts', tests: DFT, ev: DFE + ' Names, price and URL were kept in every language.', rem: 'Shortening masks keep terms, {{tokens}}, URLs and every number before any rule runs; unit-tested for each rule.' });
for (const l of ['Fixed video duration', 'Flexible video duration']) set('FIT', l, CN, { src: 'agent/smartSpeechModal.js "Video length" fixed/flexible', tests: 'speech-target.test.js', rem: 'Window-tested in jsdom only; the dub flow uses a fixed video length (a run-on limit instead).' });
set('FIT', 'Configurable maximum speech speed', CN, { src: 'smartSpeechModal.js "Fastest natural speech speed", DubLocalPanel speed select (up to 1.5x)', tests: DFT, rem: 'Unit/window-tested; the speed select was not varied in the real browser (all runs used 1.25x).' });
for (const l of ['Timeline ripple updates', 'Transition recalculation', 'Caption recalculation', 'Visual layer recalculation']) set('FIT', l, CN, { src: 'agent/speechRipple.js planRipple (built on recomputeFrames), cinegen timeline-host-actions.ts rippleTimeline', tests: 'speech-ripple.test.js', rem: 'Unit-tested: later clips shift, ending layers extend, spanning overlays/cues/captions stretch. Only for a single selected still-image clip; not driven in a real Timeline Editor.' });
set('FIT', 'Pitch-preserving time stretching', CN, { src: 'fitting/stretch.ts (pluggable registry)', tests: 'fitChain.test.ts', rem: 'Step exists and is skipped with a message while nothing is registered (agent A owns the SoundTouch stretcher).' });
for (const l of ['Freeze approved final frames', 'Loop approved B-roll']) set('FIT', l, NC, { src: 'fitting/durationFit.ts', tests: 'fitChain.test.ts', rem: 'Chain branch unit-tested, but no host passes canFreeze/canLoopBroll yet, so it never runs in the app.' });
set('FIT', 'Existing speech overlap detection', IV, { src: 'agent/speechModes.js placeBookend/clearOfVoiceovers, speechModeUi.js', tests: 'clearOfVoiceovers.test.js', ev: DF + '/modes: Intro and outro in a real browser, 5 voiceover cards (scene, Anna, Ben, intro, outro) with no pairwise overlap; Timeline QA dialog reports nothing', rem: 'Fixes the known intro-over-voiceover bug; the room limit in the plain fit panel is still jsdom-tested.' });
// Forced alignment, Timeline Editor analyzer, website facts -> narration cues (agent E, real Chromium + onnxruntime-web, no paid host)
const AE = 'docs/evidence/smart-speech/alignment-analyzer-scrapling';
const AEF = AE + '/README.md, browser-forced-vs-whisper.json, captions-forced-{en,es}.srt/.vtt';
set('ALN', 'Forced alignment', IV, { src: 'agent/ctcAlignCore.js, forcedAlignment.js, ml/ctcAlign.worker.js (onnxruntime-web), speechTiming.js', ui: 'Smart Speech > Align to script (asks first, shows size and licence)', tests: 'ctc-align.test.js, tests/e2e/smart-speech-alignment.spec.js', ev: AEF + ': real Piper en + es speech in Chromium; the person is asked (91 MB / 339 MB) before the pinned wav2vec2 file is downloaded, size and SHA-256 checked; forced word times with a confidence each (en 10/10 words, 0.88; es 10/10, 0.82); compared with Whisper on the same audio: start deviation mean 0.152 s (max 0.238) en, 0.164 s (max 0.307) es', rem: 'English and Spanish only. Whisper word times are themselves late by about 0.15 s, so the deviation is a consistency check; forced starts sit within 0.02 s of the audio energy onset (Node check).' });
set('ALN', 'CTC alignment models', IV, { src: 'agent/ctcAlignCore.js CTC_MODELS (Xenova/wav2vec2-base-960h, XDcobra/wav2vec2-large-xlsr-53-spanish-ONNX, Apache-2.0, pinned revision)', tests: 'ctc-align.test.js, smart-speech-alignment.spec.js', ev: AEF, rem: 'Only en and es have a pinned model. The 1100-language MMS aligner is CC-BY-NC-4.0 and is excluded.' });
for (const l of ['WhisperX', 'Stable-TS', 'Montreal Forced Aligner']) set('ALN', l, BL, { src: 'agent/speechAlignmentRegistry.js (listed as rejected), SMART_SPEECH_API_INTEGRATION_MATRIX.md', rem: 'Python-only (PyTorch / Kaldi): no browser build, so worker-only. Not faked.' });
set('ALN', 'Manual timing correction', CN, { src: 'agent/ctcAlignCore.js editWordTiming, smartSpeechModal.js word-time table (data-word-times), preview/audioMix.ts (edited, confidence kept)', ui: 'Smart Speech > word times table', tests: 'ctc-align.test.js (edit keeps the source label, marks the word edited, rebuilds captions)', rem: 'Unit-tested; the table was not driven in the browser, and an edited word was not reloaded from a saved project.' });
set('CAP', 'SRT export', CN, { src: 'social/subtitles.ts toSrt fed the forced captions', tests: 'smart-speech-alignment.spec.js', ev: AE + '/captions-forced-en.srt, captions-forced-es.srt: written in real Chromium by the app\'s own writer from forced word times, validateCues found no problem', rem: 'The export button in a studio was not driven with these captions.' });
set('CAP', 'WebVTT export', CN, { src: 'social/subtitles.ts toVtt fed the forced captions', tests: 'smart-speech-alignment.spec.js', ev: AE + '/captions-forced-en.vtt, captions-forced-es.vtt', rem: 'The export button in a studio was not driven with these captions.' });
set('ANA', 'Connected to the Smart Speech workflow', IV, { src: 'localAI/analysis/timelineAnalyze.ts, cinegen/lib/occ/smart-speech.ts analyzeScenes, timeline-host-actions.ts analysisSource, speechModeUi.js analyze block', ui: 'Timeline Editor (/?dev#/timeline) > Smart Speech > From the video / Scene by scene > Find the scenes (+ read the text on screen)', tests: 'timelineAnalyze.test.ts, speech-modes-window.test.js, tests/e2e/smart-speech-analyzer.spec.js', ev: AE + '/timeline-analyzer-run.json, timeline-*.png: real 14 s MP4 uploaded in the Timeline Editor; 1 scene before, 3 scenes after (cuts 5.8 s and 9.8 s into the clip for true cuts at 6.0 and 10.0), "about 7 MB" consent asked, on-screen text "Visit acme.example" read, Scene by scene mode fed', rem: 'English text only; no speech or describe stage in the Timeline Editor path.' });
for (const l of ['Logo sync', 'Offer sync', 'Website screenshot sync', 'Brand element sync']) set('SCR', l, CN, { src: 'agent/speechBusinessCues.js planBusinessCues, speechModeUi.js, useSpokenLine.ts cueLayers/addCues', tests: 'speech-business-cues.test.js, speech-modes-window.test.js, scrapling-real-audio.test.js', ev: AE + '/scrapling-browser-run.json, scrapling-recipient-isolation.json: verified + approved facts planned in real Chromium from forced timing of real Piper speech: product at 2.60 s, offer at 4.90 s, CTA at 6.00 s, each on its own layer with page address and method', rem: l === 'Website screenshot sync' ? 'Planner supports a screenshot asset on a free picture slot, but the Scrapling profile carries no screenshot; unit-tested only.' : 'Layer ids were a test composition, not the layers of a rendered project; logo cue is unit-tested only.' });
for (const l of ['Offer when announced', 'CTA when spoken']) set('VIS', l, CN, { src: 'agent/speechBusinessCues.js', tests: 'speech-business-cues.test.js, smart-speech-scrapling.spec.js', ev: AE + '/scrapling-browser-run.json', rem: 'Planned on forced word times in a real browser; the layer change was not rendered and checked in an exported video.' });
for (const l of ['Product image when mentioned', 'Service image when mentioned']) set('VIS', l, CN, { src: 'agent/speechBusinessCues.js', tests: 'speech-business-cues.test.js, smart-speech-scrapling.spec.js', ev: AE + '/scrapling-browser-run.json', rem: l.startsWith('Service') ? 'Unit-tested only.' : 'Planned on forced word times in a real browser; not rendered and checked in an exported video.' });

// Audio stretch and noise reduction (tests/e2e/smart-speech-extra-I-stretch-denoise.spec.js, real Chromium, paid hosts [] in every run)
const AS = 'docs/evidence/smart-speech/audio-stretch-rnnoise';
for (const [sec, l] of [['FIT', 'Pitch-preserving time stretching'], ['AUD', 'Pitch-preserving time stretch']]) set(sec, l, IV, { src: 'lib/audio/timeStretch.js (soundtouchjs 0.3.0, lazy chunk), agent/speechFit.js, smartSpeechModal.js', ui: 'Smart Speech window > Fit panel "Max stretch" (default 1.25x)', tests: 'timeStretch.test.js, speech-fit.test.js, local-speech.test.js, smart-speech-extra-I-stretch-denoise.spec.js (I1)', ev: AS + ': real Piper line 1.25x ratio 0.8000, F0 +0.07 semitones (naive resampling +3.9); real app export: plan "Stretched 1.24x", spoken span 6.46 s -> 5.22 s, F0 +0.2 semitones, MP4 5.504 s, Whisper 1.0', rem: 'LGPL-2.1 library bundled as a separate lazy chunk with notices. Full npm run build not run on the shared machine.' });
set('AUD', 'Noise reduction', IV, { src: 'lib/audio/noiseReduce.js (@jitsi/rnnoise-wasm 0.2.1, lazy chunk), speechModeUi.js, guided/TrackLevel.tsx', ui: 'Smart Speech > Recorded or uploaded narration > "Reduce background noise"; Audio panel voiceover "Reduce background noise"', tests: 'noiseReduce.test.js, speech-modes-window.test.js, trackLevel.test.tsx, smart-speech-extra-I-stretch-denoise.spec.js (I2)', ev: AS + ': real app export noise floor -30.73 dB -> -105.6 dB (ffmpeg astats), speech -0.76 dB, Whisper 1.0 vs 0.99', rem: 'Floor drop is gate-dominated. The Audio-panel button is unit-tested only (not clicked in a real browser). Original video sound is not cleaned.' });

// Rendering: sizes, rates, formats, sidecars, Path A, progress/cancel/retry (agent H; real Chromium, paid hosts [] in every run)
const TR = 'docs/evidence/smart-speech/timeline-rendering';
const TRT = 'src/cinegen/__tests__/export-ren.test.ts, tests/e2e/smart-speech-timeline-rendering.spec.js, tests/e2e/smart-speech-modal-rendering.spec.js';
const TRS = 'lib/export/exportCapabilities.ts, cinegen/components/export/export-settings.tsx + export-tab.tsx, cinegen/adapters/web-api.ts, personalization/exportResolution.ts, webExport.ts';
const TRE = (x) => TR + ': ' + x + ' (README.md has the connection path table)';
for (const l of ['Path A: preserve encoded video track', 'Path A: mix and encode audio', 'Path A: mux with Mediabunny', 'Automatic path selection']) set('REN', l, IV, { src: 'cinegen/lib/export/fastAudioPath.ts, localAI/dubbing/exportDub.ts, web-api.ts fastAudio', ui: 'Timeline Editor > Export > "Fast audio-only export" (offered only when eligible, otherwise the reason is shown)', tests: TRT, ev: TRE('fast-path-proof.json: video stream MD5 identical to the source, 192 vs 192 packets, same codec/profile/size/pix_fmt/frame rate; new AAC LC 48 kHz stereo audio; render-path label shown'), rem: 'Timeline Editor only, and only for a single untouched video clip (anything else falls back to the full render with a warning). Not offered in the Personalization Modal.' });
for (const [l, e] of [['720p', 'h264 720x1280 + aac (modal 25 fps, timeline 24 fps)'], ['1080p', 'h264 1920x1080 30 fps + aac'], ['4K where supported', 'h264 3840x2160 24 fps + aac, only offered after a WebCodecs probe says the encoder is there']]) set('REN', l, IV, { src: TRS, ui: 'Export > size presets / modal "Video size"', tests: TRT, ev: TRE(e), rem: l.startsWith('4K') ? 'The "4K unavailable" message was not seen live because this Chromium has the encoder; its logic is unit-tested.' : undefined });
for (const [l, e] of [['9:16', 'h264 720x1280'], ['1:1', 'h264 720x720'], ['Custom dimensions', 'custom 640x360 h264 + aac; size 8 gives an error and disables Render']]) set('REN', l, IV, { src: TRS + ', timelineToComposition.js size option', ui: 'Export > Aspect', tests: TRT, ev: TRE(e) });
set('REN', 'Frame rates', IV, { src: 'lib/export/exportCapabilities.ts FRAME_RATES, export-settings.tsx export-fps, StepPreviewApprove.tsx', ui: 'Export > Frame rate; modal fps select', tests: TRT, ev: TRE('24, 25 and 30 fps read back with ffprobe r_frame_rate'), rem: '50 and 60 are offered and probed but were not rendered.' });
set('REN', 'WebM fallback', IV, { src: 'lib/export/exportCapabilities.ts, export-settings.tsx, webExport.ts chooseWebExportProfile', ui: 'Export > Format WebM', tests: TRT, ev: TRE('fallback.webm: vp9 + opus'), rem: 'Explicit WebM choice verified; the automatic switch when H.264 is missing is unit-tested only because this Chromium has H.264.' });
set('REN', 'WAV export', IV, { src: 'export-tab.tsx wav format; localAI/audio/narrationWav.ts', ui: 'Export > Format WAV; modal "Narration (.wav)"', tests: TRT, ev: TRE('narration.wav: pcm_s16le stereo 48 kHz 8 s'), rem: undefined });
for (const l of ['Caption export', 'Timing metadata export']) set('REN', l, IV, { src: 'lib/export/sidecars.ts, cinegen/lib/export/timelineSidecars.ts, guided/ExportFilesPanel.tsx', ui: 'Export > Captions SRT/VTT/JSON, Timing JSON; modal Export files', tests: TRT, ev: TRE('captions.srt/.vtt/.json (ffprobe subrip), timing.json with the speech item'), rem: 'Narration timing is the estimated plan (unverified) unless the person aligned the script.' });
set('REN', 'Render progress', IV, { src: 'web-api.ts, exportClient.js, render-progress.tsx, webExport.ts onProgress', ui: 'Export progress bar', tests: TRT, ev: TRE('renderer progress callbacks captured from the runner: 12, 8 and 13 distinct values 0 to 1; modal 0..100 in 20 steps'), rem: 'The bar itself polls every 2 s; the proof is the renderer messages.' });
set('REN', 'Render cancellation', IV, { src: 'export-tab.tsx cancelRender, web-api.ts exportAborts, exportClient.js signal', ui: 'Export > Cancel', tests: TRT, ev: TRE('cancelled at about 60 percent: status cancelled, renderer stopped'), rem: undefined });
set('REN', 'Render retry', IV, { src: 'export-tab.tsx retryRender, render-progress.tsx, StepPreviewApprove.tsx modal-render-retry', ui: 'Export > Retry', tests: TRT, ev: TRE('Retry after a cancel started a new renderer call and completed'), rem: 'Verified after a cancel; no renderer failure was induced, and the modal "Try again" button was not clicked in a browser.' });
set('REN', 'Preview and export use the same timing plan', IV, { src: 'preview/audioMix.ts trackWindow/trackGainAt shared by preview and export; scripts/speech-live/audioPlacementCheck.mjs', tests: TRT, ev: TRE('modal: narration WAV first sound 0 vs MP4 0, last 3.74646 vs 3.74644 s; timeline: plan start 0 vs measured 0'), rem: 'Modal compares the WAV mix with the MP4; it does not play the browser preview and record it.' });
for (const l of ['No manual download and re-upload of speech', 'Smart Speech window opens from the Personalization Modal', 'Smart Speech window opens from the timeline editor']) set('TLN', l, IV, { src: 'guided/useSpokenLine.ts, TimelineEditorPage.jsx openSmartSpeech', tests: TRT, ev: TRE('the spec opens Smart Speech from the modal speak-script button and from the timeline lane button, adds the line and renders; no file was downloaded or re-uploaded by hand') });
for (const l of ['Add to timeline creates a playable clip', 'Clip becomes a composition audio track']) set('REN', l, IV, { src: 'guided/useSpokenLine.ts add, DemoPersonalizeProvider.tsx addAudioTrack', tests: TRT, ev: TRE('Add in a real browser, rendered MP4 carries the narration at the planned start') });
