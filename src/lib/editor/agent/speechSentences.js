/**
 * Voice a line one sentence at a time, then join the sentences with a pause the person chose.
 * Why: a sentence can be heard on its own before the whole line is voiced, one sentence can be voiced again without paying for the others,
 * and the pause between sentences is real silence in the audio (not a punctuation trick the voice may ignore).
 * Everything here is plain data in, plain data out; the window supplies `generate` (the same registry call as a whole line) and `decode`.
 */

const END = /([.!?…。！？]+["'”’)\]]*)(\s+|$)/g;

/** The sentences of a line, each with its end mark, in order. A line with no end mark is one sentence. */
export function splitSentences(text) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return [];
  const out = [];
  let from = 0;
  let m;
  END.lastIndex = 0;
  while ((m = END.exec(s))) {
    const end = m.index + m[1].length;
    const piece = s.slice(from, end).trim();
    // an abbreviation or a number such as "No." / "3.5" is not a sentence end: keep it with what follows
    if (piece && !/(?:^|\s)(?:[A-Z][a-z]?|\d+)\.$/.test(piece) || !s.slice(end).trim()) { if (piece) out.push(piece); from = end; }
  }
  const rest = s.slice(from).trim();
  if (rest) out.push(rest);
  return out;
}

/** Mono PCM of any decoded audio: channels are averaged. */
export function toMono(channels) {
  if (channels.length === 1) return channels[0];
  const n = channels[0].length;
  const out = new Float32Array(n);
  for (const c of channels) for (let i = 0; i < n; i++) out[i] += c[i] / channels.length;
  return out;
}

/** Linear resampling, enough for speech joined from one engine whose sentences share a rate; a mismatch is still handled. */
export function resample(samples, from, to) {
  if (from === to) return samples;
  const n = Math.max(1, Math.round(samples.length * to / from));
  const out = new Float32Array(n);
  const ratio = (samples.length - 1) / Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const x = i * ratio, i0 = Math.floor(x), i1 = Math.min(samples.length - 1, i0 + 1), f = x - i0;
    out[i] = samples[i0] * (1 - f) + samples[i1] * f;
  }
  return out;
}

/** 16-bit PCM mono WAV. */
export function encodeWav(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const x = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return new Blob([buf], { type: 'audio/wav' });
}

/**
 * Joins the sentences with `pauseSec` of silence between them (none after the last). Returns the samples and where each sentence sits.
 * @param {{ samples: Float32Array, sampleRate: number }[]} parts
 */
export function stitchSentences(parts, pauseSec = 0) {
  if (!parts.length) return { samples: new Float32Array(0), sampleRate: 22050, bounds: [] };
  const rate = parts[0].sampleRate;
  const gap = Math.max(0, Math.round(Math.max(0, Math.min(3, Number(pauseSec) || 0)) * rate));
  const pcm = parts.map((p) => resample(p.samples, p.sampleRate, rate));
  const total = pcm.reduce((n, p) => n + p.length, 0) + gap * (pcm.length - 1);
  const samples = new Float32Array(total);
  const bounds = [];
  let at = 0;
  pcm.forEach((p, i) => {
    samples.set(p, at);
    bounds.push({ startSec: at / rate, endSec: (at + p.length) / rate });
    at += p.length + (i < pcm.length - 1 ? gap : 0);
  });
  return { samples, sampleRate: rate, bounds };
}

/**
 * Keeps each voiced sentence (by what it says and how it is voiced), so only a sentence that changed, or one the person asks to voice
 * again, is generated. `generate(sentence, { signal })` resolves { url }; `decode(url)` resolves { samples, sampleRate } (mono).
 */
export function createSentenceVoicer({ generate, decode }) {
  const cache = new Map();
  const keyOf = (text, settingsKey) => `${settingsKey}\u241f${text}`;
  const generated = { count: 0 };

  async function voice(text, { settingsKey = '', signal, fresh = false } = {}) {
    const key = keyOf(text, settingsKey);
    if (!fresh && cache.has(key)) return { ...cache.get(key), cached: true };
    const out = await generate(text, { signal });
    if (!out?.url) throw new Error('This voice engine returned no audio for a sentence.');
    const pcm = await decode(out.url);
    generated.count += 1;
    const entry = { samples: pcm.samples, sampleRate: pcm.sampleRate, durationSec: pcm.samples.length / pcm.sampleRate };
    cache.set(key, entry);
    return { ...entry, cached: false };
  }

  /** Voices every sentence (those already voiced come from the cache) and joins them. */
  async function voiceLine(sentences, { pauseSec = 0, settingsKey = '', signal, onProgress } = {}) {
    const parts = [];
    let reused = 0;
    for (let i = 0; i < sentences.length; i++) {
      if (signal?.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
      const r = await voice(sentences[i], { settingsKey, signal });
      if (r.cached) reused += 1;
      parts.push(r);
      onProgress?.({ done: i + 1, total: sentences.length });
    }
    const joined = stitchSentences(parts, pauseSec);
    const blob = encodeWav(joined.samples, joined.sampleRate);
    return { blob, duration: joined.samples.length / joined.sampleRate, bounds: joined.bounds, reused, voiced: sentences.length - reused };
  }

  const has = (text, settingsKey = '') => cache.has(keyOf(text, settingsKey));
  const durationOf = (text, settingsKey = '') => cache.get(keyOf(text, settingsKey))?.durationSec ?? null;
  return { voice, voiceLine, has, durationOf, generatedCount: () => generated.count, clear: () => cache.clear() };
}

/** Decodes audio from a URL with the browser's decoder. */
export async function decodeUrlToMono(url, Ctx = globalThis.AudioContext || globalThis.webkitAudioContext) {
  if (!Ctx) throw new Error('This browser cannot decode audio.');
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    const channels = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c).slice());
    return { samples: toMono(channels), sampleRate: buf.sampleRate };
  } finally { void ctx.close?.().catch?.(() => undefined); }
}
