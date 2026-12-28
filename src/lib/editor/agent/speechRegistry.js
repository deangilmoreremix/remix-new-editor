/**
 * Speech registry: the ONE list of speech engines the Smart Speech window, the batch panel and the exporter use. Languages, voices (per
 * provider and language), model size and download state, what the browser can run (WebGPU / WASM), automatic engine choice and the
 * fallback policy all come from here. smartSpeech.js builds PROVIDER_SETTINGS from it, audioGen.js dispatches generation through it,
 * and smartSpeechModal.js draws the provider buttons, language list, voice library and "Run on" choice from it.
 *
 * Plain data and small functions: no model code is loaded until a voice is generated (loaders are dynamic imports).
 *
 * FALLBACK POLICY (FALLBACK_POLICY below, enforced by checkChoice / resolveExecution / dispatchSpeech):
 *   - a voice that does not exist for the selected provider and language is an ERROR, never swapped for another voice;
 *   - a language the provider does not offer is an ERROR, never swapped for English;
 *   - an execution mode (WebGPU / WASM) the browser cannot run is an ERROR, never swapped for the other one;
 *   - a free in-browser or worker voice that fails is an ERROR; it never becomes a paid call;
 *   - automatic selection (selectProvider) only ever chooses free in-browser engines, and tells the person what it chose and why.
 */
import { VOICES, OPENAI_VOICES, TTS_PROVIDERS } from './cloudVoices.js';
import { LOCAL_VOICES, LOCAL_LANGUAGES, kokoroLanguageOf, PHONEMIZER_MB, MULTI_VOICES, MULTI_LANGUAGES, HEAD_VOICES, LOCAL_MODEL_MB, MULTI_MODEL_MB, HEAD_MODEL_MB } from './localVoices.js';
import { PIPER_VOICES, PIPER_LANGUAGES, PIPER_VOICE_ROWS, piperLanguageOf, piperVoiceMB } from './piperVoices.js';
import { CHATTERBOX_LANGUAGES, CHATTERBOX_VOICES, CHATTERBOX_EXTRAS, QWEN3_LANGUAGES, QWEN3_VOICES } from './workerVoices.js';
import { workerEngineReady } from './workerSpeech.js';
import { PHONEMIZER_FLAG } from './kokoroPhonemizer.js';
import { KOKORO_JAZH_LANGUAGES, JAZH_DOWNLOAD, JAZH_FLAG, kokoroJaZhLang } from './kokoroJaZhVoices.js';
import { VOICE_STATUS } from './speechVoiceStatus.js';
import { SHERPA_VOICES, SHERPA_LANGUAGES, SHERPA_DEFAULT_VOICE, SHERPA_MODEL_MB, SHERPA_VOICE_ROWS, sherpaLanguageOf, sherpaVoiceMB, sherpaDownloaded } from './sherpaTtsVoices.js';

export const FALLBACK_POLICY = Object.freeze({
  voice: 'never replaced: an unavailable voice is an error the person fixes',
  language: 'never replaced: a language the engine does not offer is an error',
  executionMode: 'never replaced: WebGPU or WASM that this browser cannot run is an error',
  paid: 'never used by fallback: a free engine that fails reports the failure, it does not call a paid one',
  automatic: 'only free in-browser engines are chosen automatically, and the choice is shown with its reason',
});

export const LIMIT = 150;
export const PERSONAL_LIMIT = 70;

