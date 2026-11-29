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
 * @param {object} [deps]  (tests) { audio:{decodeAudioAt,findSilences}, runVad(pcm, signal) }
 */
export async function detectPauses(src, { thresholdDb = -40, minSec = 0.5, signal, deps = {} } = {}) {
  const audio = deps.audio || await import('../editor/ml/audio.js');
  const pcm = await audio.decodeAudioAt(src, { sampleRate: SAMPLE_RATE, signal });
  if (signal?.aborted) throw abortError();
  const duration = pcm.length / SAMPLE_RATE;
  const byLevel = () => audio.findSilences(pcm, SAMPLE_RATE, { thresholdDb, minSec });
  if (!duration) return { silences: [], method: 'level', note: 'this video has no sound' };

  let vad = null;
  let why = '';
  try {
    vad = await (deps.runVad || defaultRunVad)(pcm, signal);
  } catch (err) {
    if (err?.name === 'AbortError' || signal?.aborted) throw abortError();
    why = 'the voice model could not be loaded';
  }
  why = why || untrustedReason(vad, duration);
  if (why) return { silences: byLevel(), method: 'level', note: why };
  return { silences: pausesBetweenSpeech(vad.speechSpans, duration), method: 'voice', note: '' };
}
