/**
 * Sound shaping for one audio track, rendered ONCE into a new WAV that replaces the track's file. The Remotion player (preview) and the
 * web renderer (export) both play that same file, so what is heard in the preview is what is in the exported video: there is no
 * second code path that could drift.
 *
 * Order: separate centre/sides -> clean the voice (RNNoise on the centre only) -> remove silence -> high-pass, low-pass, 3-band EQ and
 * compressor (Web Audio nodes in an OfflineAudioContext) -> de-esser -> pan. Everything runs on this device.
 *
 * The separation here is mid/side arithmetic, NOT a source-separation model: it works when the voice sits in the centre of a stereo
 * mix and the music or effects are spread to the sides. `separationReport` says how much that was the case, so the quality is stated
 * instead of assumed.
 */
import { encodeWav16Multi } from './wav.js';

export const FX_LIMITS = {
  highpassHz: [20, 1000], lowpassHz: [2000, 20000], eqDb: [-12, 12], thresholdDb: [-60, 0], ratio: [1, 20], makeupDb: [0, 18],
  deessDb: [0, 20], pan: [-1, 1], silenceDb: [-70, -20], minSilenceSec: [0.15, 5], keepSec: [0, 1],
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, lim, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' && v !== undefined ? clamp(Number(v), lim[0], lim[1]) : d);

/** Reads any (possibly stored) value to a bounded effect description. Returns null when nothing would change. */
export function normalizeFx(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  if (raw.highpassHz > 0) out.highpassHz = num(raw.highpassHz, FX_LIMITS.highpassHz, 80);
  if (raw.lowpassHz > 0 && raw.lowpassHz < 20000) out.lowpassHz = num(raw.lowpassHz, FX_LIMITS.lowpassHz, 16000);
  if (raw.eq && typeof raw.eq === 'object') {
    const eq = { lowDb: num(raw.eq.lowDb, FX_LIMITS.eqDb, 0), midDb: num(raw.eq.midDb, FX_LIMITS.eqDb, 0), highDb: num(raw.eq.highDb, FX_LIMITS.eqDb, 0) };
    if (eq.lowDb || eq.midDb || eq.highDb) out.eq = eq;
  }
  if (raw.compressor && typeof raw.compressor === 'object') {
    out.compressor = { thresholdDb: num(raw.compressor.thresholdDb, FX_LIMITS.thresholdDb, -24), ratio: num(raw.compressor.ratio, FX_LIMITS.ratio, 4), makeupDb: num(raw.compressor.makeupDb, FX_LIMITS.makeupDb, 0) };
  }
  if (raw.deess && typeof raw.deess === 'object') out.deess = { maxReductionDb: num(raw.deess.maxReductionDb, FX_LIMITS.deessDb, 8), thresholdDb: num(raw.deess.thresholdDb, FX_LIMITS.thresholdDb, -32), freqHz: num(raw.deess.freqHz, [3000, 12000], 6500) };
  if (raw.pan !== undefined && Number(raw.pan) !== 0) out.pan = num(raw.pan, FX_LIMITS.pan, 0);
  if (raw.trimSilence && typeof raw.trimSilence === 'object') out.trimSilence = { thresholdDb: num(raw.trimSilence.thresholdDb, FX_LIMITS.silenceDb, -45), minSilenceSec: num(raw.trimSilence.minSilenceSec, FX_LIMITS.minSilenceSec, 0.4), keepSec: num(raw.trimSilence.keepSec, FX_LIMITS.keepSec, 0.12) };
  if (raw.isolate === 'voice' || raw.isolate === 'backing') out.isolate = raw.isolate;
  if (raw.cleanVoice === true) out.cleanVoice = true;
  return Object.keys(out).length ? out : null;
}
export const isFxActive = (fx) => !!normalizeFx(fx);

/** One line per active effect, in the order they are applied (shown next to the track, and in the evidence). */
export function describeFx(fx) {
  const f = normalizeFx(fx);
  if (!f) return [];
  const o = [];
  if (f.isolate === 'voice') o.push('kept the centre (voice) of the stereo mix');
  if (f.isolate === 'backing') o.push('removed the centre (voice): kept the sides (music and effects)');
  if (f.cleanVoice) o.push('cleaned background noise from the centre; the sides (music, effects) were left untouched');
  if (f.trimSilence) o.push(`removed silences longer than ${f.trimSilence.minSilenceSec} s (below ${f.trimSilence.thresholdDb} dB), keeping ${f.trimSilence.keepSec} s around speech`);
  if (f.highpassHz) o.push(`high-pass ${Math.round(f.highpassHz)} Hz`);
  if (f.lowpassHz) o.push(`low-pass ${Math.round(f.lowpassHz)} Hz`);
  if (f.eq) o.push(`EQ low ${f.eq.lowDb} / mid ${f.eq.midDb} / high ${f.eq.highDb} dB`);
  if (f.compressor) o.push(`compressor ${f.compressor.thresholdDb} dB, ${f.compressor.ratio}:1, makeup ${f.compressor.makeupDb} dB`);
  if (f.deess) o.push(`de-esser at ${Math.round(f.deess.freqHz)} Hz, up to ${f.deess.maxReductionDb} dB`);
  if (f.pan) o.push(`pan ${f.pan < 0 ? 'left' : 'right'} ${Math.round(Math.abs(f.pan) * 100)}%`);
  return o;
}

// ---------------------------------------------------------------- pure DSP

export const dbToGain = (db) => 10 ** (db / 20);
export const gainToDb = (g) => 20 * Math.log10(Math.max(g, 1e-9));
const rmsDb = (x, from = 0, to = x.length) => { let s = 0; for (let i = from; i < to; i++) s += x[i] * x[i]; return gainToDb(Math.sqrt(s / Math.max(1, to - from))); };

/** Centre (L+R)/2 and sides (L-R)/2 of a stereo pair. */
export function midSide(L, R) {
  const m = new Float32Array(L.length), s = new Float32Array(L.length);
  for (let i = 0; i < L.length; i++) { m[i] = (L[i] + R[i]) / 2; s[i] = (L[i] - R[i]) / 2; }
  return { mid: m, side: s };
}
/** L = mid + side, R = mid - side. */
export function fromMidSide(mid, side) {
  const L = new Float32Array(mid.length), R = new Float32Array(mid.length);
  for (let i = 0; i < mid.length; i++) { L[i] = mid[i] + side[i]; R[i] = mid[i] - side[i]; }
  return { L, R };
}

/**
 * How well mid/side separation can work on this stereo pair, and how much each part carries. `centreDb` / `sidesDb` are RMS levels of the two
 * parts; `correlation` is the L/R correlation (1 = identical channels, a mono file, nothing to separate). Quality:
 *   high: the sides carry at least 6 dB and the centre at least 6 dB, so each can be told apart;
 *   low: one of them is nearly empty (a mono recording, or a pure side signal), so the split cannot separate sources;
 *   medium: in between.
 */
export function separationReport(L, R) {
  const { mid, side } = midSide(L, R);
  const centreDb = rmsDb(mid), sidesDb = rmsDb(side);
  let sl = 0, sr = 0, slr = 0;
  for (let i = 0; i < L.length; i++) { sl += L[i] * L[i]; sr += R[i] * R[i]; slr += L[i] * R[i]; }
  const correlation = sl > 0 && sr > 0 ? slr / Math.sqrt(sl * sr) : 1;
  const weakest = Math.min(centreDb, sidesDb);
  const strongest = Math.max(centreDb, sidesDb);
  const quality = weakest > -60 && strongest - weakest < 24 ? (strongest - weakest < 12 ? 'high' : 'medium') : 'low';
  const r1 = (v) => Math.round(v * 10) / 10;
  return {
    centreDb: r1(centreDb), sidesDb: r1(sidesDb), correlation: Math.round(correlation * 1000) / 1000, quality,
    note: quality === 'low' ? 'One part is nearly empty, so the voice and the music are not on separate sides of the stereo image; the separation is weak.'
      : quality === 'medium' ? 'The centre and the sides differ clearly in level, so a rough separation is possible.' : 'Both the centre and the sides carry sound, so the separation is meaningful. It is still arithmetic, not a trained separator: a voice panned off centre will leak.',
  };
}

/** Linear balance: the louder side keeps full level, the other side is reduced as pan moves away from centre. */
export function applyPan(L, R, pan) {
  if (!pan) return { L, R };
  const gl = pan > 0 ? Math.cos(pan * Math.PI / 2) : 1, gr = pan < 0 ? Math.cos(-pan * Math.PI / 2) : 1;
  const oL = new Float32Array(L.length), oR = new Float32Array(R.length);
  for (let i = 0; i < L.length; i++) { oL[i] = L[i] * gl; oR[i] = R[i] * gr; }
  return { L: oL, R: oR };
}

/** RBJ biquad coefficients (low-pass / high-pass), direct form I. */
function biquad(type, f, q, rate) {
  const w0 = 2 * Math.PI * (f / rate), cos = Math.cos(w0), alpha = Math.sin(w0) / (2 * q), a0 = 1 + alpha;
  const hp = type === 'highpass';
  const b0 = (hp ? (1 + cos) : (1 - cos)) / 2, b1 = hp ? -(1 + cos) : (1 - cos);
  return { b0: b0 / a0, b1: b1 / a0, b2: b0 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}
function runBiquad(x, c) {
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
}

/**
 * De-esser: the sibilance band (high-pass at `freqHz`) is split off, its level is followed, and only that band is turned down when it passes
 * `thresholdDb`; the rest of the signal is untouched (rest = signal - band, so with no reduction the output equals the input exactly).
 * Returns the new channel and the largest reduction applied (dB).
 */
export function deEss(x, rate, { freqHz = 6500, thresholdDb = -32, maxReductionDb = 8 } = {}) {
  // low + band == x exactly. The band is a zero-phase (forward and backward) high-pass, so a low sound leaves almost nothing in it
  // and with no reduction the sound is untouched.
  const hp = biquad('highpass', freqHz, 0.707, rate);
  const fwd = runBiquad(x, hp);
  const back = runBiquad(Float32Array.from(fwd).reverse(), hp);
  const band = back.reverse();
  const low = Float32Array.from(x, (v, i) => v - band[i]);
  const floor = dbToGain(-maxReductionDb), thr = dbToGain(thresholdDb);
  const atk = 1 - Math.exp(-1 / (0.001 * rate)), rel = 1 - Math.exp(-1 / (0.04 * rate));
  const out = new Float32Array(x.length); let env = 0, minG = 1;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(band[i]);
    env += (a > env ? atk : rel) * (a - env);
    const g = env > thr ? Math.max(floor, thr / env) : 1;
    if (g < minG) minG = g;
    out[i] = low[i] + band[i] * g;
  }
  return { channel: out, maxReductionDb: Math.round(-gainToDb(minG) * 10) / 10 };
}

/**
 * Silences to cut. Works on 10 ms windows of the louder channel. A silent run at least `minSilenceSec` long is shortened so only `keepSec`
 * of it remains on each side of the neighbouring sound (at the start and end of the file only the side next to speech is kept).
 * Returns the stretches to keep, in samples, and how many seconds are removed.
 */
export function planSilenceCuts(L, R, rate, { thresholdDb = -45, minSilenceSec = 0.4, keepSec = 0.12 } = {}) {
  const win = Math.max(1, Math.round(rate * 0.01)), n = L.length, count = Math.ceil(n / win), thr = dbToGain(thresholdDb);
  const silent = new Array(count).fill(false);
  for (let w = 0; w < count; w++) {
    let s = 0; const a = w * win, b = Math.min(n, a + win);
    for (let i = a; i < b; i++) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); s += v * v; }
    silent[w] = Math.sqrt(s / Math.max(1, b - a)) < thr;
  }
  const cuts = []; // sample ranges removed
  let w = 0;
  while (w < count) {
    if (!silent[w]) { w++; continue; }
    let e = w; while (e < count && silent[e]) e++;
    const a = w * win, b = Math.min(n, e * win);
    const atStart = w === 0, atEnd = e >= count;
    if (!(atStart && atEnd) && (b - a) / rate >= minSilenceSec) {
      const keep = Math.round(keepSec * rate);
      const from = atStart ? a : a + keep, to = atEnd ? b : b - keep;
      if (to - from > 0) cuts.push([from, to]);
    }
    w = e;
  }
  const keepRanges = []; let at = 0;
  for (const [a, b] of cuts) { if (a > at) keepRanges.push([at, a]); at = b; }
  if (at < n) keepRanges.push([at, n]);
  const removedSec = cuts.reduce((s, [a, b]) => s + (b - a), 0) / rate;
  return { keep: keepRanges.length ? keepRanges : [[0, n]], removedSec: Math.round(removedSec * 1000) / 1000, cuts: cuts.map(([a, b]) => [a / rate, b / rate]) };
}
export function applyKeep(channels, keep) {
  const total = keep.reduce((s, [a, b]) => s + (b - a), 0);
  return channels.map((ch) => { const o = new Float32Array(total); let p = 0; for (const [a, b] of keep) { o.set(ch.subarray(a, b), p); p += b - a; } return o; });
}
/** Maps a time (seconds) of the source to the time in the shortened file. */
export function makeTimeMap(keep, rate) {
  const spans = []; let out = 0;
  for (const [a, b] of keep) { spans.push({ a: a / rate, b: b / rate, o: out / rate }); out += (b - a); }
  return (t) => {
    for (const s of spans) { if (t <= s.b) return Math.max(0, t < s.a ? s.o : s.o + (t - s.a)); }
    const last = spans[spans.length - 1]; return last ? last.o + (last.b - last.a) : t;
  };
}