/** One definition per engine. `settings` is what the window's controls read (PROVIDER_SETTINGS); the rest is registry knowledge. */
const DEFS = {
  minimax: {
    label: 'MiniMax', title: TTS_PROVIDERS[0][1], kind: 'cloud', paid: true, keyName: 'MuAPI', envs: ['cloud'], modelMB: 0, dictionary: false, nativeLanguages: ['en'],
    capabilities: { wordTimestamps: 'aligned', phonemeTimestamps: false, visemes: false, speed: true, pitch: true, instructions: false, pronunciation: false },
    settings: { voices: VOICES, defaultVoice: 'Wise_Woman', speed: [0.5, 2], pitch: true, instructions: false },
  },
  openai: {
    label: 'OpenAI', title: TTS_PROVIDERS[1][1], kind: 'cloud', paid: true, keyName: 'OpenAI', envs: ['cloud'], modelMB: 0, dictionary: false, nativeLanguages: ['en'],
    capabilities: { wordTimestamps: 'aligned', phonemeTimestamps: false, visemes: false, speed: true, pitch: false, instructions: true, pronunciation: false },
    settings: { voices: OPENAI_VOICES, defaultVoice: 'marin', speed: [0.25, 4], pitch: false, instructions: true },
  },
  local: {
    label: 'Local', title: 'Local voice (free, in your browser)', kind: 'free', paid: false, envs: ['webgpu', 'wasm'], modelMB: LOCAL_MODEL_MB, modelName: 'Kokoro 82M (Apache-2.0)', dictionary: true, nativeLanguages: ['en'], phonemizerMB: PHONEMIZER_MB,
    load: () => import('./localSpeech.js').then((m) => m.generateLocalSpeech),
    capabilities: { wordTimestamps: 'aligned', phonemeTimestamps: false, visemes: false, speed: true, pitch: false, instructions: false, pronunciation: true },
    settings: { voices: LOCAL_VOICES, defaultVoice: 'af_heart', languages: [...LOCAL_LANGUAGES, ...KOKORO_JAZH_LANGUAGES], defaultLanguage: 'en', voiceLanguage: kokoroLanguageOf, speed: [0.6, 1.5], pitch: false, instructions: false, pronunciation: true },
  },
  head: {
    label: 'Timed', title: 'Timed voice (free, in your browser)', kind: 'free', paid: false, envs: ['wasm'], modelMB: HEAD_MODEL_MB, modelName: 'HeadTTS (Kokoro with timing)', dictionary: true, nativeLanguages: ['en'],
    load: () => import('./headSpeech.js').then((m) => m.generateHeadSpeech),
    capabilities: { wordTimestamps: 'native', phonemeTimestamps: 'native', visemes: 'native', speed: true, pitch: false, instructions: false, pronunciation: true },
    settings: { voices: HEAD_VOICES, defaultVoice: 'af_heart', speed: [0.6, 1.5], pitch: false, instructions: false, pronunciation: true, limit: 500, personalLimit: 300 },
  },
  piper: {
    label: 'Piper', title: 'Piper voices (free, in your browser)', kind: 'free', paid: false, envs: ['wasm'], modelMB: 63, modelName: 'Piper voice (one download per voice)', perVoiceModel: true, dictionary: true,
    load: () => import('./piperSpeech.js').then((m) => m.generatePiperSpeech),
    capabilities: { wordTimestamps: 'aligned', phonemeTimestamps: false, visemes: false, speed: true, pitch: false, instructions: false, pronunciation: true },
    settings: { voices: PIPER_VOICES, defaultVoice: 'en_US-lessac-medium', languages: PIPER_LANGUAGES, defaultLanguage: 'en', voiceLanguage: piperLanguageOf, speed: [0.6, 1.6], pitch: false, instructions: false, pronunciation: true, limit: 500, personalLimit: 300 },
  },
  multi: {
    label: 'Multilingual', title: 'Multilingual voice (free, in your browser)', kind: 'free', paid: false, envs: ['wasm'], modelMB: MULTI_MODEL_MB, modelName: 'Supertonic 3 (OpenRAIL-M)', dictionary: true,
    load: () => import('./multilingualSpeech.js').then((m) => m.generateMultilingualSpeech),
    capabilities: { wordTimestamps: 'aligned', phonemeTimestamps: false, visemes: false, speed: true, pitch: false, instructions: false, pronunciation: true },
    settings: { voices: MULTI_VOICES, defaultVoice: 'F1', languages: MULTI_LANGUAGES, defaultLanguage: 'en', speed: [0.5, 2], pitch: false, instructions: false, pronunciation: true, limit: 500, personalLimit: 300 },
  },
  sherpa: {
    label: 'Sherpa-ONNX', title: 'Sherpa-ONNX voices (free, in your browser)', kind: 'free', paid: false, envs: ['wasm'], modelMB: SHERPA_MODEL_MB, modelName: 'Kokoro multi-language through Sherpa-ONNX (Apache-2.0)', perVoiceModel: true, dictionary: true, autoPenalty: 10, // chosen by hand; automatic selection prefers an engine that already covers the language
    load: () => import('./sherpaTtsSpeech.js').then((m) => m.generateSherpaSpeech),
    capabilities: { wordTimestamps: 'aligned', phonemeTimestamps: false, visemes: false, speed: true, pitch: false, instructions: false, pronunciation: true },
    settings: { voices: SHERPA_VOICES, defaultVoice: SHERPA_DEFAULT_VOICE, languages: SHERPA_LANGUAGES, defaultLanguage: 'en', voiceLanguage: sherpaLanguageOf, speed: [0.6, 1.5], pitch: false, instructions: false, pronunciation: true, limit: 400, personalLimit: 250 },
  },
  chatterbox: {
    label: 'Chatterbox', title: 'Chatterbox (your GPU worker, paid)', kind: 'worker', paid: true, envs: ['worker'], modelMB: 0, dictionary: false,
    load: () => import('./workerSpeech.js').then((m) => m.generateWorkerSpeech),
    capabilities: { wordTimestamps: 'aligned', phonemeTimestamps: false, visemes: false, speed: false, pitch: false, instructions: false, pronunciation: false },
    settings: { worker: true, voices: CHATTERBOX_VOICES, defaultVoice: 'default', languages: CHATTERBOX_LANGUAGES, defaultLanguage: 'en', extras: CHATTERBOX_EXTRAS, speed: [1, 1], pitch: false, instructions: false, pronunciation: false, limit: 300, personalLimit: 200 },
  },
  qwen3: {
    label: 'Qwen3-TTS', title: 'Qwen3-TTS (your GPU worker, paid)', kind: 'worker', paid: true, envs: ['worker'], modelMB: 0, dictionary: false,
    load: () => import('./workerSpeech.js').then((m) => m.generateWorkerSpeech),
    capabilities: { wordTimestamps: 'aligned', phonemeTimestamps: false, visemes: false, speed: false, pitch: false, instructions: true, pronunciation: false },
    settings: { worker: true, voices: QWEN3_VOICES, defaultVoice: 'Ryan', languages: QWEN3_LANGUAGES, defaultLanguage: 'en', speed: [1, 1], pitch: false, instructions: true, pronunciation: false, limit: 300, personalLimit: 200 },
  },
};

