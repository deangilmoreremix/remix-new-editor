/**
 * Forced alignment of a KNOWN script to speech audio with a CTC acoustic model (wav2vec2 family), in the browser.
 *
 * The model never writes text here: it only says, frame by frame (20 ms), how likely each letter is. A Viterbi pass then finds the
 * single best path that spells exactly the script, so every script word gets a start, an end and a confidence (how sure the model was
 * of that word's letters). That is "forced" timing: more precise than recognising the audio and matching words, and it works for
 * any language that has a letter-level CTC checkpoint. It cannot tell whether the audio really says the script: a low confidence is
 * the signal for that, and words whose letters the model has no symbol for (digits, symbols) are reported as unaligned, not guessed.
 *
 * Models are per language, permissively licensed (Apache-2.0), run through onnxruntime-web, and only downloaded after the person
 * agrees to the size. MMS forced-aligner checkpoints are CC-BY-NC-4.0 and are deliberately not used.
 *
 * Pure functions only (no DOM, no ORT import) so they run the same in Node tests and in the worker.
 */

/** Pinned checkpoints. `sha256` is the Hugging Face LFS hash of the file, checked before the model is used. `tested` = a real run is in the evidence. */
export const CTC_MODELS = {
  en: {
    id: 'wav2vec2-base-960h', label: 'English letter model (wav2vec2 base, 8-bit)', repo: 'Xenova/wav2vec2-base-960h', revision: 'a19f851b3d42865797e410752b4c570c871e4825',
    file: 'onnx/model_quantized.onnx', bytes: 95286046, sha256: 'cd5040c147381580ed73258143dd8e0c28e800a09e74ee42ee2b3e8cb4d760a3', sizeMB: 91, license: 'Apache-2.0 (facebook/wav2vec2-base-960h)', languages: ['en'], tested: true,
  },
  es: {
    id: 'wav2vec2-large-xlsr-53-spanish', label: 'Spanish letter model (XLSR-53, 8-bit)', repo: 'XDcobra/wav2vec2-large-xlsr-53-spanish-ONNX', revision: 'ce8c6ded2261a6dd5b902cbbcd46d330f7e92c37',
    file: 'onnx/model_int8.onnx', bytes: 355016210, sha256: '1eb8a34dd7373b48b57c924db5c5a54c3bbf58f5cc8e9cf2631820e01e393244', sizeMB: 339, license: 'Apache-2.0 (jonatasgrosman/wav2vec2-large-xlsr-53-spanish)', languages: ['es'], tested: true,
  },
};

const base = (l) => String(l || 'en').toLowerCase().split(/[-_]/)[0];
/** The checkpoint for a language, or null (then the registry falls back to Whisper or an estimate). */
export const ctcModelFor = (language) => CTC_MODELS[base(language)] ?? null;
export const ctcLanguages = () => Object.keys(CTC_MODELS);
export const ctcCacheName = (m) => `ctc-align-${m.revision.slice(0, 12)}`;
export const ctcFileUrl = (m, name) => `https://huggingface.co/${m.repo}/resolve/${m.revision}/${name}`;

export const FRAME_RATE_NOTE = 'wav2vec2 gives one prediction every 20 ms, so word times are accurate to about +/- 20 ms before the model\'s own bias.';
export const MAX_ALIGN_SECONDS = 90;

/** Zero mean, unit variance, as the model was trained (do_normalize: true). */
export function normalizeInput(samples) {
  const n = samples.length;
  let mean = 0; for (let i = 0; i < n; i++) mean += samples[i]; mean /= n || 1;
  let v = 0; for (let i = 0; i < n; i++) { const d = samples[i] - mean; v += d * d; }
  const inv = 1 / Math.sqrt(v / (n || 1) + 1e-7);
  const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = (samples[i] - mean) * inv;
  return out;
}

