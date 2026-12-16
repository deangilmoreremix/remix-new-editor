import { describe, it, expect } from 'vitest';
import { compactWords, cleanSpeechWords, analyzeSpeech, cutsForIssues, secondsCut, MAX_WORDS, COACH_LIMITS } from '../speechCoach.js';

// A transcript made of whole words, one every 0.4 s unless a gap is given.
function say(text, { start = 0, wordSec = 0.3, gap = 0.1, gaps = {} } = {}) {
  let t = start * 1000;
  return text.split(' ').map((w, i) => {
    t += (gaps[i] ?? gap) * 1000;
    const s = t;
    t += wordSec * 1000;
    return { s: Math.round(s), e: Math.round(t), t: w };
  });
}
const caps = (words) => words.map((w) => ({ text: ` ${w.t}`, startMs: w.s, endMs: w.e }));

describe('compactWords and cleanSpeechWords', () => {
  it('keeps text, start and end in small form and drops empty or invalid words', () => {
    const out = compactWords([{ text: ' Hello', startMs: 100, endMs: 400 }, { text: '  ', startMs: 5, endMs: 9 }, { text: 'x', startMs: -3, endMs: 9 }, { text: 'a', startMs: 'q', endMs: 9 }, null]);
    expect(out).toEqual([{ s: 100, e: 400, t: 'Hello' }]);
  });
  it('never lets an end come before its start', () => {
    expect(compactWords([{ text: 'a', startMs: 500, endMs: 100 }])[0]).toEqual({ s: 500, e: 500, t: 'a' });
  });
  it('caps the list so the draft stays small', () => {
    const many = Array.from({ length: MAX_WORDS + 50 }, (_, i) => ({ text: 'w', startMs: i * 10, endMs: i * 10 + 5 }));
    expect(compactWords(many)).toHaveLength(MAX_WORDS);
  });
  it('reads stored words back, sorted, and ignores garbage', () => {
    expect(cleanSpeechWords('nope')).toEqual([]);
    expect(cleanSpeechWords([{ s: 900, e: 950, t: 'b' }, { s: 100, e: 150, t: 'a' }, { s: 'x', e: 1, t: 'c' }, 7]).map((w) => w.t)).toEqual(['a', 'b']);
  });
});

describe('analyzeSpeech', () => {
  it('says there is not enough to judge for a very short recording', () => {
    expect(analyzeSpeech(say('hello there my friend'))).toEqual({ enough: false });
    expect(analyzeSpeech(null)).toEqual({ enough: false });
  });

  it('works out words a minute from the spoken stretch and labels the pace', () => {
    // 20 words, 0.3 s each plus 0.1 s gaps: about 0.4 s a word, so about 150 a minute.
    const words = say(Array(20).fill('word').join(' '));
    const r = analyzeSpeech(words);
    expect(r.enough).toBe(true);
    expect(r.wordCount).toBe(20);
    expect(r.wpm).toBeGreaterThan(140);
    expect(r.wpm).toBeLessThan(165);
    expect(r.pace).toBe('good');
    expect(r.tips.at(-1)).toMatch(/Whisper sometimes leaves/);
  });

  it('calls a quick delivery fast and a slow one slow', () => {
    expect(analyzeSpeech(say(Array(40).fill('go').join(' '), { wordSec: 0.15, gap: 0.05 })).pace).toBe('fast');
    expect(analyzeSpeech(say(Array(20).fill('so').join(' '), { wordSec: 0.4, gap: 0.5 })).pace).toBe('slow');
  });

  it('finds um/uh sounds and can be told to leave "like" alone', () => {
    const r = analyzeSpeech(say('so um I wanted to uh talk about like the plan for next week'));
    expect(r.fillers).toBe(2);
    expect(r.possibleFillers).toBe(1);
    const kinds = r.issues.map((i) => [i.text, i.kind, i.removable]);
    expect(kinds).toContainEqual(['um', 'filler', true]);
    expect(kinds).toContainEqual(['uh', 'filler', true]);
    expect(kinds).toContainEqual(['like', 'maybe', false]);
  });

  it('finds a repeated word and a repeated two-word phrase, but not "that that" or numbers', () => {
    const r = analyzeSpeech(say('we we want to show you what I think I think works and that that matters on 10 10 pages'));
    const repeats = r.issues.filter((i) => i.kind === 'repeat').map((i) => i.text);
    expect(repeats).toContain('we');
    expect(repeats).toContain('I think');
    expect(repeats).not.toContain('that');
    expect(repeats).not.toContain('10');
    expect(r.repeats).toBe(2);
  });

  it('never reports one word as two problems', () => {
    const r = analyzeSpeech(say('um um I mean sort of um we we like like go home now please thanks'));
    const seen = new Set();
    for (const i of r.issues.filter((x) => x.kind !== 'pause')) {
      for (let k = i.from; k <= i.to; k += 1) { expect(seen.has(k)).toBe(false); seen.add(k); }
    }
  });

  it('finds long pauses and measures speaking against silence', () => {
    const words = say('this is the first part then we move on to the second part now', { gaps: { 5: 2.5 } });
    const r = analyzeSpeech(words);
    expect(r.longPauses).toBe(1);
    expect(r.pauseSec).toBeCloseTo(2.5, 1);
    const p = r.issues.find((i) => i.kind === 'pause');
    expect(p.endMs - p.startMs).toBe(2500);
    expect(r.speakingShare).toBeGreaterThan(0.5);
    expect(r.speakingShare).toBeLessThan(0.85);
    expect(r.silenceSec).toBeGreaterThan(2.4);
  });

  it('lets the caller change the limits', () => {
    const words = say('one two three four five six seven eight nine ten eleven twelve', { gaps: { 4: 0.6 } });
    expect(analyzeSpeech(words).longPauses).toBe(0);
    expect(analyzeSpeech(words, { limits: { longPauseSec: 0.5 } }).longPauses).toBe(1);
    expect(COACH_LIMITS.longPauseSec).toBe(1.2);
  });

  it('says plainly when nothing stood out', () => {
    const r = analyzeSpeech(say('this talk is clear and steady from the start all the way to the end'));
    expect(r.tips[0]).toMatch(/Nothing stood out/);
    expect(r.issues).toEqual([]);
  });

  it('lists issues in time order', () => {
    const r = analyzeSpeech(say('we we start um then go on for a while uh and finish', { gaps: { 8: 2 } }));
    const times = r.issues.map((i) => i.startMs);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });
});