export const PROVIDER_IDS = Object.keys(DEFS);
export const FREE_PROVIDER_IDS = PROVIDER_IDS.filter((id) => DEFS[id].kind === 'free');
export const providerDef = (id) => DEFS[id] || null;
export const providerLabel = (id) => DEFS[id]?.label || String(id);
export const isFreeProvider = (id) => DEFS[id]?.kind === 'free';
export const isWorkerProvider = (id) => DEFS[id]?.kind === 'worker';
export const isPaidProvider = (id) => !!DEFS[id]?.paid;
export const usesDictionary = (id) => !!DEFS[id]?.dictionary;

/** The settings object the window's controls read, built from the definitions (smartSpeech.js re-exports it as PROVIDER_SETTINGS). */
export const settingsFromRegistry = () => Object.fromEntries(PROVIDER_IDS.map((id) => [id, DEFS[id].settings]));

/** [id, title] pairs: cloud first, then the free in-browser engines. Worker engines are offered by speechProviderList only once turned on. */
export const FREE_AND_CLOUD = PROVIDER_IDS.filter((id) => DEFS[id].kind !== 'worker').map((id) => [id, DEFS[id].title]);
export const WORKER_LIST = PROVIDER_IDS.filter((id) => DEFS[id].kind === 'worker').map((id) => [id, DEFS[id].title]);
export const speechProviderList = (storage) => [...FREE_AND_CLOUD, ...WORKER_LIST.filter(([id]) => workerEngineReady(id, storage))];

// ---- languages -------------------------------------------------------------------------------------------------------------------------

const NAMES = new Map();
for (const list of [LOCAL_LANGUAGES, KOKORO_JAZH_LANGUAGES, PIPER_LANGUAGES, MULTI_LANGUAGES, CHATTERBOX_LANGUAGES, QWEN3_LANGUAGES]) for (const [c, n] of list) NAMES.set(c, n);
NAMES.set('en', 'English');
export const languageName = (code) => NAMES.get(code) || String(code).toUpperCase();
export const isRtl = (code) => ['ar', 'he', 'fa', 'ur'].includes(code);

/** Language codes a provider offers (its own list; an engine with no list speaks its nativeLanguages only). */
export function providerLanguages(id) {
  const def = DEFS[id];
  if (!def) return [];
  return def.settings.languages ? def.settings.languages.map(([c]) => c) : (def.nativeLanguages || ['en']);
}

/** Every language any provider offers, with the providers that offer it. Built from the providers' own lists, never typed in twice. */
export function languageList({ kinds = ['free', 'cloud', 'worker'] } = {}) {
  const map = new Map();
  for (const id of PROVIDER_IDS) {
    if (!kinds.includes(DEFS[id].kind)) continue;
    for (const c of providerLanguages(id)) { if (!map.has(c)) map.set(c, []); map.get(c).push(id); }
  }
  return [...map.entries()].map(([code, providers]) => ({ code, name: languageName(code), rtl: isRtl(code), providers })).sort((a, b) => a.name.localeCompare(b.name));
}

// ---- voice catalogue -------------------------------------------------------------------------------------------------------------------

export const voiceKey = (provider, id) => `${provider}:${id}`;
export function parseVoiceKey(key) {
  const i = String(key || '').indexOf(':');
  return i > 0 ? { provider: key.slice(0, i), voice: key.slice(i + 1) } : null;
}

const STYLES = ['Professional', 'Friendly', 'Promotional', 'Conversational', 'Storytelling', 'Energetic', 'Calm', 'Corporate', 'Educational', 'Documentary', 'Customer service', 'Sales presentation', 'Video outreach', 'Podcast narration'];
export const VOICE_STYLES = STYLES;
/** Styles an engine can really produce. Engines without a delivery control produce none: they are not offered under any style. */
const STYLE_SUPPORT = {
  openai: { all: true, how: 'the Delivery instruction (OpenAI gpt-4o-mini-tts takes free-text style instructions)' },
  qwen3: { all: true, how: 'the Delivery instruction (Qwen3-TTS takes style instructions)' },
  chatterbox: { styles: ['Calm', 'Energetic'], how: 'the Expressiveness and Pace sliders' },
};
// MiniMax voices carry their character in their description; a style is offered only when the description says so.
const DESC_STYLES = [[/calm|patient/i, 'Calm'], [/upbeat|lively|energetic/i, 'Energetic'], [/polished|elegant/i, 'Corporate'], [/dramatic|imposing/i, 'Storytelling'], [/friendly/i, 'Friendly'], [/casual/i, 'Conversational'], [/confident|determined/i, 'Sales presentation'], [/warm|mature|wise/i, 'Documentary']];

