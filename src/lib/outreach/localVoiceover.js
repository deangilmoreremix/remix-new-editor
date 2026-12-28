// src/lib/outreach/localVoiceover.js
//
// Free local voiceovers for Video Outreach (checklist section 20). The voice is made in the browser by the engine the
// other studios already use (localSpeech.js -> LocalVoiceEngine -> Kokoro 82M, Apache-2.0). Nothing here is a second
// speech engine: it is the Outreach glue around it, kept pure so it is testable with a stand-in engine.
//
//   - lines for the prospect's name, business, place, product, service, offer and call to action
//   - a respelling map per prospect (plus one for the whole campaign): "Nguyen" -> "win", saved by the user, never guessed
//   - a batch over all prospects with progress, cancel, retry and a (text, voice, speed) cache
//   - replace one spoken segment without redoing the whole line
//   - placement report: does the greeting fit the recording's opening pause and length
//   - model download / remove controls with the real size, and a low-device message
import { applyPronunciations } from '../../features/personalization/shared/personalization/localAI/voice/pronunciation.ts';
import { LOCAL_VOICES, LOCAL_MODEL_MB } from '../editor/agent/localVoices.js';
import { MIN_SPEED, MAX_SPEED, fitSpeech } from '../../features/personalization/shared/personalization/speechScripts.ts';
import { pauseWarning } from './lipsync.js';

export const LOCAL_MODEL = Object.freeze({
  id: 'kokoro-82m-q8',
  name: 'Kokoro 82M (8-bit)',
  sizeMB: LOCAL_MODEL_MB, // onnx/model_quantized.onnx is 92,361,116 bytes (Hugging Face file listing); each voice file adds about 0.5 MB
  licence: 'Apache-2.0',
  languages: Object.freeze(['English']),
});

export const LOCAL_VOICE_OPTIONS = Object.freeze(LOCAL_VOICES.map(([id, label]) => ({ id, label })));
export const DEFAULT_LOCAL_VOICE = 'af_heart';
export { MIN_SPEED, MAX_SPEED };

export const clampSpeed = (v) => Math.min(MAX_SPEED, Math.max(MIN_SPEED, Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 1));
export const localVoiceId = (id) => (LOCAL_VOICE_OPTIONS.some((v) => v.id === id) ? id : DEFAULT_LOCAL_VOICE);

/** Ready-made editable lines. A line whose detail a prospect does not have is skipped for that prospect, never invented. */
export const VOICEOVER_LINES = Object.freeze([
  { id: 'name', label: 'Prospect name', text: 'Hi {{firstname}}!' },
  { id: 'business', label: 'Business name', text: 'I made this video for {{company}}.' },
  { id: 'location', label: 'Location', text: 'I noticed you are based in {{location}}.' },
  { id: 'product', label: 'Product', text: 'I wanted to show you something about {{product}}.' },
  { id: 'service', label: 'Service', text: 'It is about your {{service}}.' },
  { id: 'offer', label: 'Offer', text: 'Right now there is {{offer}}.' },
  { id: 'cta', label: 'Call to action', text: '{{cta}} using the button below.' },
]);

/** The greeting made of the chosen line ids, in order. */
export const scriptFromLines = (ids = []) => ids.map((id) => VOICEOVER_LINES.find((l) => l.id === id)?.text).filter(Boolean).join(' ');

// ---------------------------------------------------------------- language and device

/** Local voices speak English only: the verified model's phonemizer rejects other languages (modelCapabilityRegistry: kokoro-82m). */
export function localLanguageSupport(language) {
  const l = String(language || 'English').trim();
  return /^english\b/i.test(l) ? { ok: true, reason: '' }
    : { ok: false, reason: `The free local voice speaks English only. For ${l}, use your cloned or stock voice.` };
}

/**
 * What this device can do with the local voice. `probe` is { webAssembly, webGpu, deviceMemoryGb, cores, indexedDb }.
 * Never claims a speed it has not measured.
 */
