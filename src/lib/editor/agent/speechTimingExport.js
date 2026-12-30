/**
 * Timing metadata a voice reported, as one JSON file (ENG-037), plus the checks that tie phonemes and visemes to the words they belong to
 * (ENG-029 / ENG-030) and the mouth-shape curve a mouth overlay can read (ENG-039). Pure.
 */

/** The file the "Download timing (.json)" button writes. Nothing here is invented: every list is what the clip's timing holds. */
export function timingMetadata(timing, { text = '', provider = '', voice = '', language = 'en', durationSec } = {}) {
  if (!timing) return null;
  const words = (timing.words || []).map((w) => ({ word: w.word, startSec: w.startSec, endSec: w.endSec, ...(typeof w.confidence === 'number' ? { confidence: w.confidence } : {}) }));
  return {
    format: 'smart-speech-timing/1',
    text, provider, voice, language,
    source: timing.source, aligner: timing.aligner ?? null, verified: !!timing.verified, confidence: timing.confidence ?? null,
    ...(Number.isFinite(durationSec) ? { durationSec } : {}),
    speechStartSec: timing.speechStartSec ?? null, speechEndSec: timing.speechEndSec ?? null,
    words,
    sentences: (timing.captions || []).map((c) => ({ text: c.text, startSec: c.startSec, endSec: c.endSec })),
    phonemes: (timing.phonemes || []).map((p) => ({ phoneme: p.phoneme, startSec: p.startSec })),
    visemes: (timing.visemes || []).map((v) => ({ viseme: v.viseme, startSec: v.startSec, durSec: v.durSec })),
    counts: { words: words.length, phonemes: (timing.phonemes || []).length, visemes: (timing.visemes || []).length },
  };
}

/**
 * Whether the stored phoneme and viseme timestamps are usable: same count, in time order, inside the audio, each viseme starting where
 * the previous one is done (small gaps allowed), and every word has a viseme starting inside it. Returns the measured numbers too.
 */
export function checkPhonemeViseme(timing, durationSec, { toleranceSec = 0.06 } = {}) {
  const problems = [];
  const w = timing?.words || [], ph = timing?.phonemes || [], vs = timing?.visemes || [];
  if (!vs.length) problems.push('no visemes');
  if (!ph.length) problems.push('no phonemes');
  if (ph.length !== vs.length) problems.push(`${ph.length} phonemes but ${vs.length} visemes`);
  let ordered = true, overlaps = 0, maxGap = 0, beyond = 0;
  for (let i = 0; i < vs.length; i++) {
    if (i && vs[i].startSec < vs[i - 1].startSec) ordered = false;
    if (i) { const prevEnd = vs[i - 1].startSec + vs[i - 1].durSec; const gap = vs[i].startSec - prevEnd; if (gap < -toleranceSec) overlaps++; maxGap = Math.max(maxGap, gap); }
    if (Number.isFinite(durationSec) && vs[i].startSec + vs[i].durSec > durationSec + toleranceSec) beyond++;
  }
  if (!ordered) problems.push('visemes are not in time order');
  if (overlaps) problems.push(`${overlaps} visemes overlap the previous one`);
  if (beyond) problems.push(`${beyond} visemes end after the audio ends`);
  let wordsWithViseme = 0; const lead = [];
  for (const x of w) {
    const inside = vs.filter((v) => v.startSec >= x.startSec - toleranceSec && v.startSec < x.endSec + toleranceSec);
    if (inside.length) { wordsWithViseme++; lead.push(Math.round((inside[0].startSec - x.startSec) * 1000)); }
  }
  if (w.length && wordsWithViseme < w.length) problems.push(`${w.length - wordsWithViseme} words have no viseme inside them`);
  return { ok: problems.length === 0, problems, counts: { words: w.length, phonemes: ph.length, visemes: vs.length }, ordered, overlaps, maxGapSec: Number(maxGap.toFixed(3)), wordsWithViseme, firstVisemeVsWordStartMs: lead };
}

/**
 * Mouth openness 0..1 at time `t` from HeadTTS (Oculus-style) viseme names: closed lips (PP, FF, sil) are shut, open vowels wide.
 * A mouth overlay (a shape whose height follows this curve) is driven from the voice itself, nothing is sent anywhere.
 */
export const VISEME_OPEN = { sil: 0, PP: 0.05, FF: 0.12, TH: 0.2, DD: 0.25, kk: 0.3, CH: 0.3, SS: 0.2, nn: 0.25, RR: 0.35, aa: 1, E: 0.65, I: 0.5, O: 0.85, U: 0.55 };
export function mouthOpenAt(visemes, t) {
  for (let i = visemes.length - 1; i >= 0; i--) {
    const v = visemes[i];
    if (t >= v.startSec) return t < v.startSec + Math.max(v.durSec, 0.02) ? (VISEME_OPEN[v.viseme] ?? 0.3) : 0;
  }
  return 0;
}
/** One keyframe sample per `stepSec` between the first and the last viseme: [{ t, open }]. */
export function mouthCurve(visemes, stepSec = 1 / 30) {
  if (!visemes?.length) return [];
  const end = visemes[visemes.length - 1].startSec + visemes[visemes.length - 1].durSec;
  const out = [];
  for (let t = Math.max(0, visemes[0].startSec - stepSec); t <= end + stepSec; t += stepSec) out.push({ t: Number(t.toFixed(3)), open: mouthOpenAt(visemes, t) });
  return out;
}