const regionNames = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; } })();
const ACCENT_OVERRIDE = { 'en_US': 'American', 'en_GB': 'British', 'es_ES': 'European Spanish', 'es_MX': 'Mexican', 'pt_BR': 'Brazilian', 'pt_PT': 'European Portuguese', 'fr_FR': 'French (France)', 'nl_BE': 'Belgian (Flemish)', 'nl_NL': 'Dutch (Netherlands)', 'de_DE': 'German (Germany)' };
export const accentOfLocale = (locale) => ACCENT_OVERRIDE[locale] || (regionNames ? regionNames.of(String(locale).split('_')[1] || '') : null) || null;

const CHARS = ['warm', 'mature', 'calm', 'deep', 'dramatic', 'upbeat', 'young', 'lively', 'friendly', 'casual', 'polished', 'confident', 'patient', 'bright', 'soft', 'expressive', 'gentle', 'playful', 'mellow', 'natural', 'grounded', 'clear', 'dynamic', 'sunny', 'light', 'storyteller', 'neutral', 'strong rhythm'];
const charsOf = (text) => CHARS.filter((c) => new RegExp(`\\b${c}\\b`, 'i').test(text));
const genderOf = (text) => (/\b(female|woman|girl)\b/i.test(text) ? 'female' : /\b(male|man|guy|boy|knight)\b/i.test(text) ? 'male' : /\bneutral\b/i.test(text) ? 'neutral' : 'unknown');
const splitLabel = (id, label) => (String(label).includes(' — ') ? String(label).split(' — ') : [String(id).replace(/_/g, ' '), String(label)]);

function describe(provider, id, label) {
  const def = DEFS[provider];
  const [name, desc] = splitLabel(id, label);
  const base = { key: voiceKey(provider, id), provider, id, name, desc, execution: def.kind === 'free' ? 'local' : def.kind === 'worker' ? 'worker' : 'cloud', paid: def.paid, modelMB: def.modelMB, gender: 'unknown', accent: null, locale: null, languages: providerLanguages(provider), characteristics: [], styles: [], quality: null, speakers: 1 };
  if (provider === 'local' || provider === 'head') {
    const g = id[1] === 'f' ? 'female' : 'male';
    const locale = KOKORO_LOCALE[id[0]] || 'en_US';
    return { ...base, gender: g, accent: accentOfLocale(locale), locale, languages: [kokoroLanguageOf(id)], characteristics: [] };
  }
  if (provider === 'multi') return { ...base, gender: id[0] === 'F' ? 'female' : 'male' };
  if (provider === 'piper') {
    const row = PIPER_VOICE_ROWS.find((r) => r[0] === id);
    if (!row) return base;
    const [, lang, locale, vname, quality, mb, speakers] = row;
    const g = /female/.test(vname) ? 'female' : /male/.test(vname) ? 'male' : 'unknown';
    return { ...base, languages: [lang], locale, accent: accentOfLocale(locale), gender: g, quality, modelMB: mb, speakers, characteristics: [...(speakers > 1 ? [`${speakers} speakers`] : []), ...(/emotional/.test(vname) ? ['emotional'] : [])] };
  }
  if (provider === 'sherpa') {
    const row = SHERPA_VOICE_ROWS.find((r) => r[0] === id);
    if (!row) return base;
    const [, , lang, , profile, , gender, locale] = row;
    return { ...base, languages: [lang], locale, accent: profile === 'en-us' ? 'American' : profile === 'en-gb' ? 'British' : null, gender, modelMB: sherpaVoiceMB(id), characteristics: [] };
  }
  const text = `${name} ${desc}`;
  const sup = STYLE_SUPPORT[provider];
  const styles = sup?.all ? STYLES : sup?.styles || (provider === 'minimax' ? [...new Set(DESC_STYLES.filter(([re]) => re.test(text)).map(([, s]) => s))] : []);
  const accent = /american/i.test(text) ? 'American' : /beijing|chengdu/i.test(text) ? 'Regional Chinese' : null;
  return { ...base, gender: genderOf(text), accent, characteristics: charsOf(text), styles };
}

const KOKORO_LOCALE = { a: 'en_US', b: 'en_GB', e: 'es_ES', f: 'fr_FR', h: 'hi_IN', i: 'it_IT', p: 'pt_BR', j: 'ja_JP', z: 'zh_CN' };

const catalogCache = new Map();
/** Every voice of one provider as a record the library can search and filter. Cached; the data is static. */
export function providerVoices(provider) {
  if (!DEFS[provider]) return [];
  if (!catalogCache.has(provider)) catalogCache.set(provider, DEFS[provider].settings.voices.map(([id, label]) => describe(provider, id, label)));
  return catalogCache.get(provider);
}

/** Why a voice is off: what the voice matrix recorded,  */
export const voiceDisabledReason = (provider, id) => VOICE_STATUS.disabled[voiceKey(provider, id)] || null;
export const voiceVerified = (provider, id) => VOICE_STATUS.verified[voiceKey(provider, id)] || null;

/** All voices (or one provider's). Voices the verification run disabled are left out unless `includeDisabled`. */
export function listVoices({ provider, includeDisabled = false } = {}) {
  const ids = provider ? [provider] : PROVIDER_IDS;
  return ids.flatMap((p) => providerVoices(p)).filter((v) => includeDisabled || !voiceDisabledReason(v.provider, v.id)).map((v) => ({ ...v, disabledReason: voiceDisabledReason(v.provider, v.id), verified: voiceVerified(v.provider, v.id) }));
}

