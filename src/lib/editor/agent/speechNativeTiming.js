/**
 * Timing a voice engine reported itself while generating (HeadTTS: word, phoneme and viseme times), remembered by the audio URL so
 * the clip that is made from that audio can store it. Nothing else is taken from here: a URL with no entry gets measured or estimated.
 */
const byUrl = new Map();
const MAX = 64;

export function rememberNativeTiming(url, timing) {
  if (!url || !timing) return;
  byUrl.set(url, timing);
  while (byUrl.size > MAX) byUrl.delete(byUrl.keys().next().value);
}
export const nativeTimingFor = (url) => byUrl.get(url) ?? null;
export const forgetNativeTiming = (url) => { byUrl.delete(url); };
