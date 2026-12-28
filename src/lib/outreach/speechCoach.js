// src/lib/outreach/speechCoach.js
//
// Speech coach for the outreach recording (checklist section 11). It reads the word times that Whisper already
// produced in this browser for the captions, and reports pace, filler words, repeated words and long pauses.
// Pure functions: no model, no network, nothing is sent anywhere. The numbers are estimates (Whisper's word times
// are not exact, and it sometimes leaves "um" out of the text), so the studio shows them as a guide and lets the
// person look at each one before anything is cut.

export const MAX_WORDS = 4000;

/** Plain guides, not rules. Every value can be overridden by the caller. */
export const COACH_LIMITS = Object.freeze({
  slowWpm: 110,        // below this many words a minute the pace is "slow"
  fastWpm: 170,        // above this it is "fast"
  longPauseSec: 1.2,   // a gap between two words at least this long is a long pause
  silentGapSec: 0.25,  // gaps from this long count as silence when working out speaking versus silence
  keepPauseSec: 0.35,  // when a long pause is cut, this much is kept on each side of it
});

/** "Um"-type sounds. Safe to suggest cutting. */
const HARD_FILLERS = new Set(['um', 'umm', 'uh', 'uhh', 'uhm', 'er', 'erm', 'ah', 'ahh', 'eh', 'hm', 'hmm', 'mm', 'mmm']);
/** Words that are often fillers but also real words ("I like this"). Counted and shown, never cut automatically. */
const SOFT_FILLERS = new Set(['like', 'basically', 'literally', 'actually', 'honestly']);
const SOFT_PHRASES = [['you', 'know'], ['i', 'mean'], ['sort', 'of'], ['kind', 'of']];
/** Words that are legitimately said twice in a row. */
const REAL_REPEATS = new Set(['had', 'that']);

const norm = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
const round = (n) => Math.round(n * 1000) / 1000;

/** Whisper's word captions ({ text, startMs, endMs }) in the small form kept on the draft: { s, e, t } in milliseconds. */
export function compactWords(captions = []) {
  const out = [];
  for (const c of Array.isArray(captions) ? captions : []) {
    const t = String(c?.text ?? '').trim().slice(0, 40);
    const s = Math.round(Number(c?.startMs));
    const e = Math.round(Number(c?.endMs));
    if (!t || !Number.isFinite(s) || !Number.isFinite(e) || s < 0) continue;
    out.push({ s, e: Math.max(e, s), t });
    if (out.length >= MAX_WORDS) break;
  }
  return out;
}

/** Words read back from storage: only well-formed entries, in time order, capped. */
export function cleanSpeechWords(words) {
  if (!Array.isArray(words)) return [];
  const list = compactWords(words.map((w) => ({ text: w?.t, startMs: w?.s, endMs: w?.e })));
  return list.every((w, i) => i === 0 || w.s >= list[i - 1].s) ? list : list.sort((a, b) => a.s - b.s);
}

/**
 * Everything the coach can say about the words.
 * @returns {{ enough:boolean, wordCount?:number, spanSec?:number, wpm?:number, pace?:'slow'|'good'|'fast', speakingShare?:number,
 *   silenceSec?:number, fillers?:number, possibleFillers?:number, repeats?:number, longPauses?:number, pauseSec?:number,
 *   issues?:object[], tips?:string[] }}
 */
