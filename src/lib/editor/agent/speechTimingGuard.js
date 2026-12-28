/**
 * Keeps word timing honest between the moment it is measured and the moment a caption or on-screen cue reads it.
 *  - A timing is stamped with the identity of the audio it was made for (text, voice, provider, language). A clip whose
 *    narration was regenerated or edited never keeps reading the old words' times: `usableTiming` returns null for it.
 *  - `sanitizeWordTimes` makes word times safe to draw: finite, inside [0, durationSec], start < end, never going backwards.
 *  - `validateCues` reports what is wrong with caption cues (the same rules, as a list for the quality check).
 * Native (voice model) and measured stamps are never replaced here; only clamped when they would fall outside the audio.
 */
const MIN_WORD_SEC = 0.01;

/** Identity of the narration audio a timing belongs to. */
export function ttsTimingKey(tts) {
  if (!tts) return '';
  const spoken = tts.personalized ? tts.fallback : tts.text;
  return JSON.stringify([String(spoken ?? '').trim(), tts.provider ?? '', tts.voice ?? '', tts.language ?? 'en', tts.speed ?? 1]);
}

/** The timing with the identity of the audio it was made for. Nothing else about it changes (native stays native). */
export function stampTiming(timing, tts, audioSec) {
  if (!timing) return timing;
  return { ...timing, forKey: ttsTimingKey(tts), ...(Number.isFinite(audioSec) ? { audioSec: Number(audioSec.toFixed(3)) } : {}) };
}

/**
 * The timing a clip may use, or null when it belongs to different audio. Timing saved before stamps existed (no `forKey`) is
 * kept as it was, but is dropped when it runs more than half a second past the end of the audio it is on.
 */
export function usableTiming(tts, sourceDurationSec) {
  const t = tts?.timing;
  if (!t || !Array.isArray(t.words)) return null;
  if (t.forKey) return t.forKey === ttsTimingKey(tts) ? t : null;
  if (Number.isFinite(sourceDurationSec) && t.speechEndSec > sourceDurationSec + 0.5) return null;
  return t;
}

/** Word times that can be drawn: inside [0, durationSec], start before end, in order, no overlap. Words that cannot fit are dropped. */
export function sanitizeWordTimes(words, durationSec = Infinity) {
  const out = [];
  let cursor = 0;
  for (const w of words || []) {
    let s = Number(w.startSec), e = Number(w.endSec);
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
    s = Math.max(cursor, Math.max(0, s));
    e = Math.min(Number.isFinite(durationSec) ? durationSec : e, Math.max(e, s + MIN_WORD_SEC));
    if (e - s < MIN_WORD_SEC / 2 || s >= durationSec) continue;
    out.push({ ...w, startSec: Number(s.toFixed(3)), endSec: Number(e.toFixed(3)) });
    cursor = e;
  }
  return out;
}

/** Problems in caption cues ({ text, startSec, endSec }) against a video of `durationSec`. Empty list = valid. */
export function validateCues(cues, durationSec) {
  const issues = [];
  let prevEnd = -Infinity;
  (cues || []).forEach((c, i) => {
    const s = Number(c.startSec ?? c.start), e = Number(c.endSec ?? c.end);
    if (!Number.isFinite(s) || !Number.isFinite(e)) { issues.push({ index: i, kind: 'not-a-number' }); return; }
    if (!(s < e)) issues.push({ index: i, kind: 'start-not-before-end' });
    if (s < -1e-3) issues.push({ index: i, kind: 'before-start' });
    if (Number.isFinite(durationSec) && e > durationSec + 0.01) issues.push({ index: i, kind: 'past-end' });
    if (s < prevEnd - 1e-3) issues.push({ index: i, kind: 'overlaps-previous' });
    prevEnd = Math.max(prevEnd, e);
  });
  return issues;
}
