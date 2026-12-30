/**
 * Timing for a generated narration line, stored on the clip (`clip.tts.timing`) so captions and visual cues read the
 * same numbers in preview and export.
 *
 * Source, strongest first: `transcribed` (the speech recogniser already cached in this browser heard the audio) or
 * `estimated` (words spread over the speech by length: low confidence, flagged for review). It never downloads a
 * recogniser by itself, and never labels estimated timing as verified.
 */
import { nativeTimingFor } from './speechNativeTiming.js';
import { ctcModelFor } from './ctcAlignCore.js';
import { forcedTimingFor, ctcModelCached } from './forcedAlignment.js';
import { silenceBounds } from '../../../features/personalization/shared/personalization/localAI/alignment/silence';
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

const TIMING_MODEL = 'onnx-community/whisper-base_timestamped'; // 80 MB: measured about 0.25 s late on word starts, better than tiny
import { TIMING_MODEL_MB, TIMING_MODEL_LABEL, selectAlignment } from './speechAlignmentRegistry.js';
export { TIMING_MODEL_MB, TIMING_MODEL_LABEL };

export async function timingModelCached() {
  try {
    if (typeof caches === 'undefined') return false;
    return (await (await caches.open('transformers-cache')).keys()).some((r) => r.url.includes(`/${TIMING_MODEL}/`));
  } catch { return false; }
}

/**
 * A transcriber over Whisper. Used straight away when the model is already in this browser; otherwise only after the person
 * agrees to the download (`confirmDownload`). With neither, there is no transcriber and the timing stays estimated.
 */
async function cachedTranscriber(url, signal, confirmDownload) {
  const engine = await import('../../../features/personalization/shared/personalization/localAI/engine');
  if (!(await timingModelCached())) {
    if (!confirmDownload || !(await confirmDownload({ sizeMB: TIMING_MODEL_MB, model: TIMING_MODEL_LABEL }))) return undefined;
    // the person just agreed to this exact download: the recogniser's own consent gate (one yes per model) must not ask a second time
    try { globalThis.localStorage?.setItem(`remix-whisper-consent:${TIMING_MODEL}`, '1'); } catch { /* storage blocked: it asks itself */ }
  }
  return async (_s, _sr, language) => {
    const { captions } = await engine.transcribeVideo(url, { language, signal, model: TIMING_MODEL });
    return captions.map((c) => ({ word: c.text, startSec: c.startMs / 1000, endSec: c.endMs / 1000 }));
  };
}

/**
 * @param {{ url: string, script: string, language?: string, signal?: AbortSignal, decodeAudio?: Function, transcriber?: Function, confirmDownload?: Function, onIssue?: (message: string) => void }} i
 * `onIssue` receives plain-language reasons the timing is missing or only estimated (decode failed, recogniser declined), so the window can show them.
 * @returns {Promise<object|null>} compact timing, or null when it could not be computed (the clip is still added)
 */
