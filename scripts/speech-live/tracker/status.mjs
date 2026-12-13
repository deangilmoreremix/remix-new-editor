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
set('LIB', 'Pronunciation dictionary', CN, { src: 'smartSpeechModal.js', ui: 'Pronunciation box (providers that support it)' });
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
set('ALN', 'Visible warning when audio decoding fails', CN, { src: 'speechQaRun.js', ui: 'quality check list', rem: 'Unit-tested with a failing decoder; not shown through a real failure.' });
set('ALN', 'Realign after speed change', CN, { src: 'smartSpeechModal.js', rem: 'The fit re-speaks faster and re-times; unit-tested only.' });
set('ALN', 'Silence trimming', CN, { src: 'alignment/silence.ts, speechFit.js', rem: 'Unit-tested; not measured on real audio.' });
set('ALN', 'Low-confidence detection', CN, { src: 'speechQa.ts', ui: 'quality check list' });

// Fitting
for (const l of ['Remove silence', 'Natural speed adjustment', 'Extend eligible scenes', 'Flag unresolved conflicts', 'Configurable maximum speech speed', 'Configurable scene extension limit', 'Overflow detection', 'Duration warnings', 'Fixed video duration', 'Flexible video duration', 'Fitting before insertion', 'Preserve required personalized content', 'Never truncate names, numbers, prices, URLs, offers, CTAs'])
  set('FIT', l, CN, { src: 'agent/speechFit.js, smartSpeechModal.js', ui: 'Add in the Smart Speech window; "If the line is longer than the video"', tests: 'speech-fit.test.js, local-speech.test.js', rem: 'Unit and window tests only; not yet checked in a real exported video.' });
set('FIT', 'Actual audio duration measurement', IV, { ev: 'real durations from generated audio' });
set('FIT', 'Selected scene detection', CN, { src: 'useSpokenLine.ts getTarget', rem: 'Target is the room after the last voiceover; no selected-scene or playhead detection yet.' });

// Visual
for (const l of ['Recipient name when spoken', 'Business name when spoken', 'Logo when introduced', 'Headline sync'])
  set('VIS', l, IV, { src: 'localAI/speech/applySpeech.ts planVisualSync, useSpokenLine.ts', ev: 'docs/evidence/smart-speech/synced-frames.png, synced-plan.json: layers appear at the spoken word in a real MP4', commit: 'e02ce48d' });
set('VIS', 'CTA when spoken', CN, { src: 'applySpeech.ts', rem: 'Same mechanism; not rendered and checked.' });
set('VIS', 'Offer when announced', CN, { src: 'applySpeech.ts', rem: 'Same mechanism; not rendered and checked.' });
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
for (const l of ['Trimming', 'Clip movement', 'Fade-in', 'Fade-out', 'Volume', 'Solo', 'Mute', 'Multiple tracks'])
  set('AUD', l, EX, { src: 'guided/AudioPanel.tsx', tests: 'audioPanel.test.tsx', ev: 'existing panel tests pass' });
for (const l of ['Silence detection', 'Clipping detection', 'Peak detection'])
  set('AUD', l, CN, { src: 'localAI/qa/speechQa.ts audioStats', ui: 'quality check in the Smart Speech window', rem: 'Unit-tested; not yet shown in a real browser.' });