export function deviceAdvice(probe = {}) {
  if (probe.webAssembly === false) return { level: 'unsupported', message: 'This browser cannot run the free local voice (WebAssembly is missing). Use your cloned or stock voice instead.' };
  const notes = [];
  if (Number.isFinite(probe.deviceMemoryGb) && probe.deviceMemoryGb < 4) notes.push('This device reports under 4 GB of memory, so the voice model may fail to load or be slow.');
  if (Number.isFinite(probe.cores) && probe.cores <= 2) notes.push('This device has few processor cores, so voicing many prospects will be slow.');
  if (probe.webGpu === false) notes.push('No graphics acceleration was found, so the voice runs on the processor (slower).');
  if (probe.indexedDb === false) notes.push('Downloaded voice data cannot be kept in this browser, so it would download again each time.');
  if (!notes.length) return { level: 'ok', message: '' };
  return { level: 'slow', message: `${notes.join(' ')} You can still use your cloned or stock voice.` };
}

export function probeDevice(g = globalThis) {
  const nav = g.navigator || {};
  return {
    webAssembly: typeof g.WebAssembly !== 'undefined',
    webGpu: !!nav.gpu,
    deviceMemoryGb: Number(nav.deviceMemory) || undefined,
    cores: Number(nav.hardwareConcurrency) || undefined,
    indexedDb: typeof g.indexedDB !== 'undefined',
  };
}

/**
 * probeDevice() plus the two facts a sync check cannot know: whether a real GPU adapter exists (`navigator.gpu` is present in
 * browsers that have no usable GPU, and then the voice runs on the processor) and whether the model runtime can start.
 * It uses the same detector the model manager uses to pick WebGPU or WASM (audio-runtime.detectCapability).
 */
export async function probeDeviceAsync(g = globalThis, detect = null) {
  const probe = probeDevice(g);
  try {
    const d = detect || (await import('../../cinegen/lib/local-ai/audio-runtime')).detectCapability;
    const cap = await d();
    return { ...probe, webGpu: !!cap.webgpu, webAssembly: !!cap.wasm };
  } catch { return probe; }
}

// ---------------------------------------------------------------- respellings (pronunciation overrides)