describe('cutsForIssues', () => {
  const words = say('so um I wanted to talk about the plan', { gaps: { 6: 2 } });
  const r = analyzeSpeech(say('so um I wanted to talk about the plan then we go on', { gaps: { 7: 2 } }));
  const ids = (kind) => r.issues.filter((i) => i.kind === kind).map((i) => i.id);

  it('cuts a filler from its start to just before the next word', () => {
    const w = say('so um I wanted to talk about the plan then we go on', { gaps: { 7: 2 } });
    const cuts = cutsForIssues(w, r.issues, ids('filler'));
    expect(cuts).toHaveLength(1);
    const um = w[1];
    expect(cuts[0][0]).toBeCloseTo(um.s / 1000, 2);
    expect(cuts[0][1]).toBeLessThanOrEqual(w[2].s / 1000);
    expect(cuts[0][1]).toBeGreaterThan(um.e / 1000 - 0.001);
  });

  it('shortens a long pause but keeps a little on each side', () => {
    const w = say('so um I wanted to talk about the plan then we go on', { gaps: { 7: 2 } });
    const cuts = cutsForIssues(w, r.issues, ids('pause'));
    expect(cuts).toHaveLength(1);
    const p = r.issues.find((i) => i.kind === 'pause');
    expect(cuts[0][0]).toBeCloseTo(p.startMs / 1000 + COACH_LIMITS.keepPauseSec, 2);
    expect(cuts[0][1]).toBeCloseTo(p.endMs / 1000 - COACH_LIMITS.keepPauseSec, 2);
    expect(secondsCut(cuts)).toBeCloseTo(2 - 2 * COACH_LIMITS.keepPauseSec, 1);
  });

  it('only cuts what was chosen, and never a "maybe"', () => {
    expect(cutsForIssues(words, r.issues, [])).toEqual([]);
    const maybe = analyzeSpeech(say('we should like go home now and then talk about this plan today'));
    const m = maybe.issues.find((i) => i.kind === 'maybe');
    expect(m).toBeTruthy();
    expect(cutsForIssues([], maybe.issues, [m.id])).toEqual([]);
  });

  it('skips a pause too short to cut and stays inside the recording', () => {
    const w = say('a b c d e f g h i j', { gaps: { 5: 0.7 } });
    const rr = analyzeSpeech(w, { limits: { longPauseSec: 0.5 } });
    expect(cutsForIssues(w, rr.issues, rr.issues.map((i) => i.id))).toEqual([]);
    const w2 = say('um so we begin the talk with a short hello to all of you');
    const r2 = analyzeSpeech(w2);
    const clipped = cutsForIssues(w2, r2.issues, r2.issues.map((i) => i.id), { duration: 0.2 });
    clipped.forEach(([a, b]) => { expect(b).toBeLessThanOrEqual(0.2); expect(a).toBeGreaterThanOrEqual(0); });
  });

  it('round-trips through storage and the caption shape', () => {
    const w = say('so um I wanted to talk about the plan for next week');
    expect(cleanSpeechWords(compactWords(caps(w)))).toEqual(w);
  });
});