// ---------------------------------------------------------------- browser: render to a WAV

const RATE = 48000;
const MAX_SECONDS = 15 * 60;

async function decodeStereo(url) {
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!Ctx) throw new Error('This browser cannot process audio here.');
  const bytes = await (await fetch(url)).arrayBuffer();
  let buf;
  try { buf = await new Ctx(2, 1, RATE).decodeAudioData(bytes); } catch { throw new Error('That file could not be decoded as audio.'); }
  if (buf.duration > MAX_SECONDS) throw new Error(`This clip is ${Math.round(buf.duration / 60)} min long; sound shaping handles up to ${MAX_SECONDS / 60} min.`);
  const L = new Float32Array(buf.getChannelData(0));
  const R = new Float32Array(buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0));
  return { L, R, sampleRate: buf.sampleRate };
}

/**
 * Linked-stereo feed-forward compressor with a 6 dB soft knee. Unlike the browser's built-in node it adds no hidden
 * make-up gain: the only gain added is the make-up value the person chose.
 */
export function compress(L, R, rate, { thresholdDb, ratio, makeupDb = 0 }, attackSec = 0.005, releaseSec = 0.12) {
  const n = L.length, oL = new Float32Array(n), oR = new Float32Array(n);
  const ca = Math.exp(-1 / (attackSec * rate)), cr = Math.exp(-1 / (releaseSec * rate));
  const knee = 6, makeup = dbToGain(makeupDb);
  let env = 0;
  for (let i = 0; i < n; i++) {
    const x = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    env = x > env ? ca * env + (1 - ca) * x : cr * env + (1 - cr) * x;
    const lvl = 20 * Math.log10(Math.max(env, 1e-9));
    const over = lvl - thresholdDb;
    let red = 0;
    if (2 * over < -knee) red = 0;
    else if (2 * Math.abs(over) <= knee) red = (1 - 1 / ratio) * ((over + knee / 2) ** 2) / (2 * knee);
    else red = (1 - 1 / ratio) * over;
    const g = dbToGain(-red) * makeup;
    oL[i] = L[i] * g; oR[i] = R[i] * g;
  }
  return { L: oL, R: oR };
}