export async function buildTtsTiming({ url, script, language = 'en', signal, decodeAudio = decode, transcriber, confirmDownload, onIssue, forced, forcedRunner, forcedCached }) {
  // The voice engine measured its own timing (HeadTTS): use it as is, labelled native.
  const native = nativeTimingFor(url);
  if (native) return { ...native, aligner: 'native', captions: captionCues(native.words), notes: ['Timing came from the voice model itself.'] };
  try {
    const { samples, sampleRate } = await decodeAudio(url);
    // Forced alignment of the known script (CTC letter model): used when asked for (`forced: true`, with the person's yes to the download)
    // or when its model is already on this device and the language has one. The result is labelled `forced`; a failure falls through.
    if (!transcriber && forced !== false && ctcModelFor(language)) {
      const have = forcedCached ?? await ctcModelCached(language);
      if (forced || have) {
        const f = await forcedTimingFor({ samples, sampleRate, script, language }, { confirmDownload: forced ? confirmDownload : undefined, signal, run: forcedRunner, cached: have }).catch((e) => { onIssue?.(`Forced alignment failed (${e?.message || 'unknown'}); the recogniser is used instead.`); return null; });
        if (f && f.source === 'forced' && f.words.length) return forcedResult(f, samples, sampleRate, language, onIssue);
        if (forced && !f) onIssue?.('Forced alignment was not run (declined or not available for this language).');
      }
    }
    // zh, yue, ja, ko, en: word times from SenseVoice when the person already has it on this device (never downloaded from here)
    const sherpa = transcriber ? undefined : (await import('./sherpaSpeech.js')).sherpaTranscriberIfReady(language, { signal });
    const transcribe = transcriber ?? sherpa ?? (await cachedTranscriber(url, signal, confirmDownload).catch(() => undefined));
    if (!transcribe) onIssue?.(`Word timing is estimated: the speech recogniser (${TIMING_MODEL_LABEL}, about ${TIMING_MODEL_MB} MB) was not used. Use "Verify timing" to measure it.`);
    // which provider the registry would pick given what is on this device; the one actually used is recorded with the timing
    const used = !transcribe ? 'estimated' : transcriber ? 'whisper' : sherpa ? 'sensevoice' : 'whisper';
    const sel = selectAlignment({ url, language, ready: { sensevoice: !!sherpa, whisper: !!transcribe } });
    const a = await alignNarration({ script, language, samples, sampleRate, transcribe });
    if (transcribe && a.source === 'estimated') onIssue?.('The recogniser could not match the spoken words to the script, so the timing is estimated.');
    else if (a.source === 'transcribed' && a.total && a.matched / a.total < 0.8 && ctcModelFor(language)) onIssue?.(`The recogniser only matched ${a.matched} of ${a.total} script words. "Align to script" fits the known script to the audio and is more reliable for this language.`);
    return {
      source: a.source,
      aligner: a.source === 'estimated' ? 'estimated' : used,
      alignerChoice: sel.pick?.id ?? 'estimated',
      confidence: Number(a.confidence.toFixed(2)),
      verified: a.source !== 'estimated',
      speechStartSec: Number(a.speechStartSec.toFixed(3)),
      speechEndSec: Number(a.speechEndSec.toFixed(3)),
      words: a.words.map((w) => ({ word: w.word, startSec: Number(w.startSec.toFixed(3)), endSec: Number(w.endSec.toFixed(3)), ...(Number.isFinite(w.confidence) ? { confidence: Number(w.confidence.toFixed(2)) } : {}) })),
      captions: captionCues(a.words),
      notes: a.notes,
    };
  } catch (err) {
    onIssue?.(`The audio could not be decoded (${err?.message || 'unknown error'}), so its timing was not measured. Captions and on-screen text will not be synchronised to it.`);
    return null;
  }
}

const r3 = (v) => Number(v.toFixed(3));
/** A forced result in the same compact shape as the other sources, plus a confidence per word. */
function forcedResult(f, samples, sampleRate, language, onIssue) {
  const words = f.words.map((w) => ({ word: w.word, startSec: r3(w.startSec), endSec: r3(Math.max(w.endSec, w.startSec)), confidence: w.confidence, ...(w.aligned ? {} : { aligned: false }) }));
  const cues = captionCues(words);
  const { startSec, endSec } = silenceBounds(samples, sampleRate);
  if (f.confidence < 0.3) onIssue?.('The audio does not match the script well (alignment confidence below 30%), so the timing is not shown as verified.');
  if (f.aligned < f.total) onIssue?.(`${f.total - f.aligned} word(s) have no letters the alignment model knows (numbers or symbols); their times are interpolated.`);
  return {
    source: 'forced', aligner: 'ctc-wav2vec2', alignerChoice: 'forced', model: f.model, confidence: Number(f.confidence.toFixed(2)), verified: f.aligned > 0 && f.confidence >= 0.3,
    speechStartSec: r3(Math.min(startSec, words[0].startSec)), speechEndSec: r3(Math.max(endSec, words[words.length - 1].endSec)),
    words, captions: cues, notes: f.notes, language,
  };
}

/**
 * What was said in an audio or video file, with word times: the same Whisper model as the timing above, downloaded only after the
 * person agrees (`confirmDownload`). Returns null when they decline. `text` is the plain transcript for editing.
 * @returns {Promise<{ text: string, words: Array<{word:string,startSec:number,endSec:number}> } | null>}
 */
export async function transcribeAudioUrl(url, { language = 'en', signal, confirmDownload } = {}) {
  const transcribe = await cachedTranscriber(url, signal, confirmDownload);
  if (!transcribe) return null;
  const words = await transcribe(null, null, language);
  const clean = words.map((w) => ({ word: String(w.word).trim(), startSec: Number(w.startSec.toFixed(3)), endSec: Number(w.endSec.toFixed(3)) })).filter((w) => w.word);
  return { text: clean.map((w) => w.word).join(' ').replace(/\s+([,.!?;:])/g, '$1').trim(), words: clean };
}