export function analyzeSpeech(words, { limits = {} } = {}) {
  const L = { ...COACH_LIMITS, ...limits };
  const w = Array.isArray(words) ? words : [];
  if (w.length < 8) return { enough: false };
  const firstMs = w[0].s;
  const lastMs = w[w.length - 1].e;
  const spanSec = Math.max(0.001, (lastMs - firstMs) / 1000);
  const wpm = Math.round(w.length / (spanSec / 60));
  const pace = wpm < L.slowWpm ? 'slow' : wpm > L.fastWpm ? 'fast' : 'good';

  let silenceSec = 0;
  const issues = [];
  const claimed = new Set(); // word indexes already flagged, so one word is never two issues
  const add = (kind, i, j, text, removable) => {
    issues.push({ id: `${kind[0]}-${i}`, kind, from: i, to: j, startMs: w[i].s, endMs: w[j].e, text, removable });
    for (let k = i; k <= j; k += 1) claimed.add(k);
  };

  for (let i = 0; i < w.length; i += 1) {
    const a = norm(w[i].t);
    if (!a) continue;
    if (HARD_FILLERS.has(a)) { add('filler', i, i, w[i].t, true); continue; }
    // "I think I think": a short phrase said twice in a row. Cut the first one.
    const b = norm(w[i + 1]?.t);
    if (b && !claimed.has(i) && a === norm(w[i + 2]?.t) && b === norm(w[i + 3]?.t) && a !== b) { add('repeat', i, i + 1, `${w[i].t} ${w[i + 1].t}`, true); i += 1; continue; }
    // The same word twice in a row ("we we want"). Cut the first one.
    if (b && a === b && !REAL_REPEATS.has(a) && !HARD_FILLERS.has(a) && !/^\d+$/.test(a)) { add('repeat', i, i, w[i].t, true); continue; }
    if (SOFT_FILLERS.has(a)) { add('maybe', i, i, w[i].t, false); continue; }
    const phrase = SOFT_PHRASES.find(([x, y]) => x === a && y === b);
    if (phrase) { add('maybe', i, i + 1, `${w[i].t} ${w[i + 1].t}`, false); i += 1; }
  }

  for (let i = 0; i < w.length - 1; i += 1) {
    const gap = (w[i + 1].s - w[i].e) / 1000;
    if (gap >= L.silentGapSec) silenceSec += gap;
    if (gap >= L.longPauseSec) {
      issues.push({ id: `p-${i}`, kind: 'pause', from: i, to: i + 1, startMs: w[i].e, endMs: w[i + 1].s, text: `${round(gap).toFixed(1)} s`, removable: true });
    }
  }
  issues.sort((x, y) => x.startMs - y.startMs);

  const count = (k) => issues.filter((x) => x.kind === k).length;
  const fillers = count('filler');
  const possibleFillers = count('maybe');
  const repeats = count('repeat');
  const longPauses = count('pause');
  const pauseSec = round(issues.filter((x) => x.kind === 'pause').reduce((n, x) => n + (x.endMs - x.startMs) / 1000, 0));
  const speakingShare = Math.max(0, Math.min(1, 1 - silenceSec / spanSec));

  const tips = [];
  if (pace === 'fast') tips.push(`You spoke at about ${wpm} words a minute. Around ${L.slowWpm + 10} to ${L.fastWpm - 10} is easier for most listeners to follow, so a little slower, with a short pause between ideas, may help.`);
  if (pace === 'slow') tips.push(`You spoke at about ${wpm} words a minute, which is slow. If it feels slow when you watch it, try a little more energy, or cut the long pauses below.`);
  if (fillers) tips.push(`${fillers} “um” or “uh” sound${fillers === 1 ? '' : 's'} found. They can be cut below; check the preview, because word times are estimates.`);
  if (repeats) tips.push(`${repeats} repeated word${repeats === 1 ? '' : 's'} or phrase${repeats === 1 ? '' : 's'}. Cutting the first of each pair usually reads more cleanly.`);
  if (longPauses) tips.push(`${longPauses} pause${longPauses === 1 ? '' : 's'} of ${L.longPauseSec} seconds or more (${pauseSec.toFixed(1)} s in all). Pauses between ideas are fine; cut the ones that feel like dead air.`);
  if (possibleFillers) tips.push(`${possibleFillers} word${possibleFillers === 1 ? '' : 's'} like “like” or “you know” that may be filler. They are listed but never cut for you, because they are often real words.`);
  if (!tips.length) tips.push('Nothing stood out: the pace is steady and no long pauses, repeats or “um” sounds were found.');
  tips.push('Whisper sometimes leaves “um” out of the text, so a clean report does not prove there are none.');

  return {
    enough: true, wordCount: w.length, spanSec: round(spanSec), wpm, pace, speakingShare: round(speakingShare), silenceSec: round(silenceSec),
    fillers, possibleFillers, repeats, longPauses, pauseSec, issues, tips,
  };
}

/**
 * The cuts (seconds in the recording) for the chosen issues, in the form the editor's cut list takes.
 * A filler or repeat is cut from its start to just before the next word (but never more than 0.4 s of silence after it);
 * a long pause is shortened, keeping a little on each side. Anything that would leave under 0.1 s is skipped.
 */
export function cutsForIssues(words, issues, chosenIds, { duration = Infinity, limits = {} } = {}) {
  const L = { ...COACH_LIMITS, ...limits };
  const chosen = new Set(chosenIds);
  const cuts = [];
  for (const it of issues) {
    if (!chosen.has(it.id) || !it.removable) continue;
    let a;
    let b;
    if (it.kind === 'pause') {
      a = it.startMs / 1000 + L.keepPauseSec;
      b = it.endMs / 1000 - L.keepPauseSec;
    } else {
      const next = words[it.to + 1];
      a = it.startMs / 1000;
      b = (next ? Math.min(next.s, it.endMs + 400) : it.endMs) / 1000 - 0.03;
      if (b - a < 0.1) b = it.endMs / 1000;
    }
    a = Math.max(0, round(a));
    b = Math.min(duration, round(b));
    if (b - a >= 0.1) cuts.push([a, b]);
  }
  return cuts.sort((x, y) => x[0] - y[0]);
}

/** Seconds saved by a list of cuts. */
export const secondsCut = (cuts) => round(cuts.reduce((n, [a, b]) => n + (b - a), 0));
