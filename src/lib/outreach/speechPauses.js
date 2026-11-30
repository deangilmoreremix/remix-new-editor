// src/lib/outreach/speechPauses.js
//
// Pauses found by listening for a voice, not just for quiet (requirement 3, local voice-activity detection).
// A loudness check calls a noisy room "never silent" and soft speech "silent". The Silero voice model, run
// in the browser (ONNX, no network after the page loads, MIT licensed), says where someone is actually talking,
// so a pause is the gap between speech.
//
// Never worse than before: when the model is missing, fails, or hears too little speech to trust, this falls
// back to the loudness check and says which one was used.

/** The model must be at least this sure, on average, where it hears speech (same bar as the OpenChatCut wrapper). */
export const MIN_CONFIDENCE = 0.65;
/** Speech shorter than this share of the video (or under MIN_SPEECH_SEC) is not enough to call the rest "pauses". */
export const MIN_SPEECH_SHARE = 0.05;
export const MIN_SPEECH_SEC = 1;
/** Gaps shorter than this are breathing, not pauses. */
export const MIN_GAP_SEC = 0.2;
export const THRESHOLD = 0.5;
const SAMPLE_RATE = 16000;

const round = (v) => Math.round(v * 1000) / 1000;
const abortError = () => Object.assign(new Error('Stopped'), { name: 'AbortError' });

/**
 * The gaps between speech: [{ start, end }] in seconds, including before the first and after the last words.
 * @param {{ startMs:number, endMs:number }[]} spans  speech, any order, may overlap
 * @param {number} durationSec
 */
export function pausesBetweenSpeech(spans = [], durationSec, { minGap = MIN_GAP_SEC } = {}) {
  const total = Number(durationSec);
  if (!(total > 0)) return [];
  const speech = (spans || [])
    .map((s) => ({ start: Math.max(0, Number(s?.startMs) / 1000), end: Math.min(total, Number(s?.endMs) / 1000) }))
    .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
    .sort((a, b) => a.start - b.start);
  const gaps = [];
  let cursor = 0;
  for (const s of speech) {
    if (s.start - cursor >= minGap) gaps.push({ start: round(cursor), end: round(s.start) });
    cursor = Math.max(cursor, s.end);
  }
  if (total - cursor >= minGap) gaps.push({ start: round(cursor), end: round(total) });
  return gaps;
}

/** Total seconds of speech in the spans (overlaps counted once). */
export function speechSeconds(spans = []) {
  let sum = 0;
  let cursor = -Infinity;
  for (const s of [...spans].sort((a, b) => a.startMs - b.startMs)) {
    const from = Math.max(s.startMs, cursor);
    if (s.endMs > from) sum += s.endMs - from;
    cursor = Math.max(cursor, s.endMs);
  }
  return sum / 1000;
}

/** Whether the model's answer is good enough to trust. Returns '' when it is, otherwise the reason. */
export function untrustedReason(vad, durationSec) {
  if (!vad || !Array.isArray(vad.speechSpans)) return 'the voice model gave no answer';
  if (!vad.speechSpans.length) return 'no speech was heard';
  if (!(vad.confidence >= MIN_CONFIDENCE)) return 'the voice model was not sure enough';
  const speech = speechSeconds(vad.speechSpans);
  if (speech < MIN_SPEECH_SEC || speech < durationSec * MIN_SPEECH_SHARE) return 'too little speech was heard';
  return '';
}

/** The default model runner: Silero VAD through onnxruntime-web, loaded only when this runs. */
async function defaultRunVad(pcm, signal) {
  const m = await import('../../openchatcut/audio/silero-vad');
  return m.runSileroVad(pcm, SAMPLE_RATE, THRESHOLD, signal);
}

/**
 * Pauses in a video's sound.
 * @returns {Promise<{ silences:{start:number,end:number}[], method:'voice'|'level', note:string }>}
 *   method 'voice': gaps between speech. method 'level': the loudness check (note says why).
 * The voice model is downloaded the first time (about 16 MB), which can stall on a slow or blocked network, and the model's
 * loading cannot be cancelled from inside. So the run is raced against the Stop signal (Stop answers at once) and against a
 * time limit (45 s plus 0.05 s per second of audio, so a long recording still has time to be analysed); a run that takes too
 * long falls back to the loudness check with a note. The download itself carries on in the background and is reused next time.
 * @param {number} [timeoutMs]  override the time limit (tests)
 * @param {object} [deps]  (tests) { audio:{decodeAudioAt,findSilences}, runVad(pcm, signal) }
 */
export async function detectPauses(src, { thresholdDb = -40, minSec = 0.5, signal, timeoutMs, deps = {} } = {}) {
  const audio = deps.audio || await import('../editor/ml/audio.js');
  const pcm = await audio.decodeAudioAt(src, { sampleRate: SAMPLE_RATE, signal });
  if (signal?.aborted) throw abortError();
  const duration = pcm.length / SAMPLE_RATE;
  const byLevel = () => audio.findSilences(pcm, SAMPLE_RATE, { thresholdDb, minSec });
  if (!duration) return { silences: [], method: 'level', note: 'this video has no sound' };

  let vad = null;
  let why = '';
  const run = new AbortController(); // what the model run sees: stopped by the user's Stop or by the time limit
  const stopRun = () => run.abort();
  signal?.addEventListener('abort', stopRun, { once: true });
  let timer;
  const gate = new Promise((_, reject) => {
    timer = setTimeout(() => { run.abort(); reject(Object.assign(new Error('voice model timed out'), { name: 'VadTimeout' })); }, timeoutMs ?? 45_000 + duration * 50);
    signal?.addEventListener('abort', () => reject(abortError()), { once: true });
  });
  gate.catch(() => {}); // a late rejection after the race is settled is not an error
  try {
    const modelRun = Promise.resolve().then(() => (deps.runVad || defaultRunVad)(pcm, run.signal));
    modelRun.catch(() => {}); // same: the run may fail after we gave up on it
    vad = await Promise.race([modelRun, gate]);
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw abortError();
    why = err?.name === 'VadTimeout' ? 'the voice model took too long to load' : 'the voice model could not be loaded';
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stopRun);
  }
  why = why || untrustedReason(vad, duration);
  if (why) return { silences: byLevel(), method: 'level', note: why };
  return { silences: pausesBetweenSpeech(vad.speechSpans, duration), method: 'voice', note: '' };
}