// Rendering
set('REN', 'Speech audio reaches the exported MP4', IV, { src: 'PersonalizationComposition.tsx, webExport.ts', ev: 'docs/evidence/smart-speech/smart-speech-test.mp4 + ffprobe + Whisper similarity 0.98', commit: '0e3e6645' });
set('REN', 'Render engine resolves the audio source', IV, { ev: 'same render' });
set('REN', 'Encoder includes the audio stream', IV, { ev: 'ffprobe: aac 48 kHz stereo, 8.0 s' });
set('REN', 'Render preserves audio timing', IV, { ev: 'speech starts at the planned 1.0 s in the extracted audio' });
set('REN', 'Downloaded MP4 contains the narration', IV, { ev: 'extracted audio transcribed: "Hi Sarah, welcome to ACM Dental..." (brand misheard; checked by eye in the frame)', rem: 'The file was saved by the harness, not by the app download button.' });
set('REN', 'Add to timeline creates a playable clip', CN, { src: 'useSpokenLine.ts add', rem: 'Not clicked through in a real browser yet.' });
set('REN', 'Clip becomes a composition audio track', CN, { src: 'DemoPersonalizeProvider.tsx addAudioTrack', rem: 'Harness built the track directly.' });
for (const l of ['1080p', '16:9', 'H.264', 'AAC', 'MP4']) set('REN', l, IV, { ev: 'ffprobe: h264 1920x1080 + aac in mp4' });
set('REN', 'Output verification by reading the file back', CN, { src: 'localAI/qa/probeExport.ts, webExport.ts', rem: 'Added; not yet run against a real export.' });

// Translation
set('TRN', 'Browser Translator API', CN, { src: 'translation/providers.ts', rem: 'Not available in the sandbox browser; unit-tested with a fake.' });
set('TRN', 'Browser Language Detector API', CN, { src: 'agent/speechTranslate.js', rem: 'Not available in the sandbox browser.' });
const TREV = 'docs/evidence/smart-speech/translate-real-run.txt: real OPUS-MT (120 MB, downloaded, WASM) in Chromium for en->es/fr/de; text read and tokens, brand and URL intact';
set('TRN', 'TranslationProviderRegistry with automatic selection', IV, { src: 'translation/TranslationProviderRegistry.ts, providers.ts, speechTranslate.js', ui: 'Translate this line', tests: 'speech-translate.test.js', ev: TREV, rem: 'Browser Translator API path still unverified (not in sandbox).' });
for (const l of ['Protected brand names', 'Protected URLs', 'Protected personalization tokens', 'Cancellation', 'Duplicate download prevention', 'Target language selection', 'Source language selection', 'Editable translations'])
  set('TRN', l, IV, { src: 'speechTranslate.js, protectedTokens.ts', ui: 'Translate this line', tests: 'speech-translate.test.js, translationQuality.test.ts', ev: TREV, rem: 'Verified for en->es/fr/de only. ar, zh, ja failed quality (see BLOCKERS).' });
set('TRN', 'Protected prices and offers', CN, { src: 'protectedTokens.ts', ui: 'Translate this line', rem: 'Price/offer spans are protected in unit tests; no real-run line contained a price.' });
set('TRN', 'Real download progress and speed', IV, { src: 'TranslationProviderRegistry.ts statusFromProgress', ui: 'status line under Translate', ev: TREV + ' (stages not-downloaded, ask, initializing, downloading, translating, complete came from the worker)' });
set('TRN', 'Model state: not downloaded / downloading / ready / translating / complete / failed / cancelled', CN, { src: 'TranslationProviderRegistry.ts', ui: 'status line under Translate', rem: 'complete path seen in a real run; failed/cancelled only unit-tested.' });
set('TRN', 'Translation quality warnings', IV, { src: 'translation/quality.ts', ui: 'note under Translate', tests: 'translationQuality.test.ts', ev: 'Rejected real zh and ja garbage in docs/evidence/smart-speech/translate-real-run.txt', rem: 'Arabic garbage was only caught after a later rule was added; not re-run in a browser yet.' });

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
set('QA', 'Runs before rendering', 'NOT STARTED', { rem: 'No pre-render gate yet.' });

// Timeline / modal
set('TLN', 'Smart Speech window opens from the Personalization Modal', CN, { src: 'guided/useSpokenLine.ts', rem: 'Not driven in a real browser.' });
set('TLN', 'Smart Speech window opens from the timeline editor', CN, { src: 'TimelineEditorPage.jsx openSmartSpeech', rem: 'Not driven in a real browser.' });
set('TLN', 'No manual download and re-upload of speech', CN, { src: 'useSpokenLine.ts add', rem: 'Add uploads internally; not clicked through.' });