/** Row-wise log-softmax of logits [T x V]. */
export function logSoftmax(logits, T, V) {
  const out = new Float32Array(T * V);
  for (let t = 0; t < T; t++) {
    let mx = -Infinity; for (let k = 0; k < V; k++) mx = Math.max(mx, logits[t * V + k]);
    let sum = 0; for (let k = 0; k < V; k++) sum += Math.exp(logits[t * V + k] - mx);
    const ls = Math.log(sum) + mx;
    for (let k = 0; k < V; k++) out[t * V + k] = logits[t * V + k] - ls;
  }
  return out;
}

/**
 * Script words -> letter ids. Returns tokens (with the word delimiter between words) and, for every word, the index range of its letters.
 * A word none of whose letters the model knows (a number, a symbol) is `unsupported`: it takes no letters and is interpolated later.
 */
export function tokenizeScript(words, vocab) {
  const hasLower = Object.keys(vocab).some((k) => k.length === 1 && k !== k.toUpperCase());
  const delim = vocab['|'] !== undefined ? vocab['|'] : null;
  const tokens = []; const spans = [];
  for (const w of words) {
    let s = String(w).normalize('NFC');
    s = hasLower ? s.toLowerCase() : s.toUpperCase();
    const ids = [];
    for (const ch of s) {
      let id = vocab[ch];
      if (id === undefined) { const plain = ch.normalize('NFD').replace(/\p{M}/gu, ''); id = plain !== ch ? vocab[plain] : undefined; }
      if (id !== undefined && ch !== '|') ids.push(id);
    }
    if (!ids.length) { spans.push({ from: -1, to: -1, unsupported: true }); continue; }
    if (tokens.length && delim !== null) tokens.push(delim);
    spans.push({ from: tokens.length, to: tokens.length + ids.length, unsupported: false });
    for (const id of ids) tokens.push(id);
  }
  return { tokens, spans };
}

/**
 * CTC Viterbi: the best path through [blank, t1, blank, t2, ..., tN, blank] over T frames.
 * @returns {{ frames: Array<{ first: number, last: number, prob: number }> , logScore: number } | null} per token: first and last frame it holds and the mean probability on those frames; null when T is too short for the script
 */
export function ctcViterbi(logProbs, T, V, tokens, blank = 0) {
  const N = tokens.length; const S = 2 * N + 1;
  if (!N) return { frames: [], logScore: 0 };
  // a repeated letter needs a blank between its two copies, which the extended sequence already guarantees; the path still needs T >= N + repeats
  let need = N; for (let i = 1; i < N; i++) if (tokens[i] === tokens[i - 1]) need++;
  if (T < need) return null;
  const lab = (s) => (s % 2 === 0 ? blank : tokens[(s - 1) >> 1]);
  const NEG = -1e30;
  let prev = new Float32Array(S).fill(NEG), cur = new Float32Array(S);
  const back = new Uint8Array(T * S);
  prev[0] = logProbs[blank]; if (S > 1) prev[1] = logProbs[tokens[0]];
  for (let t = 1; t < T; t++) {
    const row = t * V;
    for (let s = 0; s < S; s++) {
      let best = prev[s], from = 0;
      if (s >= 1 && prev[s - 1] > best) { best = prev[s - 1]; from = 1; }
      if (s >= 2 && lab(s) !== blank && lab(s) !== lab(s - 2) && prev[s - 2] > best) { best = prev[s - 2]; from = 2; }
      cur[s] = best + logProbs[row + lab(s)];
      back[t * S + s] = from;
    }
    const tmp = prev; prev = cur; cur = tmp;
  }
  // end in the last blank or the last letter
  let s = S - 1; let logScore = prev[S - 1];
  if (S > 1 && prev[S - 2] > logScore) { s = S - 2; logScore = prev[S - 2]; }
  if (logScore <= NEG / 2) return null;
  const path = new Int32Array(T);
  for (let t = T - 1; t >= 0; t--) { path[t] = s; s -= back[t * S + s]; }
  const frames = Array.from({ length: N }, () => ({ first: -1, last: -1, prob: 0, n: 0 }));
  for (let t = 0; t < T; t++) {
    const st = path[t]; if (st % 2 === 0) continue;
    const f = frames[(st - 1) >> 1];
    if (f.first < 0) f.first = t;
    f.last = t; f.prob += Math.exp(logProbs[t * V + tokens[(st - 1) >> 1]]); f.n++;
  }
  return { frames: frames.map((f) => ({ first: f.first, last: f.last, prob: f.n ? f.prob / f.n : 0 })), logScore };
}

