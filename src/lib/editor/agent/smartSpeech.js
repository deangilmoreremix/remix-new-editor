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
import { settingsFromRegistry, speechProviderList, FREE_AND_CLOUD, WORKER_LIST, checkChoice, LIMIT, PERSONAL_LIMIT } from './speechRegistry.js';

export { LIMIT, PERSONAL_LIMIT };
export const SAVED_KEY = 'remix.smartSpeech.voices';

/** Per-provider controls, built from the speech registry (speechRegistry.js is the only place providers, languages and voices are listed). */
export const PROVIDER_SETTINGS = settingsFromRegistry();

/** Character limits for a provider's lines (the two paid providers keep 150 / 70). */
export const limitsFor = (provider) => {
  const p = PROVIDER_SETTINGS[provider] || {};
  return { limit: p.limit ?? LIMIT, personalLimit: p.personalLimit ?? PERSONAL_LIMIT };
};

/** Providers Smart Speech offers: the two cloud ones (BYOK) plus the free in-browser voices, all from the registry. */
export const SPEECH_PROVIDERS = FREE_AND_CLOUD;

/** Worker voices appear only once the person turned the worker on and gave its URL and token. */
export const WORKER_PROVIDERS = WORKER_LIST;
export const speechProviders = (storage) => speechProviderList(storage);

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
  else if (!(d.provider === 'minimax' && CLONE_VOICE_ID.test(String(d.cloneVoiceId || '')))) {
    // The fallback policy (speechRegistry.js): an unavailable voice or language is reported, never swapped for another one.
    const p = PROVIDER_SETTINGS[d.provider];
    const c = checkChoice({ provider: d.provider, voice: d.voice || p.defaultVoice, language: p.languages ? (d.language || p.defaultLanguage) : undefined });
    if (!c.ok) errors.push(c.reason);
  }
  return errors;
}

/** Request for /api/agent-audio from a draft (the text actually spoken). */
export function speechRequest(d, spokenText) {
  const p = PROVIDER_SETTINGS[d.provider] || PROVIDER_SETTINGS.minimax;
  const [lo, hi] = p.speed;
  const req = {
    provider: d.provider,
    text: spokenText,
    // The voice is passed on exactly as chosen. A voice that does not exist for this provider and language is reported by validateSpeech and
    // refused by the registry's dispatch; it is never replaced by another voice here.
    voice: d.voice || p.defaultVoice,
    speed: Math.max(lo, Math.min(hi, Number(d.speed) || 1)),
  };
  if (p.pitch) req.pitch = Math.max(-12, Math.min(12, Math.round(Number(d.pitch) || 0)));
  if (p.instructions && String(d.instructions || '').trim()) req.instructions = String(d.instructions).trim().slice(0, 500);
  // Multilingual voice: the language the text is written in (a code from the provider's list; anything else falls back to English).
  if (p.languages) req.language = d.language || p.defaultLanguage;
  // Execution mode the person chose for an in-browser voice ('webgpu' | 'wasm'); absent = automatic. Never swapped by the engine layer.
  if (d.exec && d.exec !== 'auto' && !p.worker && !['minimax', 'openai'].includes(d.provider)) req.exec = d.exec;
  // Worker voices: their extra sliders (clamped to range).
  for (const x of p.extras || []) req[x.key] = Math.max(x.min, Math.min(x.max, Number(d[x.key] ?? x.def) || x.def));
  // Local voice only: "Name = how to say it" lines, applied to the spoken text.
  if (p.pronunciation && String(d.pronunciation || '').trim()) req.pronunciation = String(d.pronunciation).trim().slice(0, 1000);
  // Which dictionary layers apply (project, business, recipient entries) travels with the request; the registry dispatch applies them (pronunciationDictionary.js).
  if (p.pronunciation) for (const k of ['projectId', 'businessName', 'recipientId']) if (d[k]) req[k] = String(d[k]).slice(0, 120);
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