const RESPELL_MAX_WORD = 60;
/** Keep only plain respellings the user typed: letters, spaces, hyphens, apostrophes. */
export function cleanRespellings(map) {
  const out = {};
  if (!map || typeof map !== 'object' || Array.isArray(map)) return out;
  for (const [k, v] of Object.entries(map).slice(0, 200)) {
    const word = String(k).trim().slice(0, RESPELL_MAX_WORD);
    const say = String(v ?? '').trim().slice(0, RESPELL_MAX_WORD);
    if (word && say && /^[\p{L}\p{M}\s'’-]+$/u.test(say)) out[word] = say;
  }
  return out;
}

/** "Nguyen = win" per line -> { Nguyen: 'win' }. Invalid lines are ignored. */
export function parseRespellings(text) {
  const raw = {};
  for (const line of String(text || '').split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) raw[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return cleanRespellings(raw);
}
export const respellingsToText = (map) => Object.entries(cleanRespellings(map)).map(([k, v]) => `${k} = ${v}`).join('\n');

/** Campaign-wide respellings (draft.voice.respell) with the prospect's own (draft.respell[contactId]) winning. */
export const respellingsFor = (draft, contactId) => ({ ...cleanRespellings(draft?.voice?.respell), ...cleanRespellings(draft?.respell?.[contactId]) });

/** The words as they will be spoken (whole words, case-insensitive). The cache key uses this text. */
export const spokenText = (line, map) => applyPronunciations(String(line || ''), map).replace(/\s+/g, ' ').trim();

/** The campaign's cleaned per-prospect map: only known contact ids, at most 2000. */
export function cleanProspectRespellings(v, contactIds = null) {
  const out = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [cid, m] of Object.entries(v).slice(0, 2000)) {
    if (contactIds && !contactIds.includes(cid)) continue;
    const c = cleanRespellings(m);
    if (Object.keys(c).length) out[cid] = c;
  }
  return out;
}

// ---------------------------------------------------------------- batch

const abortError = () => Object.assign(new Error('Stopped'), { name: 'AbortError' });
const contactName = (p) => p?.name || p?.contact?.name || p?.id || '';

/**
 * Voice one line per prospect.
 *  - `resolve(text, profile)` -> the line, or null when a detail is missing (that prospect is skipped, listed in `skipped`)
 *  - `generate(spoken, { contactId })` -> { url, duration, reused? }; the caller adds its own (text, voice, speed) cache
 *  - identical spoken text is generated once per run
 *  - a failure is retried `retries` times, then recorded in `failed`; the rest of the batch continues
 *  - `signal` stops the batch; the error carries `partial` (what was finished) so nothing paid for or generated is lost
 * Returns { variants, skipped, failed, reusedCount, madeCount }.
 */
export async function voiceLocalContacts({ draft, text, profiles, resolve, generate, onProgress, signal, retries = 1 }) {
  const variants = {};
  const skipped = [];
  const failed = [];
  const byText = new Map();
  let reusedCount = 0;
  let madeCount = 0;
  let done = 0;
  for (const profile of profiles) {
    if (signal?.aborted) throw Object.assign(abortError(), { partial: { variants, skipped, failed, reusedCount, madeCount } });
    const id = String(profile.id);
    const name = contactName(profile);
    const line = resolve(text, profile);
    if (!line) skipped.push({ id, name });
    else {
      const spoken = spokenText(line, respellingsFor(draft, id));
      let audio = byText.get(spoken);
      if (!audio) {
        let lastError = null;
        for (let attempt = 0; attempt <= retries && !audio; attempt += 1) {
          try {
            audio = await generate(spoken, { contactId: id });
            if (signal?.aborted) throw abortError();
          } catch (e) {
            if (e?.name === 'AbortError' || signal?.aborted) throw Object.assign(abortError(), { partial: { variants, skipped, failed, reusedCount, madeCount } });
            lastError = e;
            audio = null;
          }
        }
        if (audio) { byText.set(spoken, audio); if (audio.reused) reusedCount += 1; else madeCount += 1; }
        else failed.push({ id, name, error: String(lastError?.message || lastError || 'Could not make this voice') });
      }
      if (audio) variants[id] = { url: audio.url, duration: audio.duration, text: line, spoken, name };
    }
    done += 1;
    onProgress?.({ done, total: profiles.length, name, failed: failed.length });
  }
  return { variants, skipped, failed, reusedCount, madeCount };
}

/** Prospects whose voice failed, as profiles, so "Retry failed" runs only those. */
export const retryProfiles = (profiles, failed) => { const ids = new Set(failed.map((f) => f.id)); return profiles.filter((p) => ids.has(String(p.id))); };

// ---------------------------------------------------------------- replace one spoken segment

/** Sentences of a line (a segment is one sentence). */
export function splitSegments(text) {
  const parts = String(text || '').replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]*/g) || [];
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Speak every segment: [{ text, samples, sampleRate }]. `synth(text)` -> { samples, sampleRate }. */
export async function renderSegments(texts, synth, { signal } = {}) {
  const out = [];
  for (const t of texts) {
    if (signal?.aborted) throw abortError();
    const a = await synth(t);
    out.push({ text: t, samples: a.samples, sampleRate: a.sampleRate });
  }
  return out;
}

/** Speak only segment `index` again with `newText`; the others keep their audio. */
export async function replaceSegment(segments, index, newText, synth) {
  if (!segments[index]) throw new Error('That segment does not exist.');
  const text = String(newText || '').trim();
  if (!text) throw new Error('Write what that part should say.');
  const a = await synth(text);
  return segments.map((s, i) => (i === index ? { text, samples: a.samples, sampleRate: a.sampleRate } : s));
}

/** One buffer from the segments with a short pause between them. */
export function joinSegments(segments, { gapSec = 0.18 } = {}) {
  if (!segments.length) return { samples: new Float32Array(0), sampleRate: 24000, durationSec: 0 };
  const sampleRate = segments[0].sampleRate;
  const gap = Math.round(gapSec * sampleRate);
  const total = segments.reduce((n, s) => n + s.samples.length, 0) + gap * (segments.length - 1);
  const samples = new Float32Array(total);
  let at = 0;
  segments.forEach((s, i) => { samples.set(s.samples, at); at += s.samples.length + (i < segments.length - 1 ? gap : 0); });
  return { samples, sampleRate, durationSec: total / sampleRate };
}

// ---------------------------------------------------------------- placement on the recorded video

/**
 * Where the greeting sits against the recording. Campaigns put it at 0:00 over the opening seconds (draft.js
 * buildCampaignProject), so this reports whether it fits: the recording's length, the speaker's opening pause and a speed that would fit.
 */
export function placementReport({ speechSec, videoSec, speechStartSec, speed = 1 }) {
  const fit = fitSpeech(speechSec, videoSec, speed);
  const warning = Number.isFinite(speechStartSec) ? pauseWarning(speechSec, speechStartSec) : null;
  return { start: 0, end: speechSec, fits: fit.fits && !warning, overBySec: fit.overBySec, suggestedSpeed: fit.speed, warning };
}

// ---------------------------------------------------------------- model controls

/** Size note shown before any download. */
export const sizeNote = () => `One-time download of about ${LOCAL_MODEL.sizeMB} MB (${LOCAL_MODEL.name}, ${LOCAL_MODEL.licence}) to this browser, plus about 0.5 MB per voice you use. The text you type stays on your device.`;

/** { cached, usageMB, quotaMB } for the voice model (browser only; never downloads). */
export async function modelStatus() {
  try {
    const [{ getAudioModel }, rt] = await Promise.all([import('../../cinegen/lib/local-ai/models-audio'), import('../../cinegen/lib/local-ai/audio-runtime')]);
    const m = getAudioModel(LOCAL_MODEL.id);
    const q = await rt.storageQuota();
    return { cached: m ? await rt.isModelCached(m) : false, usageMB: q ? Math.round(q.usage / 1e6) : null, quotaMB: q ? Math.round(q.quota / 1e6) : null };
  } catch { return { cached: false, usageMB: null, quotaMB: null }; }
}

/** Remove the downloaded voice model from this browser. */
export async function removeModel() {
  const [{ getAudioModel }, rt] = await Promise.all([import('../../cinegen/lib/local-ai/models-audio'), import('../../cinegen/lib/local-ai/audio-runtime')]);
  const m = getAudioModel(LOCAL_MODEL.id);
  if (m) await rt.deleteModelCache(m);
}

/** Forget every greeting made with the local voice (the saved list of already-voiced lines). */
export function clearLocalGreetings(draft) {
  const keep = {};
  for (const [k, v] of Object.entries(draft.voiceCache || {})) { if (!k.includes('"provider":"local-kokoro"')) keep[k] = v; }
  const removed = Object.keys(draft.voiceCache || {}).length - Object.keys(keep).length;
  draft.voiceCache = keep;
  return removed;
}

// ---------------------------------------------------------------- live status (download, load, speaking)

const IDLE = Object.freeze({ phase: 'idle', message: '', fraction: 0, device: '' });
let liveStatus = IDLE;
let activeEngine = null;
let activeRuns = 0;
const statusListeners = new Set();
function setStatus(next) { liveStatus = Object.freeze({ ...liveStatus, ...next }); for (const f of [...statusListeners]) f(liveStatus); }

/** What the local voice is doing now: { phase: 'idle' | 'downloading' | 'loading' | 'speaking', message, fraction (0-1), device }. */
export const localVoiceStatus = () => liveStatus;
/** Subscribe to status changes; returns the unsubscribe function. */
export function onLocalVoiceStatus(fn) { statusListeners.add(fn); return () => { statusListeners.delete(fn); }; }
/** Stop whatever the local voice is doing (a model download, a load or a sentence being spoken). A no-op when idle. */
export function cancelLocalVoice() { activeEngine?.cancelAll(); }

/** Explains a failed download in words a person can act on (the browser's own messages are "Failed to fetch", "Load failed", "NetworkError ..."). */
export function friendlyVoiceError(e) {
  const msg = String(e?.message || e || '');
  if (/failed to fetch|networkerror|load failed|network request failed|err_|connection/i.test(msg)) return Object.assign(new Error('The voice model could not be downloaded. Check your connection and try again: what was already downloaded is kept.'), { cause: e });
  if (/\b429\b|too many requests|rate limit/i.test(msg)) return Object.assign(new Error('The model host is busy right now (too many requests). Wait a minute and try again.'), { cause: e });
  if (/quotaexceeded|quota/i.test(msg) && !/Not enough browser storage/.test(msg)) return Object.assign(new Error('This browser has no room to keep the voice model. Free some disk space or remove other site data, then try again.'), { cause: e });
  return e;
}

// The loaded model keeps a few hundred MB of memory. After a while without use it is released; the downloaded files stay, so the next use only loads them.
export const IDLE_RELEASE_MS = 120_000;
let idleTimer = null;
const scheduleRelease = (eng, ms) => { clearTimeout(idleTimer); if (typeof eng?.release === 'function' && ms > 0) idleTimer = setTimeout(() => { eng.release().catch(() => {}); }, ms); };
/** Free the loaded voice model now (files stay on disk). Safe to call at any time: nothing happens while a voice is being made. */
export async function releaseLocalVoice(engine) {
  clearTimeout(idleTimer);
  const eng = engine || activeEngine || lastEngine;
  return eng?.release ? eng.release() : false;
}
let lastEngine = null;

/** The status line for a model state (what AudioModelManager reports while it downloads or loads). */
export function statusFromModelState(st) {
  if (!st || st.status !== 'downloading') return null;
  const loading = /^Loading/i.test(st.message || '');
  return { phase: loading ? 'loading' : 'downloading', message: st.message || '', fraction: Number(st.progress) || 0, device: st.device || '' };
}

// ---------------------------------------------------------------- speaking

/**
 * Speak one line with the shared local engine -> { samples, sampleRate, durationSec, blob }. Asks `confirmDownload`
 * once before the first download. `engine` is injectable for tests; by default it is the app's shared engine.
 */
export async function speakLocal({ text, voice, speed }, { signal, engine, confirmDownload } = {}) {
  if (signal?.aborted) throw abortError();
  const eng = engine || await (await import('../editor/agent/localSpeech.js')).getLocalVoiceEngine();
  lastEngine = eng; clearTimeout(idleTimer);
  if (!eng.modelState().consent) {
    const ask = confirmDownload || (({ sizeMB }) => (typeof globalThis.confirm === 'function' && globalThis.confirm(`${sizeNote()}\n\nDownload the ${sizeMB} MB voice model now?`)));
    if (!(await ask({ sizeMB: LOCAL_MODEL.sizeMB }))) throw Object.assign(new Error('The voice model was not downloaded. Pick another voice or try again.'), { name: 'AbortError' });
  }
  const onAbort = () => eng.cancelAll();
  signal?.addEventListener('abort', onAbort, { once: true });
  activeEngine = eng; activeRuns += 1;
  const unsub = eng.subscribe?.(() => { const live = statusFromModelState(eng.modelState()); if (live) setStatus(live); });
  try {
    setStatus({ phase: 'loading', message: 'Preparing the voice…', fraction: 0 });
    await eng.prepare();
    setStatus({ phase: 'speaking', message: 'Speaking…', fraction: 0 });
    const out = await eng.synthesize({
      script: String(text || ''), profile: null, voice: localVoiceId(voice), speed: clampSpeed(speed),
      onProgress: (message, fraction) => setStatus({ phase: 'speaking', message, fraction: Number(fraction) || 0 }),
    });
    return { samples: out.samples, sampleRate: out.sampleRate, durationSec: out.durationSec, blob: eng.toWav(out), fromCache: out.fromCache };
  } catch (e) {
    if (e?.code === 'cancelled') throw abortError();
    throw friendlyVoiceError(e);
  } finally {
    unsub?.();
    signal?.removeEventListener('abort', onAbort);
    activeRuns -= 1;
    if (!activeRuns) { activeEngine = null; setStatus(IDLE); scheduleRelease(eng, IDLE_RELEASE_MS); }
  }
}