/**
 * Letters -> words with seconds. `secPerFrame` = audio seconds / T. Words with no letter the model knows are interpolated between their
 * neighbours and carry confidence 0 and `aligned: false`.
 */
export function wordsFromFrames(words, spans, frames, secPerFrame, durationSec) {
  const out = words.map((word, i) => {
    const sp = spans[i];
    if (sp.unsupported) return { word, startSec: NaN, endSec: NaN, confidence: 0, aligned: false };
    const f = frames.slice(sp.from, sp.to);
    const first = f[0].first, last = f[f.length - 1].last;
    const conf = f.reduce((a, x) => a + x.prob, 0) / f.length;
    return { word, startSec: first * secPerFrame, endSec: Math.min(durationSec, (last + 1) * secPerFrame), confidence: Number(conf.toFixed(3)), aligned: true };
  });
  for (let k = 0; k < out.length; k++) {
    if (!Number.isNaN(out[k].startSec)) continue;
    let r = k; while (r < out.length && Number.isNaN(out[r].startSec)) r++;
    const from = k > 0 ? out[k - 1].endSec : 0, to = r < out.length ? out[r].startSec : durationSec;
    const step = (Math.max(from, to) - from) / (r - k);
    for (let q = k; q < r; q++) { out[q].startSec = from + step * (q - k); out[q].endSec = from + step * (q - k + 1); }
    k = r - 1;
  }
  return out;
}

/**
 * The whole alignment, given a function that runs the model.
 * @param {{ script: string, language: string, samples: Float32Array, sampleRate: number, vocab: Record<string, number>, runModel: (input: Float32Array) => Promise<{ logits: Float32Array, T: number, V: number }>, segmentWords?: (script: string, language: string) => string[], blank?: number }} i
 */
export async function forcedAlign({ script, language = 'en', samples, sampleRate, vocab, runModel, segmentWords, blank }) {
  const words = (segmentWords ?? defaultWords)(script, language);
  const dur = samples.length / sampleRate;
  const notes = [];
  if (!words.length) return { source: 'estimated', words: [], confidence: 0, aligned: 0, total: 0, notes: ['The script has no words.'] };
  if (dur > MAX_ALIGN_SECONDS) return { source: 'estimated', words: [], confidence: 0, aligned: 0, total: words.length, notes: [`The audio is longer than ${MAX_ALIGN_SECONDS} s; forced alignment was not run.`] };
  const { tokens, spans } = tokenizeScript(words, vocab);
  if (!tokens.length) return { source: 'estimated', words: [], confidence: 0, aligned: 0, total: words.length, notes: ['None of the script letters are known to the alignment model.'] };
  const x = samples.length && sampleRate !== 16000 ? resample16k(samples, sampleRate) : samples;
  const { logits, T, V } = await runModel(normalizeInput(x));
  const lp = logSoftmax(logits, T, V);
  const blk = blank ?? vocab['<pad>'] ?? 0;
  const res = ctcViterbi(lp, T, V, tokens, blk);
  if (!res) return { source: 'estimated', words: [], confidence: 0, aligned: 0, total: words.length, notes: ['The audio is too short for this script, so it could not be aligned.'] };
  const out = wordsFromFrames(words, spans, res.frames, (x.length / 16000) / T, x.length / 16000);
  const aligned = out.filter((w) => w.aligned);
  const confidence = aligned.length ? aligned.reduce((a, w) => a + w.confidence, 0) / aligned.length : 0;
  const unsupported = out.length - aligned.length;
  if (unsupported) notes.push(`${unsupported} word${unsupported > 1 ? 's' : ''} (numbers or symbols) have no letters the model knows; their times are interpolated, not measured.`);
  const low = aligned.filter((w) => w.confidence < 0.5).length;
  if (low) notes.push(`${low} word${low > 1 ? 's' : ''} below 50% confidence: the audio may not say the script there.`);
  return { source: 'forced', words: out, confidence: Number(confidence.toFixed(3)), aligned: aligned.length, total: out.length, framesPerSecond: T / (x.length / 16000), notes };
}

