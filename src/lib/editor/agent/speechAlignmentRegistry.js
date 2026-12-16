/**
 * The alignment providers behind Smart Speech timing, in one registry. Each one says what it can really give; the registry never offers a
 * capability a provider lacks and never labels a guess as measured.
 *
 *   native       the voice model reports its own times (HeadTTS: words, phonemes, visemes)        kind 'native'
 *   sensevoice   Sherpa-ONNX SenseVoice recognises the audio (zh, yue, en, ja, ko)                 kind 'transcribed'
 *   whisper      Whisper base recognises the audio (99 languages, about 80 MB, asked first)        kind 'transcribed'
 *   forced       a CTC letter model (wav2vec2, onnxruntime-web) aligns the KNOWN script to the audio  kind 'forced'
 *                (en, es today; 91 / 339 MB, asked first; gives a confidence per word)
 *   estimated    spreads the script over the speech by word length                                  kind 'estimated' (never verified)
 *
 * WhisperX, Stable-TS and Montreal Forced Aligner are NOT here: they are Python-only (PyTorch / Kaldi) and cannot run in a browser. They
 * are recorded as worker-only in SMART_SPEECH_API_INTEGRATION_MATRIX.md and are not deployed, so nothing here pretends to use them.
 * The selection is advice: the caller still has to run the provider, and a recogniser that cannot match the script falls back to estimated.
 */
import { nativeTimingFor } from './speechNativeTiming.js';
import { sherpaModel } from './sherpaModels.js';
import { ctcLanguages } from './ctcAlignCore.js';

const SHERPA_WORD_TIME_LANGUAGES = sherpaModel('sensevoice').languages;

export const TIMING_MODEL_MB = 80;
export const TIMING_MODEL_LABEL = 'Whisper base';
const base = (l) => String(l || 'en').toLowerCase().split(/[-_]/)[0];

/** Static description of every provider. `precision` lists what its output really contains. */
export const ALIGNMENT_PROVIDERS = [
  { id: 'native', label: 'The voice\'s own timing (HeadTTS)', kind: 'native', precision: ['word', 'phoneme', 'viseme'], languages: ['en'], sizeMB: 0, verified: true, why: 'Times come from the model that spoke the line.' },
  { id: 'sensevoice', label: 'SenseVoice recogniser (Sherpa-ONNX)', kind: 'transcribed', precision: ['word'], languages: SHERPA_WORD_TIME_LANGUAGES, sizeMB: null, verified: true, why: 'Times come from recognising the audio.' },
  { id: 'whisper', label: `${TIMING_MODEL_LABEL} recogniser`, kind: 'transcribed', precision: ['word'], languages: '*', sizeMB: TIMING_MODEL_MB, verified: true, why: 'Times come from recognising the audio.' },
  { id: 'forced', label: 'Forced alignment to the script (wav2vec2 CTC)', kind: 'forced', precision: ['word'], languages: ctcLanguages(), sizeMB: null, verified: true, why: 'The known script is fitted to the audio letter by letter; each word gets a confidence.' },
  { id: 'estimated', label: 'Estimated from the script', kind: 'estimated', precision: ['word'], languages: '*', sizeMB: 0, verified: false, why: 'Spread over the speech by word length. Not measured.' },
];

/**
 * @param {{ url?: string, language?: string, needs?: { phonemes?: boolean, visemes?: boolean, measured?: boolean }, ready?: { sensevoice?: boolean, whisper?: boolean, forced?: boolean }, nativeFor?: (url: string) => unknown }} i
 *   `ready` says which recognisers are already on this device. `needs.measured` refuses an estimate.
 * @returns {{ pick: object|null, candidates: object[], rejected: Array<{ id: string, reason: string }> }}
 */
export function selectAlignment({ url, language = 'en', needs = {}, ready = {}, nativeFor = nativeTimingFor } = {}) {
  const lang = base(language);
  const candidates = []; const rejected = [];
  for (const p of ALIGNMENT_PROVIDERS) {
    const langs = p.languages === '*' ? null : p.languages;
    if (langs && !langs.includes(lang)) { rejected.push({ id: p.id, reason: `${p.label} does not cover ${lang}.` }); continue; }
    if (needs.phonemes && !p.precision.includes('phoneme')) { rejected.push({ id: p.id, reason: `${p.label} gives no phoneme times.` }); continue; }
    if (needs.visemes && !p.precision.includes('viseme')) { rejected.push({ id: p.id, reason: `${p.label} gives no viseme times.` }); continue; }
    if (needs.measured && p.kind === 'estimated') { rejected.push({ id: p.id, reason: 'Measured timing was asked for; an estimate is not measured.' }); continue; }
    if (p.id === 'native' && !(url && nativeFor(url))) { rejected.push({ id: p.id, reason: 'This audio did not come from a voice that times itself.' }); continue; }
    const onDevice = p.id === 'sensevoice' ? !!ready.sensevoice : p.id === 'whisper' ? !!ready.whisper : p.id === 'forced' ? !!ready.forced : true;
    candidates.push({ ...p, onDevice, needsDownload: !onDevice });
  }
  // best first: native, then forced alignment already on the device (the script is known, so it is the most precise), then a recogniser
  // already on the device, then a recogniser that needs a download, then forced alignment that needs one, then an estimate
  const rank = (c) => (c.kind === 'native' ? 0 : c.kind === 'forced' && c.onDevice ? 1 : c.kind === 'transcribed' && c.onDevice ? 2 : c.kind === 'transcribed' ? 3 : c.kind === 'forced' ? 4 : 5);
  // when neither recogniser is on the device yet, Whisper (the app's standard timing model) is offered first, except for the languages SenseVoice is built for
  const cjk = ['zh', 'yue', 'ja', 'ko'].includes(lang);
  const tie = (c) => (c.id === 'sensevoice' ? (cjk ? 0 : 1) : c.id === 'whisper' ? (cjk ? 1 : 0) : 0);
  candidates.sort((a, b) => rank(a) - rank(b) || tie(a) - tie(b));
  return { pick: candidates[0] ?? null, candidates, rejected };
}

/** A line for the window: where the times of this clip came from and whether they are measured. */
export function describeAlignment(timing) {
  if (!timing) return 'Not timed.';
  const p = ALIGNMENT_PROVIDERS.find((x) => x.kind === timing.source || x.id === timing.source);
  const label = p?.label ?? timing.source;
  const hand = timing.edited ? ` ${timing.edited} word${timing.edited > 1 ? 's' : ''} adjusted by hand.` : '';
  return timing.verified ? `Measured (${timing.source}): ${label}.${hand}` : `Estimated: ${label}. Use "Verify timing" to measure it.${hand}`;
}