/** The voices of a provider that speak `language` (the window's Voice list). Disabled voices are not offered. */
export function voicesFor(provider, language) {
  const def = DEFS[provider];
  if (!def) return [];
  const sub = def.settings.voiceLanguage;
  return def.settings.voices.filter(([id]) => (!sub || sub(id) === language) && !voiceDisabledReason(provider, id));
}

// ---- hardware, models and downloads ---------------------------------------------------------------------------------------------------

let capsPromise = null;
let capsNow = null;
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

/** What this browser can run. Probes are safe anywhere (no globals assumed); the result is cached. */
export function detectCapabilities(g = globalThis, { fresh = false } = {}) {
  if (capsPromise && !fresh && g === globalThis) return capsPromise;
  const p = (async () => {
    const nav = g.navigator;
    let webgpu = false;
    try { webgpu = !!nav?.gpu && !!(await nav.gpu.requestAdapter()); } catch { webgpu = false; }
    const wasm = typeof g.WebAssembly === 'object';
    let wasmSimd = false;
    try { wasmSimd = wasm && g.WebAssembly.validate(SIMD_PROBE); } catch { wasmSimd = false; }
    let freeBytes = null;
    try { const e = await nav?.storage?.estimate?.(); if (e?.quota != null && e.usage != null) freeBytes = Math.max(0, e.quota - e.usage); } catch { freeBytes = null; }
    const caps = { webgpu, wasm, wasmSimd, worker: typeof g.Worker === 'function', storageFreeMB: freeBytes == null ? null : Math.floor(freeBytes / 1048576), deviceMemoryGB: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null };
    if (g === globalThis) capsNow = caps;
    return caps;
  })();
  if (g === globalThis) capsPromise = p;
  return p;
}
/** The last detected capabilities, or null before detection finishes (callers show "checking" then). */
export const knownCapabilities = () => capsNow;
export const LOW_MEMORY_GB = 4;
export const isLowMemory = (caps) => caps?.deviceMemoryGB != null && caps.deviceMemoryGB <= LOW_MEMORY_GB;

/** Execution modes the person can pick for a provider, each with whether this browser can run it. Engines with one mode have no choice. */
export function executionOptions(provider, caps) {
  const envs = (DEFS[provider]?.envs || []).filter((e) => e === 'webgpu' || e === 'wasm');
  if (envs.length < 2) return [];
  const can = (e) => !!caps && (e === 'webgpu' ? caps.webgpu : caps.wasm);
  return [{ mode: 'auto', label: 'Automatic', available: true }, ...envs.map((e) => ({ mode: e, label: e === 'webgpu' ? 'WebGPU (GPU)' : 'WASM (CPU)', available: can(e) }))];
}

/** The mode this provider will run in: automatic picks the first it can; an explicit mode it cannot run is an error, never swapped. */
export function resolveExecution(provider, requested, caps) {
  const def = DEFS[provider];
  if (!def) return { ok: false, reason: 'Unknown voice provider.' };
  if (def.kind === 'cloud') return { ok: true, mode: 'cloud' };
  if (def.kind === 'worker') return { ok: true, mode: 'worker' };
  const envs = def.envs;
  const can = (e) => !!caps && (e === 'webgpu' ? caps.webgpu : caps.wasm);
  if (!requested || requested === 'auto') {
    const mode = envs.find(can);
    return mode ? { ok: true, mode } : { ok: false, reason: `${def.label} cannot run in this browser (${caps ? 'no WebAssembly' : 'capabilities not known yet'}).` };
  }
  if (!envs.includes(requested)) return { ok: false, reason: `${def.label} runs on ${envs.map((e) => e.toUpperCase()).join(' or ')}, not ${requested.toUpperCase()}.` };
  if (!can(requested)) return { ok: false, reason: `${requested === 'webgpu' ? 'WebGPU' : 'WASM'} is not available in this browser, so ${def.label} was not run. Choose Automatic or another mode yourself; nothing was switched for you.` };
  return { ok: true, mode: requested };
}

const FLAGS = {
  head: () => 'remix.smartSpeech.headModelOk',
  multi: () => 'remix.smartSpeech.multiModelOk',
  piper: (voice) => `remix.smartSpeech.piperOk:${voice}`,
};
const read = (storage, key) => { try { return storage?.getItem(key); } catch { return null; } };