async function filterStage(L, R, rate, f) {
  const hasNodes = f.highpassHz || f.lowpassHz || f.eq;
  if (!hasNodes) return { L, R };
  const Ctx = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const ctx = new Ctx(2, L.length, rate);
  const buffer = ctx.createBuffer(2, L.length, rate);
  buffer.copyToChannel(L, 0); buffer.copyToChannel(R, 1);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  let tail = src;
  const add = (type, freq, gain, q) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = freq; if (gain !== undefined) b.gain.value = gain; if (q !== undefined) b.Q.value = q; tail.connect(b); tail = b; };
  if (f.highpassHz) add('highpass', f.highpassHz, undefined, Math.SQRT1_2);
  if (f.lowpassHz) add('lowpass', f.lowpassHz, undefined, Math.SQRT1_2);
  if (f.eq) { if (f.eq.lowDb) add('lowshelf', 150, f.eq.lowDb); if (f.eq.midDb) add('peaking', 1000, f.eq.midDb, 0.9); if (f.eq.highDb) add('highshelf', 6000, f.eq.highDb); }
  tail.connect(ctx.destination); src.start(0);
  const out = await ctx.startRendering();
  return { L: new Float32Array(out.getChannelData(0)), R: new Float32Array(out.getChannelData(1)) };
}

