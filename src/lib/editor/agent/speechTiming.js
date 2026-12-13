/**
 * Timing for a generated narration line, stored on the clip (`clip.tts.timing`) so captions and visual cues read the
 * same numbers in preview and export.
 *
 * Source, strongest first: `transcribed` (the speech recogniser already cached in this browser heard the audio) or
 * `estimated` (words spread over the speech by length: low confidence, flagged for review). It never downloads a
 * recogniser by itself, and never labels estimated timing as verified.
 */
import { alignNarration, captionCues } from '../../../features/personalization/shared/personalization/localAI/alignment/alignNarration';

async function decode(url) {
  const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!Ctx) throw new Error('This browser cannot decode audio.');
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    return { samples: buf.getChannelData(0), sampleRate: buf.sampleRate };
  } finally { ctx.close?.(); }
}

/** A transcriber over the cached Whisper model, or undefined when it is not already downloaded. */
async function cachedTranscriber(url, signal) {
  const engine = await import('../../../features/personalization/shared/personalization/localAI/engine');
  if (!(await engine.isModelCached('whisper'))) return undefined;
  return async (_s, _sr, language) => {
    const { captions } = await engine.transcribeVideo(url, { language, signal });
    return captions.map((c) => ({ word: c.text, startSec: c.startMs / 1000, endSec: c.endMs / 1000 }));
  };
}

/**
 * @param {{ url: string, script: string, language?: string, signal?: AbortSignal, decodeAudio?: Function, transcriber?: Function }} i
 * @returns {Promise<object|null>} compact timing, or null when it could not be computed (the clip is still added)
 */
export async function buildTtsTiming({ url, script, language = 'en', signal, decodeAudio = decode, transcriber }) {
  try {
    const { samples, sampleRate } = await decodeAudio(url);
    const transcribe = transcriber ?? (await cachedTranscriber(url, signal).catch(() => undefined));
    const a = await alignNarration({ script, language, samples, sampleRate, transcribe });
    return {
      source: a.source,
      confidence: Number(a.confidence.toFixed(2)),
      verified: a.source !== 'estimated',
      speechStartSec: Number(a.speechStartSec.toFixed(3)),
      speechEndSec: Number(a.speechEndSec.toFixed(3)),
      words: a.words.map((w) => ({ word: w.word, startSec: Number(w.startSec.toFixed(3)), endSec: Number(w.endSec.toFixed(3)) })),
      captions: captionCues(a.words),
      notes: a.notes,
    };
  } catch {
    return null;
  }
}
