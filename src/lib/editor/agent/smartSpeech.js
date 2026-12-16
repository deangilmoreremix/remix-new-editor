/**
 * Smart Speech (upstream toolbar "Smart Speech"): type a line, pick a
 * voice, preview it and add it to the Voiceover track. Lines can be
 * personalized with {{tokens}} plus a fallback line. This file holds the
 * logic; the window is smartSpeechModal.js.
 *
 * Upstream used Google Cloud TTS with 150 / 70 (personalized) character
 * limits, pitch and speed. Here: MiniMax Speech HD (MuAPI, default) or
 * OpenAI gpt-4o-mini-tts, on the user's own MuAPI / OpenAI keys (BYOK, Settings → API keys)
 * via /api/agent-audio.
 */
import { VOICES, OPENAI_VOICES, TTS_PROVIDERS } from './audioGen.js';
import { LOCAL_VOICES, MULTI_VOICES, MULTI_LANGUAGES, HEAD_VOICES } from './localVoices.js';
import { PIPER_VOICES, PIPER_LANGUAGES, piperLanguageOf } from './piperVoices.js';
import { CHATTERBOX_LANGUAGES, CHATTERBOX_VOICES, CHATTERBOX_EXTRAS, QWEN3_LANGUAGES, QWEN3_VOICES } from './workerVoices.js';
import { workerEngineReady } from './workerSpeech.js';

export const LIMIT = 150;
export const PERSONAL_LIMIT = 70;
export const SAVED_KEY = 'remix.smartSpeech.voices';

export const PROVIDER_SETTINGS = {
  minimax: { voices: VOICES, defaultVoice: 'Wise_Woman', speed: [0.5, 2], pitch: true, instructions: false },
  openai: { voices: OPENAI_VOICES, defaultVoice: 'marin', speed: [0.25, 4], pitch: false, instructions: true },
  // Free, in the browser (Kokoro): no key, no credits. No pitch or delivery controls and no voice cloning.
  local: { voices: LOCAL_VOICES, defaultVoice: 'af_heart', speed: [0.6, 1.5], pitch: false, instructions: false, pronunciation: true },
  // Free, in the browser (Supertonic 3): 31 languages, 10 preset voices. No pitch or delivery controls. Pronunciation is
  // by spelling only, through the pronunciation dictionary (entries are per language; nothing is applied to another language). Longer lines are fine: it is not a per-use API.
  // Free, in the browser (HeadTTS = Kokoro with timing from the model): American English voices, exact word, phoneme and viseme times.
  head: { voices: HEAD_VOICES, defaultVoice: 'af_heart', speed: [0.6, 1.5], pitch: false, instructions: false, pronunciation: true, limit: 500, personalLimit: 300 },
  // Free, in the browser (Piper): 124 voices in 34 languages; the language picks the voices. Speed changes the voice's own pace (pitch is kept); no pitch or delivery controls.
  piper: { voices: PIPER_VOICES, defaultVoice: 'en_US-lessac-medium', languages: PIPER_LANGUAGES, defaultLanguage: 'en', voiceLanguage: piperLanguageOf, speed: [0.6, 1.6], pitch: false, instructions: false, pronunciation: true, limit: 500, personalLimit: 300 },
  // On-demand GPU worker on the person's own Beam account (paid compute, off until turned on, asked for every job). Built-in voices only.
  chatterbox: { worker: true, voices: CHATTERBOX_VOICES, defaultVoice: 'default', languages: CHATTERBOX_LANGUAGES, defaultLanguage: 'en', extras: CHATTERBOX_EXTRAS, speed: [1, 1], pitch: false, instructions: false, pronunciation: false, limit: 300, personalLimit: 200 },
  qwen3: { worker: true, voices: QWEN3_VOICES, defaultVoice: 'Ryan', languages: QWEN3_LANGUAGES, defaultLanguage: 'en', speed: [1, 1], pitch: false, instructions: true, pronunciation: false, limit: 300, personalLimit: 200 },
  multi: { voices: MULTI_VOICES, defaultVoice: 'F1', languages: MULTI_LANGUAGES, defaultLanguage: 'en', speed: [0.5, 2], pitch: false, instructions: false, pronunciation: true, limit: 500, personalLimit: 300 },
};

/** Character limits for a provider's lines (the two paid providers keep 150 / 70). */
export const limitsFor = (provider) => {
  const p = PROVIDER_SETTINGS[provider] || {};
  return { limit: p.limit ?? LIMIT, personalLimit: p.personalLimit ?? PERSONAL_LIMIT };
};

/** Providers Smart Speech offers: the two cloud ones from audioGen (BYOK) plus the free local voice. */
export const SPEECH_PROVIDERS = [...TTS_PROVIDERS, ['local', 'Local voice (free, in your browser)'], ['head', 'Timed voice (free, in your browser)'], ['piper', 'Piper voices (free, in your browser)'], ['multi', 'Multilingual voice (free, in your browser)']];

/** Worker voices appear only once the person turned the worker on and gave its URL and token. */
export const WORKER_PROVIDERS = [['chatterbox', 'Chatterbox (your GPU worker, paid)'], ['qwen3', 'Qwen3-TTS (your GPU worker, paid)']];
export const speechProviders = (storage) => [...SPEECH_PROVIDERS, ...WORKER_PROVIDERS.filter(([id]) => workerEngineReady(id, storage))];