/**
 * Renders the shaped sound.
 * @param {string} url the file to shape
 * @param {object} fxIn effect settings (see normalizeFx)
 * @param {{ signal?: AbortSignal, onProgress?: (f: number) => void }} [opts]
 * @returns {Promise<{ blob: Blob, durationSec: number, sourceSec: number, map: (t: number) => number, removedSec: number, notes: string[], separation?: object, maxDeEssDb?: number }>}
 */
export async function bakeTrackFx(url, fxIn, { signal, onProgress } = {}) {
  const f = normalizeFx(fxIn);
  if (!f) throw new Error('No sound shaping is switched on.');
  const stop = () => { if (signal?.aborted) throw Object.assign(new Error('Stopped.'), { name: 'AbortError' }); };
  const src = await decodeStereo(url);
  stop();
  const rate = src.sampleRate;
  let L = src.L, R = src.R;
  const notes = [];
  const res = { sourceSec: L.length / rate, removedSec: 0, map: (t) => t };
  if (f.isolate || f.cleanVoice) res.separation = separationReport(L, R);
  if (f.isolate) {
    const { mid } = midSide(L, R);
    if (f.isolate === 'voice') { L = mid; R = Float32Array.from(mid); }
    else { L = Float32Array.from(L, (v, i) => v - mid[i]); R = Float32Array.from(R, (v, i) => v - mid[i]); }
    notes.push(f.isolate === 'voice' ? 'Kept the centre of the stereo mix.' : 'Removed the centre of the stereo mix.');
  }
  if (f.cleanVoice) {
    const { denoiseMono48k } = await import('./noiseReduce.js');
    const { mid, side } = midSide(L, R);
    // RNNoise needs 48 kHz; the decode is already 48 kHz
    const cleaned = await denoiseMono48k(mid, { onProgress: (p) => onProgress?.(p * 0.5), signal });
    ({ L, R } = fromMidSide(cleaned, side));
    notes.push('Noise was removed from the centre only; the sides were not touched.');
  }
  stop();
  if (f.trimSilence) {
    const plan = planSilenceCuts(L, R, rate, f.trimSilence);
    [L, R] = applyKeep([L, R], plan.keep);
    res.removedSec = plan.removedSec; res.map = makeTimeMap(plan.keep, rate); res.cuts = plan.cuts;
    notes.push(plan.removedSec > 0 ? `Removed ${plan.removedSec.toFixed(2)} s of silence.` : 'No silence long enough to remove was found.');
  }
  ({ L, R } = await filterStage(L, R, rate, f));
  stop();
  if (f.compressor) ({ L, R } = compress(L, R, rate, f.compressor));
  if (f.deess) {
    const a = deEss(L, rate, f.deess), b = deEss(R, rate, f.deess);
    L = a.channel; R = b.channel; res.maxDeEssDb = Math.max(a.maxReductionDb, b.maxReductionDb);
    notes.push(`De-esser turned the sibilance down by up to ${res.maxDeEssDb} dB.`);
  }
  if (f.pan) ({ L, R } = applyPan(L, R, f.pan));
  onProgress?.(1);
  return { ...res, blob: encodeWav16Multi([L, R], rate), durationSec: L.length / rate, notes };
}