const defaultWords = (s) => {
  const S = globalThis.Intl?.Segmenter;
  if (S) return [...new S(undefined, { granularity: 'word' }).segment(String(s))].filter((x) => x.isWordLike).map((x) => x.segment);
  return String(s).split(/\s+/).filter(Boolean);
};

function resample16k(samples, sr) {
  const ratio = sr / 16000; const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = i * ratio, b = Math.min(samples.length, (i + 1) * ratio); let sum = 0, n = 0;
    if (ratio > 1) { for (let k = Math.floor(a); k < Math.ceil(b); k++) { sum += samples[k]; n++; } out[i] = n ? sum / n : 0; } else { const k = Math.floor(a), f = a - k; out[i] = samples[k] * (1 - f) + (samples[k + 1] ?? samples[k]) * f; }
  }
  return out;
}

/** How far apart two word timings of the same words are (seconds). Words are compared by position when the counts match, else by normalised text in order. */
export function compareWordTimings(a, b) {
  const norm = (w) => String(w).toLowerCase().normalize('NFKD').replace(/[\p{M}\p{P}\p{S}\s]+/gu, '');
  const pairs = [];
  if (a.length === b.length) a.forEach((x, i) => pairs.push([x, b[i]]));
  else { let j = 0; for (const x of a) { while (j < b.length && norm(b[j].word) !== norm(x.word)) j++; if (j < b.length) pairs.push([x, b[j++]]); } }
  const ds = pairs.map(([x, y]) => Math.abs(x.startSec - y.startSec)); const de = pairs.map(([x, y]) => Math.abs(x.endSec - y.endSec));
  const stat = (d) => ({ mean: d.length ? Number((d.reduce((p, c) => p + c, 0) / d.length).toFixed(3)) : null, max: d.length ? Number(Math.max(...d).toFixed(3)) : null, median: d.length ? Number([...d].sort((p, q) => p - q)[d.length >> 1].toFixed(3)) : null });
  return { pairs: pairs.length, start: stat(ds), end: stat(de) };
}

/**
 * A hand edit of one word's time. The label of the timing is kept (a forced timing stays forced), the word is marked `edited` and the clip
 * counts how many words were adjusted. An estimated timing never becomes verified by being edited.
 */
export function editWordTiming(timing, index, { startSec, endSec }) {
  if (!timing?.words?.[index]) return timing;
  const w = timing.words[index];
  const s = Number.isFinite(startSec) ? Math.max(0, startSec) : w.startSec;
  const e = Number.isFinite(endSec) ? Math.max(s, endSec) : Math.max(s, w.endSec);
  if (s === w.startSec && e === w.endSec) return timing;
  const words = timing.words.map((x, i) => (i === index ? { ...x, startSec: Number(s.toFixed(3)), endSec: Number(e.toFixed(3)), edited: true } : x));
  const captions = timing.captions ? rebuildCaptions(timing.captions, words) : timing.captions;
  return { ...timing, words, captions, edited: words.filter((x) => x.edited).length };
}
function rebuildCaptions(captions, words) {
  // captions are word groups: keep their text, re-read start and end from the words that make them up
  let k = 0;
  return captions.map((c) => { const n = c.text.split(/\s+/).filter(Boolean).length; const ws = words.slice(k, k + n); k += n; return ws.length ? { ...c, startSec: ws[0].startSec, endSec: ws[ws.length - 1].endSec } : c; });
}