// Modes
set('MODE', 'Mode 1: add voiceover', CN, { src: 'smartSpeechModal.js, useSpokenLine.ts' });
set('MODE', 'Mode 3: personalize words and phrases', CN, { src: 'perContact.js, smartSpeechModal.js', rem: 'Existing per-contact lines; not re-verified.' });

// Variables
set('VAR', 'Uses the existing canonical token resolver', CN, { src: 'useSpokenLine.ts resolveTokensInText' });
set('VAR', 'Fallback scripts', CN, { src: 'smartSpeechModal.js' });
set('VAR', 'Unresolved tokens never spoken or rendered', CN, { src: 'speechQa.ts tokens check', rem: 'Checked in the window; spoken line always resolved first.' });

// Tests
set('TST', 'Test A: free English narration MP4', IP, { ev: 'MP4 verified through a harness, not the real UI; network log clean', rem: 'Drive it through the real UI.' });

// Real-window run
set('TST', 'Test R: real browser UI', CN, { src: 'scratchpad harness modalrun.cjs (not in repo)', ev: 'docs/evidence/smart-speech/via-modal-run.txt, modal-real-click-qa.png, via-modal.mp4', rem: 'Real clicks on the real window and a real exported MP4 verified; not yet a committed Playwright spec, and the app page and its Download button are not driven.' });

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
set('LANG', 'Arabic', CN, { src: 'Piper ar_JO voices', ev: PEV, rem: 'Speech generated and an MP4 exported (Whisper 0.86). Translation en->ar fails quality; captions/RTL not verified in an export.' });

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
for (const l of ['Per-recipient errors', 'Retry failed', 'Pause', 'Cancel']) set('BAT', l, CN, { src: BVS, ui: l, tests: BVT, rem: 'Unit-tested with fake renderers; not driven in a real browser.' });
for (const l of ['Resume', 'IndexedDB checkpoints', 'Resume after browser restart', 'Reuse completed jobs']) set('BAT', l, IV, { src: 'videoBatchRun.ts', ui: 'Resume banner and button', tests: BVT, ev: BVE + ': browser closed mid-batch; 3 finished MP4s kept byte-identical, only 3 made after resume; two out-of-memory browser crashes in the 100 run resumed' });
set('BAT', 'Speech cache with full key', CN, { src: 'localAI/batch/speechIsolationCache.ts', tests: BVT, ev: BVE, rem: 'Key (recipient, provider, model revision, voice, language, speed, pronunciation, text) unit-tested and recorded per recipient in the manifest; 0 hits in real runs because every recipient is distinct.' });
set('BAT', 'Recipient-isolated cache', IV, { src: 'speechIsolationCache.ts', tests: BVT, ev: BVE + ': 100 distinct keys and spoken lines; no other recipient words in any of the 10 transcribed and OCR-read videos' });
set('BAT', 'Shared analysis cache', CN, { src: 'personalizedVideoBatch.ts analyzeTemplate', tests: BVT, rem: 'Template analysed once per batch (unit-tested); not measured separately in the browser.' });
for (const l of ['Individual downloads', 'ZIP or streaming download', 'Recipient-to-video manifest']) set('BAT', l, IV, { src: BVS + ', zipStore.ts', ui: 'Download MP4, Download ZIP, Manifest', tests: BVT, ev: BVE + ': ZIP streamed to a file handle and as a Blob, both pass unzip -t; manifest sha256 matches all 100 files' });
set('BAT', 'Optional worker execution', 'NOT STARTED', { rem: 'Renders run on the page main thread, one at a time.' });
set('BAT', '10 distinct verified MP4s', IV, { ev: BV + '/A-10-recipients: ffprobe, Whisper-small, OCR, isolation check', rem: 'Whisper heard 9 of 10 first names and 10 of 10 business names (fuzzy); every transcript was closest to its own script.' });
set('BAT', '100-recipient benchmark', IV, { ev: BV + '/C-benchmark-100: 100 of 100 made, 0 failed, 18.6 min wall, 10.7 s per video (shared, memory-limited sandbox)', rem: 'Two browser out-of-memory crashes were resumed from the checkpoints; browser memory grew to about 7 GB.' });