/** Model size, requirement and download state for a provider (and voice, for per-voice models). */
export function modelStatus(provider, voice, storage = globalThis.localStorage) {
  const def = DEFS[provider];
  if (!def) return { state: 'unknown', sizeMB: 0, requirement: '' };
  if (def.kind === 'cloud') return { state: 'not-needed', sizeMB: 0, requirement: `Cloud voice: needs your own ${def.keyName} key, billed to that account` };
  if (def.kind === 'worker') return { state: 'not-needed', sizeMB: 0, requirement: 'Runs on your own GPU worker (Beam): paid compute, asked every job' };
  // a non-English Kokoro voice also needs a text front end, each its own download asked before it starts: eSpeak NG (24 MB) for es/fr/hi/it/pt, a dictionary for ja/zh
  const klang = provider === 'local' ? kokoroLanguageOf(voice) : 'en';
  const jaZh = provider === 'local' ? kokoroJaZhLang(voice) : null;
  const needsPhonemizer = provider === 'local' && klang !== 'en' && !jaZh;
  const extraMB = jaZh ? JAZH_DOWNLOAD[jaZh].mb : needsPhonemizer ? PHONEMIZER_MB : 0;
  const sizeMB = provider === 'sherpa' ? (voice ? sherpaVoiceMB(voice) : def.modelMB) : (def.perVoiceModel ? piperVoiceMB(voice) : def.modelMB) + extraMB;
  let done = false;
  if (provider === 'sherpa') done = sherpaDownloaded(voice, storage);
  else if (provider === 'local') { const raw = read(storage, 'cinegen.localai.audio.consent.v1'); done = !!raw && /kokoro/i.test(raw) && (!needsPhonemizer || read(storage, PHONEMIZER_FLAG) === '1') && (!jaZh || read(storage, JAZH_FLAG(jaZh)) === '1'); } else done = read(storage, FLAGS[provider](voice)) === '1';
  const detail = jaZh ? ` (${def.modelMB} MB voice model + ${JAZH_DOWNLOAD[jaZh].mb} MB text front end: ${JAZH_DOWNLOAD[jaZh].what})` : needsPhonemizer ? ` (${def.modelMB} MB voice model + ${PHONEMIZER_MB} MB eSpeak NG phonemizer, GPL-3.0)` : '';
  return { state: done ? 'downloaded' : 'not-downloaded', sizeMB, requirement: `${def.modelName}: one-time ${sizeMB} MB download to this browser${detail}, then offline` };
}
export const DOWNLOAD_STATES = [['downloaded', 'Downloaded'], ['not-downloaded', 'Needs download'], ['not-needed', 'No download (cloud / worker)']];

// ---- checks (the fallback policy) ----------------------------------------------------------------------------------------------------

/** Is this provider + voice + language a real combination? Never answers "use another one"; says what is wrong. */
export function checkChoice({ provider, voice, language }) {
  const def = DEFS[provider];
  if (!def) return { ok: false, reason: 'Pick a voice provider.' };
  const s = def.settings;
  if (s.languages && language && !s.languages.some(([c]) => c === language)) return { ok: false, reason: `${def.label} does not offer ${languageName(language)}. Pick another language or engine.` };
  if (!s.voices.some(([id]) => id === voice)) return { ok: false, reason: `The voice "${voice}" is not one of ${def.label}'s voices. Pick a voice from the list.` };
  if (s.voiceLanguage && language && s.voiceLanguage(voice) !== language) return { ok: false, reason: `The voice "${voice}" does not speak ${languageName(language)}. Pick a ${languageName(language)} voice.` };
  const off = voiceDisabledReason(provider, voice);
  if (off) return { ok: false, reason: `The voice "${voice}" is turned off: ${off}` };
  return { ok: true };
}

/**
 * Automatic engine choice among FREE in-browser engines, from what the request needs and what this browser can run. Never picks a cloud or
 * worker engine (paid) and never changes anything on its own: the caller shows the result and the person applies it.
 *   needs: { nativeTimestamps, visemes, phonemes, speed, pronunciation }  (every engine gets word times afterwards by alignment; native is exact)
 */
export function selectProvider({ language = 'en', voice, needs = {}, provider, installedOnly = false, caps = capsNow, storage = globalThis.localStorage } = {}) {
  const skipped = [];
  const candidates = [];
  for (const id of FREE_PROVIDER_IDS) {
    const def = DEFS[id];
    if (provider && provider !== id) continue;
    const env = caps ? resolveExecution(id, 'auto', caps) : { ok: true, mode: def.envs[0] };
    if (!env.ok) { skipped.push(`${def.label}: cannot run in this browser`); continue; }
    if (!providerLanguages(id).includes(language)) { skipped.push(`${def.label}: no ${languageName(language)}`); continue; }
    const c = def.capabilities;
    const miss = (needs.nativeTimestamps && c.wordTimestamps !== 'native' && 'no native word timestamps') || (needs.visemes && !c.visemes && 'no visemes') || (needs.phonemes && !c.phonemeTimestamps && 'no phoneme timestamps') || (needs.speed && !c.speed && 'no speed control') || (needs.pronunciation && !c.pronunciation && 'no pronunciation control');
    if (miss) { skipped.push(`${def.label}: ${miss}`); continue; }
    const voices = voicesFor(id, language).filter(([v]) => !voice || v === voice);
    if (!voices.length) { skipped.push(`${def.label}: no ${languageName(language)} voice${voice ? ` "${voice}"` : ''}`); continue; }
    const ms = modelStatus(id, voices[0][0], storage);
    if (installedOnly && ms.state !== 'downloaded') { skipped.push(`${def.label}: not downloaded`); continue; }
    const wantsNative = !!(needs.nativeTimestamps || needs.visemes || needs.phonemes);
    const score = (def.autoPenalty || 0) + (wantsNative && c.wordTimestamps !== 'native' ? 20 : 0) + FREE_PROVIDER_IDS.indexOf(id) * 0.01 + (env.mode === 'webgpu' ? 0 : 5) + (ms.state === 'downloaded' ? 0 : 6) + Math.min(8, ms.sizeMB / 100) + (isLowMemory(caps) && ms.sizeMB > 200 ? 30 : 0);
    candidates.push({ provider: id, voice: voice || voices[0][0], mode: env.mode, score, sizeMB: ms.sizeMB, downloaded: ms.state === 'downloaded' });
  }
  if (!candidates.length) return { ok: false, reason: `No free in-browser voice can do this${skipped.length ? ` (${skipped.slice(0, 4).join('; ')})` : ''}. Nothing was changed, and no paid engine is tried for you.`, skipped };
  candidates.sort((a, b) => a.score - b.score);
  const best = candidates[0];
  const why = [`${DEFS[best.provider].label} speaks ${languageName(language)}`];
  if (needs.nativeTimestamps || needs.visemes || needs.phonemes) why.push('it measures word timing itself');
  why.push(best.downloaded ? 'already downloaded' : `needs a one-time ${best.sizeMB} MB download`, `runs on ${best.mode.toUpperCase()}`);
  if (caps?.deviceMemoryGB != null) why.push(isLowMemory(caps) ? `this device reports ${caps.deviceMemoryGB} GB of memory, so models over 200 MB are ranked last${best.sizeMB > 200 ? ' (still the only one that can do this)' : ''}` : `this device reports ${caps.deviceMemoryGB} GB of memory`);
  return { ok: true, ...best, reasons: why, alternatives: candidates.slice(1, 4).map((c) => c.provider), skipped };
}


