import { describe, it, expect } from 'vitest';
import { planSpeechFit, shiftTiming } from '../speechFit.js';

const timing = { speechStartSec: 0.6, speechEndSec: 8.2, words: [{ word: 'a', startSec: 0.6, endSec: 1 }], captions: [{ text: 'a', startSec: 0.6, endSec: 1 }] };
const base = { speed: 1, speedMax: 2 };

describe('planSpeechFit', () => {
  it('does nothing when the line fits', () => {
    const f = planSpeechFit({ ...base, audioSec: 5, timing, target: { availableSec: 8, canTrim: true } });
    expect(f).toMatchObject({ fits: true, rate: 1, extendSec: 0, steps: [] });
  });
  it('trims silence first, then speeds up within the limit, and only then asks to extend (when allowed)', () => {
    // 9 s file, words 0.6-8.2: trims 0.55+0.68; needs 9-1.23=7.77 -> 6 s: speed 1.25 max -> 6.2, so 0.2 s extension
    const f = planSpeechFit({ ...base, audioSec: 9, timing, target: { availableSec: 6, canTrim: true, canExtend: true }, allowExtendSec: 2 });
    expect(f.trimStartSec).toBeCloseTo(0.55);
    expect(f.rate).toBeCloseTo(1.25);
    expect(f.extendSec).toBeGreaterThan(0);
    expect(f.fits).toBe(true);
  });
  it('never cuts: when it cannot fit it warns and says nothing was cut off', () => {
    const f = planSpeechFit({ ...base, audioSec: 12, timing, target: { availableSec: 6, canTrim: true, canExtend: false } });
    expect(f.fits).toBe(false);
    expect(f.warning).toMatch(/Nothing was cut off/);
  });
  it('does not trim when the host cannot trim', () => {
    const f = planSpeechFit({ ...base, audioSec: 9, timing, target: { availableSec: 8.9, canTrim: false } });
    expect(f.trimStartSec).toBeUndefined();
  });
  it('respects the provider speed ceiling', () => {
    const f = planSpeechFit({ speed: 1.9, speedMax: 2, audioSec: 6.5, timing: null, target: { availableSec: 5 } });
    expect(f.rate).toBeLessThanOrEqual(2 / 1.9 + 1e-6);
  });
});

describe('shiftTiming', () => {
  it('keeps word times relative to what is heard after a trim', () => {
    const t = shiftTiming(timing, 0.55);
    expect(t.words[0].startSec).toBeCloseTo(0.05);
    expect(t.speechEndSec).toBeCloseTo(7.65);
  });
});
