/**
 * Voices of the free local speech engine (Kokoro, Apache-2.0), same ids as CineGen's Local Audio panel.
 * Labels use the "Name — description" form Smart Speech's voice card splits on.
 * Plain data on purpose: Smart Speech imports this without loading any model code.
 */
import { KOKORO_JAZH_VOICES } from './kokoroJaZhVoices.js';

export const LOCAL_VOICES = [
  ['af_heart', 'Heart — US female'],
  ['af_alloy', 'Alloy — US female'],
  ['af_aoede', 'Aoede — US female'],
  ['af_bella', 'Bella — US female'],
  ['af_jessica', 'Jessica — US female'],
  ['af_kore', 'Kore — US female'],
  ['af_nicole', 'Nicole — US female'],
  ['af_nova', 'Nova — US female'],
  ['af_river', 'River — US female'],
  ['af_sarah', 'Sarah — US female'],
  ['af_sky', 'Sky — US female'],
  ['am_adam', 'Adam — US male'],
  ['am_echo', 'Echo — US male'],
  ['am_eric', 'Eric — US male'],
  ['am_fenrir', 'Fenrir — US male'],
  ['am_liam', 'Liam — US male'],
  ['am_michael', 'Michael — US male'],
  ['am_onyx', 'Onyx — US male'],
  ['am_puck', 'Puck — US male'],
  ['am_santa', 'Santa — US male'],
  ['bf_alice', 'Alice — UK female'],
  ['bf_emma', 'Emma — UK female'],
  ['bf_isabella', 'Isabella — UK female'],
  ['bf_lily', 'Lily — UK female'],
  ['bm_daniel', 'Daniel — UK male'],
  ['bm_fable', 'Fable — UK male'],
  ['bm_george', 'George — UK male'],
  ['bm_lewis', 'Lewis — UK male'],
  // Non-English Kokoro voices (same model, same voice files). Spoken through the lazy eSpeak NG phonemiser (kokoroPhonemizer.js);
  ['ef_dora', 'Dora — Spanish female'],
  ['em_alex', 'Alex — Spanish male'],
  ['em_santa', 'Santa — Spanish male'],
  ['ff_siwis', 'Siwis — French female'],
  ['hf_alpha', 'Alpha — Hindi female'],
  ['hf_beta', 'Beta — Hindi female'],
  ['hm_omega', 'Omega — Hindi male'],
  ['hm_psi', 'Psi — Hindi male'],
  ['if_sara', 'Sara — Italian female'],
  ['im_nicola', 'Nicola — Italian male'],
  ['pf_dora', 'Dora — Brazilian Portuguese female'],
  ['pm_alex', 'Alex — Brazilian Portuguese male'],
  ['pm_santa', 'Santa — Brazilian Portuguese male'],
  // Japanese and Mandarin: same Kokoro model; spoken through the JavaScript text front ends in kokoroJaZh.js (asks before its dictionary download)
  ...KOKORO_JAZH_VOICES,
];

/** Kokoro voice-id first letter -> app language code. a/b are the English voices; the rest need the eSpeak NG phonemiser. */
export const KOKORO_PREFIX_LANG = { a: 'en', b: 'en', e: 'es', f: 'fr', h: 'hi', i: 'it', p: 'pt', j: 'ja', z: 'zh' };
export const kokoroLanguageOf = (id) => KOKORO_PREFIX_LANG[String(id || '')[0]] || 'en';
/** [code, name] languages the Local (Kokoro) provider offers: English plus the ones with a working non-English voice. Japanese and Mandarin are added by speechRegistry from kokoroJaZhVoices.js (KOKORO_JAZH_LANGUAGES). */
export const LOCAL_LANGUAGES = [['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['hi', 'Hindi'], ['it', 'Italian'], ['pt', 'Portuguese']];
/** eSpeak NG voice per language (misaki's EspeakG2P uses these languages for Kokoro; this WebAssembly build names French 'fr', not 'fr-fr'). Languages missing here cannot be spoken. */
export const KOKORO_ESPEAK_VOICE = { es: 'es', fr: 'fr', hi: 'hi', it: 'it', pt: 'pt-br' };
/** One-time download of the eSpeak NG phonemiser data (GPL-3.0, 24,014,553 bytes), asked before it starts. Needed by every non-English Kokoro voice. */
export const PHONEMIZER_MB = 24;

/** Approximate one-time download shown before any model file is fetched (kokoro-82m-q8, models-audio.ts). */
export const LOCAL_MODEL_MB = 93;

/**
 * Multilingual free voices: Supertonic 3 (31 languages, 10 preset voices), run in the browser with onnxruntime-web.
 * Model licence is BigScience OpenRAIL-M (use restrictions apply; read before shipping). Revision and file sizes are pinned in
 * ml/supertonic.worker.js. Plain data on purpose, like LOCAL_VOICES.
 */
export const MULTI_VOICES = [
  ['F1', 'Voice F1 — female'], ['F2', 'Voice F2 — female'], ['F3', 'Voice F3 — female'], ['F4', 'Voice F4 — female'], ['F5', 'Voice F5 — female'],
  ['M1', 'Voice M1 — male'], ['M2', 'Voice M2 — male'], ['M3', 'Voice M3 — male'], ['M4', 'Voice M4 — male'], ['M5', 'Voice M5 — male'],
];

/** [code, name, rtl]. Only languages the model card lists; each one is checked by generating audio and transcribing it (see docs/SMART_SPEECH_LANGUAGES.md). */
export const MULTI_LANGUAGES = [
  ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'], ['nl', 'Dutch'],
  ['sv', 'Swedish'], ['da', 'Danish'], ['fi', 'Finnish'], ['pl', 'Polish'], ['uk', 'Ukrainian'], ['ru', 'Russian'], ['ro', 'Romanian'],
  ['hu', 'Hungarian'], ['bg', 'Bulgarian'], ['cs', 'Czech'], ['sk', 'Slovak'], ['hr', 'Croatian'], ['sl', 'Slovenian'], ['et', 'Estonian'],
  ['lv', 'Latvian'], ['lt', 'Lithuanian'], ['el', 'Greek'], ['ja', 'Japanese'], ['ko', 'Korean'], ['hi', 'Hindi'], ['id', 'Indonesian'],
  ['vi', 'Vietnamese'], ['ar', 'Arabic', true], ['tr', 'Turkish'],
];

/** One-time download for the multilingual model: four ONNX files, 398 MB measured at the pinned revision. */
export const MULTI_MODEL_MB = 398;

/** HeadTTS: the American-English Kokoro voices (its phonemiser is American English; the British voices are left out on purpose). */
export const HEAD_VOICES = LOCAL_VOICES.filter(([id]) => id.startsWith('af_') || id.startsWith('am_'));
/** One-time download for the timed voice: the 8-bit model, 92 MB at the pinned revision. */
export const HEAD_MODEL_MB = 92;