// Same rule as agent-audio's CLONE_VOICE_ID.
export const CLONE_VOICE_ID = /^[A-Za-z][A-Za-z0-9_-]{7,63}$/;

export const hasTokens = (text) => /\{\{[^}]+\}\}/.test(String(text || ''));

/** Problems with a draft, in display order (empty when it can be generated). */
export function validateSpeech(d) {
  const errors = [];
  const text = String(d.text || '').trim();
  const personal = hasTokens(text);
  if (!text) errors.push('Type what the voice should say.');
  const { limit, personalLimit } = limitsFor(d.provider);
  if (text.length > (personal ? personalLimit : limit)) {
    errors.push(personal ? `Personalized lines can be up to ${personalLimit} characters.` : `Lines can be up to ${limit} characters.`);
  }
  if (personal) {
    const fb = String(d.fallback || '').trim();
    if (!fb) errors.push('Add a fallback line for viewers without personal details.');
    else if (hasTokens(fb)) errors.push('The fallback line can’t contain {{tokens}}.');
    else if (fb.length > limit) errors.push(`The fallback line can be up to ${limit} characters.`);
  }
  if (!PROVIDER_SETTINGS[d.provider]) errors.push('Pick a voice provider.');
  return errors;
}

/** Request for /api/agent-audio from a draft (the text actually spoken). */
export function speechRequest(d, spokenText) {
  const p = PROVIDER_SETTINGS[d.provider] || PROVIDER_SETTINGS.minimax;
  const [lo, hi] = p.speed;
  const req = {
    provider: d.provider,
    text: spokenText,
    voice: p.voices.some(([v]) => v === d.voice && (!p.voiceLanguage || p.voiceLanguage(v) === d.language)) ? d.voice : (p.voiceLanguage ? (p.voices.find(([v]) => p.voiceLanguage(v) === d.language) || [p.defaultVoice])[0] : p.defaultVoice),
    speed: Math.max(lo, Math.min(hi, Number(d.speed) || 1)),
  };
  if (p.pitch) req.pitch = Math.max(-12, Math.min(12, Math.round(Number(d.pitch) || 0)));
  if (p.instructions && String(d.instructions || '').trim()) req.instructions = String(d.instructions).trim().slice(0, 500);
  // Multilingual voice: the language the text is written in (a code from the provider's list; anything else falls back to English).
  if (p.languages) req.language = p.languages.some(([c]) => c === d.language) ? d.language : p.defaultLanguage;
  // Worker voices: their extra sliders (clamped to range).
  for (const x of p.extras || []) req[x.key] = Math.max(x.min, Math.min(x.max, Number(d[x.key] ?? x.def) || x.def));
  // Local voice only: "Name = how to say it" lines, applied to the spoken text.
  if (p.pronunciation && String(d.pronunciation || '').trim()) req.pronunciation = String(d.pronunciation).trim().slice(0, 1000);
  // A voice the user cloned (Video Outreach studio) is not in the stock list: keep it, MiniMax only (never the local voice).
  if (d.provider === 'minimax' && CLONE_VOICE_ID.test(String(d.cloneVoiceId || ''))) {
    req.cloneVoiceId = d.cloneVoiceId;
    req.voice = d.cloneVoiceId;
  }
  return req;
}

/** What a viewer's line becomes in the editor preview (the profile's values, else the fallback). */
export function previewLine(d, resolve) {
  if (!hasTokens(d.text)) return String(d.text || '').trim();
  const resolved = resolve ? String(resolve(d.text) || '') : '';
  return resolved && !hasTokens(resolved) ? resolved.trim() : String(d.fallback || '').trim();
}

/** Clip metadata stored on the timeline (and read by watch-voice). */
export function ttsMeta(d) {
  const req = speechRequest(d, '');
  return {
    provider: req.provider,
    voice: req.voice,
    ...(req.cloneVoiceId ? { cloneVoiceId: req.cloneVoiceId } : {}),
    speed: req.speed,
    ...(req.pitch !== undefined ? { pitch: req.pitch } : {}),
    ...(req.instructions ? { instructions: req.instructions } : {}),
    ...(req.pronunciation ? { pronunciation: req.pronunciation } : {}),
    ...(req.language ? { language: req.language } : {}),
    ...Object.fromEntries((PROVIDER_SETTINGS[req.provider]?.extras || []).map((x) => [x.key, req[x.key]])),
    text: String(d.text || '').trim(),
    fallback: hasTokens(d.text) ? String(d.fallback || '').trim() : '',
    personalized: hasTokens(d.text),
  };
}

export function loadSavedVoices(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(SAVED_KEY) || '[]');
    return Array.isArray(list) ? list.filter((v) => v && PROVIDER_SETTINGS[v.provider]) : [];
  } catch {
    return [];
  }
}

export function saveVoice(entry, storage = globalThis.localStorage) {
  const list = loadSavedVoices(storage).filter((v) => v.name !== entry.name);
  list.unshift(entry);
  try { storage?.setItem(SAVED_KEY, JSON.stringify(list.slice(0, 20))); } catch { /* storage full or blocked */ }
  return list.slice(0, 20);
}

// The UI is the Smart Speech window: smartSpeechModal.js.
