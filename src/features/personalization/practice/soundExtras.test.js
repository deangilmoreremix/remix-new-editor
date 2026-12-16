import { describe, it, expect } from 'vitest';
import { cuesFromWords, voiceScript } from './soundExtras.js';

const w = (text, a, b) => ({ text: ` ${text}`, startMs: a, endMs: b });

describe('cuesFromWords', () => {
  const words = [w('Hello', 0, 400), w('there', 400, 900), w('and', 900, 1100), w('welcome', 1100, 1800)];
  it('groups words into lines in seconds', () => {
    const cues = cuesFromWords(words, { perLine: 2 });
    expect(cues.map((c) => c.text)).toEqual(['Hello there', 'and welcome']);
    expect(cues[1]).toMatchObject({ start: 0.9, end: 1.8 });
  });
  it('follows trim and speed, and drops what is cut off', () => {
    const cues = cuesFromWords(words, { trimStart: 1, rate: 2, perLine: 6 });
    expect(cues).toHaveLength(1);
    expect(cues[0]).toMatchObject({ text: 'and welcome', start: 0, end: 0.4 });
  });
  it('drops words past the output length and handles junk', () => {
    expect(cuesFromWords(words, { maxDuration: 0.3 }).map((c) => c.text)).toEqual(['Hello']);
    expect(cuesFromWords(null)).toEqual([]);
  });
});

describe('voiceScript', () => {
  it('uses only what the visitor typed', () => {
    expect(voiceScript({ firstName: 'Dana', company: 'Globex', offer: 'Free tasting' })).toBe('Hi Dana. Welcome to Globex. Free tasting');
    expect(voiceScript({ headline: 'Big news', offer: '' })).toBe('Big news');
    expect(voiceScript({})).toBe('');
  });
});
