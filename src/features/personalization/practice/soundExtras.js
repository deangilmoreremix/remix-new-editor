// soundExtras.js
//
// The two opt-in sound features that need a one-time model download: captions made from the demo's own speech
// (Whisper, about 40 MB) and a natural voice-over (Kokoro, about 93 MB). Nothing here runs or downloads until the
// visitor clicks; both run on their own computer. The pure helpers are unit tested; the two `make*` functions
// lazy-load the heavy engines.

export const CAPTION_MODEL = 'onnx-community/whisper-tiny_timestamped';
export const CAPTION_MODEL_SIZE = '40 MB';
export const VOICE_MODEL_SIZE = '93 MB';

/**
 * Whisper words (Remotion captions: text with a leading space, startMs/endMs from the clip start) -> caption lines
 * in output time. `trimStart`/`rate` follow the Edit tab, so lines stay in step with a trimmed or sped-up video.
 */
export function cuesFromWords(words, { trimStart = 0, rate = 1, maxDuration = Infinity, perLine = 6 } = {}) {
  const r = rate > 0 ? rate : 1;
  const list = (Array.isArray(words) ? words : [])
    .map((w) => ({ text: String(w.text || '').trim(), start: (w.startMs / 1000 - trimStart) / r, end: (w.endMs / 1000 - trimStart) / r }))
    .filter((w) => w.text && Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > 0 && w.start < maxDuration)
    .map((w) => ({ ...w, start: Math.max(0, w.start), end: Math.min(maxDuration, Math.max(w.end, w.start + 0.05)) }));
  const cues = [];
  const step = perLine > 0 ? Math.floor(perLine) || 1 : 6;
  for (let i = 0; i < list.length; i += step) {
    const chunk = list.slice(i, i + step);
    cues.push({ id: `cue_${cues.length}`, start: chunk[0].start, end: chunk[chunk.length - 1].end, text: chunk.map((w) => w.text).join(' ') });
  }
  return cues;
}

/** The sentence the voice reads: the visitor's own details, never invented offers or prices. */
export function voiceScript({ firstName = '', company = '', offer = '', headline = '' } = {}) {
  const t = (v) => String(v || '').trim();
  const parts = [];
  if (t(headline)) parts.push(t(headline));
  else {
    if (t(firstName)) parts.push(`Hi ${t(firstName)}.`);
    if (t(company)) parts.push(`Welcome to ${t(company)}.`);
  }
  if (t(offer)) parts.push(t(offer));
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 280);
}

/** Make caption lines from the clip's speech. Rejects with AbortError if the visitor declines the download. */
export async function makeCaptionCues(videoUrl, { onProgress, signal } = {}) {
  const { transcribeInBrowser } = await import('../../../lib/captionStudio/transcribeClient.js');
  const { captions } = await transcribeInBrowser(videoUrl, { model: CAPTION_MODEL, onProgress, signal });
  return captions;
}

/** Speak `text` with the local Kokoro voice. Returns a WAV blob URL. The visitor already agreed to the download. */
export async function makeVoiceTrack(text, { voice, onProgress } = {}) {
  const [{ LocalVoiceEngine }, { idbStore }, { getAudioModelManager }, { encodeWav }] = await Promise.all([
    import('../shared/personalization/localAI/voice/LocalVoiceEngine'),
    import('../shared/personalization/localAI/voice/voiceCache'),
    import('../../../cinegen/lib/local-ai/audio-runtime'),
    import('../../../cinegen/lib/local-ai/wav'),
  ]);
  const engine = new LocalVoiceEngine({ manager: getAudioModelManager(), cache: idbStore() });
  await engine.prepare();
  const out = await engine.synthesize({ script: text, profile: null, voice, preview: false, onProgress });
  return { url: URL.createObjectURL(encodeWav(out.samples, out.sampleRate)), seconds: out.durationSec };
}