// ---- provider card: the fields every engine reports, one place -------------------------------------------------------------------------

/** Version, run-time behaviour and where each engine's numbers come from. `progress`/`cancel` are true only where the engine call really reports/accepts them. */
const FACTS = {
  minimax: { version: 'service-managed (MuAPI MiniMax speech)', progress: true, cancel: true, hardware: 'No local hardware: runs on the provider\'s servers.' },
  openai: { version: 'service-managed (gpt-4o-mini-tts)', progress: true, cancel: true, hardware: 'No local hardware: runs on the provider\'s servers.' },
  local: { version: 'Kokoro-82M v1.0 (ONNX, onnx-community)', progress: false, cancel: true, hardware: 'WebAssembly required, WebGPU optional' },
  head: { version: 'Kokoro-82M v1.0 timestamped (8-bit ONNX, pinned revision)', progress: true, cancel: true, hardware: 'WebAssembly required (no WebGPU path)' },
  piper: { version: 'Piper voices (diffusionstudio/piper-voices), one model per voice', progress: true, cancel: true, hardware: 'WebAssembly required (no WebGPU path)' },
  multi: { version: 'Supertonic 3 (pinned revision, size and SHA-256 checked)', progress: true, cancel: true, hardware: 'WebAssembly required (no WebGPU path)' },
  sherpa: { version: 'Kokoro multi-language in Sherpa-ONNX (pinned files)', progress: true, cancel: true, hardware: 'WebAssembly required (no WebGPU path)' },
  chatterbox: { version: 'Chatterbox on your GPU worker', progress: true, cancel: true, hardware: 'Your GPU worker (Beam), not this browser.' },
  qwen3: { version: 'Qwen3-TTS on your GPU worker', progress: true, cancel: true, hardware: 'Your GPU worker (Beam), not this browser.' },
};
const uniq = (a) => [...new Set(a.filter(Boolean))];
const yesNo = (v, yes, no) => (v ? yes : no);

/**
 * What one engine is and can do, as rows for the window's "About this engine" panel. Every value is read from the definition, the voice
 * catalogue and the model state, never typed twice; a feature an engine does not have says so (nothing is claimed beyond `capabilities`).
 * `field` is the stable key the window prints as data-field and the checklist rows point at.
 */
export function providerCard(provider, { voice, language, storage = globalThis.localStorage } = {}) {
  const def = DEFS[provider];
  if (!def) return [];
  const f = FACTS[provider] || {};
  const c = def.capabilities;
  const all = providerVoices(provider).filter((v) => !voiceDisabledReason(provider, v.id));
  const langs = providerLanguages(provider);
  const forLang = language ? voicesFor(provider, language).length : all.length;
  const ms = modelStatus(provider, voice, storage);
  const sp = def.settings.speed;
  const native = (v) => v === 'native';
  const rows = [
    ['providerId', 'Provider ID', provider],
    ['modelId', 'Model', def.modelName || def.title],
    ['modelVersion', 'Model version', f.version || 'unknown'],
    ['languages', 'Languages', `${langs.length}: ${langs.slice(0, 8).map(languageName).join(', ')}${langs.length > 8 ? ', ...' : ''}`],
    ['locales', 'Locales', uniq(all.map((v) => v.locale)).join(', ') || 'not listed by this engine'],
    ['voices', 'Voices', `${all.length} in total${language ? `, ${forLang} for ${languageName(language)}` : ''}`],
    ['characteristics', 'Voice characteristics', `${uniq(all.map((v) => v.gender).filter((g) => g !== 'unknown')).join(', ') || 'gender not listed'}${uniq(all.flatMap((v) => v.characteristics)).length ? `; ${uniq(all.flatMap((v) => v.characteristics)).slice(0, 6).join(', ')}` : ''}`],
    ['accents', 'Accents', uniq(all.map((v) => v.accent)).join(', ') || 'none listed (the voices do not carry a regional accent label)'],
    ['environments', 'Runs on', def.envs.map((e) => ({ webgpu: 'WebGPU', wasm: 'WASM (CPU)', worker: 'GPU worker', cloud: 'cloud service' }[e] || e)).join(' or ')],
    ['hardware', 'Hardware needed', `${f.hardware || ''}${def.kind === 'free' ? `; browser storage for the ${ms.sizeMB} MB model; a device reporting ${LOW_MEMORY_GB} GB of memory or less is steered away from models over 200 MB` : ''}`],
    ['downloadSize', 'Download size', def.kind === 'free' ? `${ms.sizeMB} MB, one time` : 'none (cloud or worker)'],
    ['downloadState', 'Download state', ({ downloaded: 'Downloaded in this browser', 'not-downloaded': 'Not downloaded yet', 'not-needed': 'Nothing to download' })[ms.state] || ms.state],
    ['synthesis', 'Speech synthesis', 'Text to speech (no voice cloning)'],
    ['duration', 'Audio duration', 'Measured from the finished audio after each line (shown under "Last line")'],
    ['sampleRate', 'Sample rate', 'Read from the finished audio after each line (shown under "Last line")'],
    ['format', 'Audio format', 'Read from the finished audio after each line (shown under "Last line")'],
    ['wordTimestamps', 'Word timestamps', c.wordTimestamps ? (native(c.wordTimestamps) ? 'Yes, measured by the engine itself' : 'Yes, by aligning the words to the finished audio') : 'No'],
    ['phonemeTimestamps', 'Phoneme timestamps', yesNo(c.phonemeTimestamps, 'Yes, measured by the engine itself', 'No')],
    ['visemeTimestamps', 'Viseme timestamps', yesNo(c.visemes, 'Yes, measured by the engine itself', 'No')],
    ['timestampSource', 'Timestamp source', native(c.wordTimestamps) ? 'native (the engine reports them)' : c.wordTimestamps ? 'aligned after speech (forced alignment; never shown as native)' : 'none'],
    ['speed', 'Speed control', sp && sp[0] !== sp[1] ? `${sp[0]}x to ${sp[1]}x` : 'No'],
    ['pitch', 'Pitch control', yesNo(c.pitch, 'Yes', 'No: this engine has no pitch control')],
    ['expression', 'Expression control', yesNo(c.instructions, 'Yes: a Delivery instruction', 'No: this engine has no expression control')],
    ['pronunciation', 'Pronunciation control', yesNo(c.pronunciation, 'Yes: the pronunciation dictionary', 'No')],
    ['streaming', 'Streaming', 'No: a line is made whole, then played'],
    ['batch', 'Batch generation', 'Yes: one line per recipient (Batch panel and "Voice all")'],
    ['progress', 'Progress shown', yesNo(f.progress, 'Yes, while a line is made', 'Only "Generating voice..." with a timer')],
    ['cancel', 'Cancel', yesNo(f.cancel, 'Yes: the Cancel button stops the engine', 'No')],
    ['errors', 'If it fails', `${FALLBACK_POLICY.paid}; ${FALLBACK_POLICY.voice}`],
  ];
  return rows.map(([field, label, value]) => ({ field, label, value: String(value) }));
}

// ---- generation dispatch -----------------------------------------------------------------------------------------------------------------

/**
 * Generates speech for a free or worker provider through its own engine. Returns undefined for cloud providers (audioGen sends those to
 * /api/agent-audio on the person's own key). A failure is thrown as it is: there is no fallback to another voice, mode or provider.
 */
export async function dispatchSpeech(params, opts = {}) {
  const def = DEFS[params?.provider];
  if (!def?.load) return undefined;
  const choice = checkChoice({ provider: params.provider, voice: params.voice, language: params.language || (def.settings.languages ? undefined : 'en') });
  if (!choice.ok) throw new Error(choice.reason);
  const caps = def.kind === 'free' ? await detectCapabilities() : null;
  if (def.kind === 'free') {
    const ex = resolveExecution(params.provider, params.exec, caps);
    if (!ex.ok) throw new Error(ex.reason);
    dispatchLog.push({ provider: params.provider, voice: params.voice, language: params.language, mode: ex.mode, at: Date.now() });
    if (dispatchLog.length > 50) dispatchLog.shift();
    opts = { ...opts, exec: params.exec && params.exec !== 'auto' ? ex.mode : undefined };
  } else dispatchLog.push({ provider: params.provider, voice: params.voice, language: params.language, mode: 'worker', at: Date.now() });
  const fn = await def.load();
  return fn(params, opts);
}
/** The last engine calls, newest last. The window shows the latest ("what actually ran"); tests and the browser proof read it. */
export const dispatchLog = [];
// Read-only window onto the log, so a real-browser check reads the log the running app writes (a second import of this module would be a second, empty log).
if (typeof globalThis !== 'undefined') globalThis.__smartSpeechDispatchLog ??= dispatchLog;
