import { describe, it, expect } from 'vitest';
import { planSpeechFit, shiftTiming, scaleTiming, DEFAULT_MAX_STRETCH } from '../speechFit.js';
import { describeFit } from '../speechTarget.js';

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

describe('pitch-preserving stretch in the fit chain', () => {
  it('is off unless asked for: the old chain is unchanged', () => {
    const f = planSpeechFit({ speed: 1, speedMax: 1, audioSec: 6, timing: null, target: { availableSec: 5 } });
    expect(f.stretchRate).toBe(1);
    expect(f.fits).toBe(false);
  });
  it('a voice with no speed control (speed = ceiling) is stretched, within the limit, instead of flagged', () => {
    const f = planSpeechFit({ speed: 1, speedMax: 1, audioSec: 6, timing: null, target: { availableSec: 5 }, maxStretch: DEFAULT_MAX_STRETCH });
    expect(DEFAULT_MAX_STRETCH).toBe(1.25);
    expect(f.rate).toBe(1);
    expect(f.stretchRate).toBeCloseTo(1.2);
    expect(f.fits).toBe(true);
    expect(f.steps.join(' ')).toMatch(/Stretched 1\.20x with the pitch kept/);
  });
  it('uses the voice first, and stretches only for what is left', () => {
    // needs 8 -> 5 s = 1.6x: voice 1.25x, then stretch 1.28x would be needed but the limit is 1.25x -> 1.5625x total, still short of 1.6
    const f = planSpeechFit({ speed: 1, speedMax: 2, audioSec: 8, timing: null, target: { availableSec: 5 }, maxStretch: 1.25 });
    expect(f.rate).toBeCloseTo(1.25);
    expect(f.stretchRate).toBeCloseTo(1.25);
    expect(f.fits).toBe(false);
    expect(f.warning).toMatch(/Nothing was cut off/);
    const g = planSpeechFit({ speed: 1, speedMax: 2, audioSec: 7, timing: null, target: { availableSec: 5 }, maxStretch: 1.25 });
    expect(g.rate).toBeCloseTo(1.25); expect(g.stretchRate).toBeCloseTo(1.12); expect(g.fits).toBe(true);
  });
  it('never stretches past the configured maximum, and 1 turns it off', () => {
    expect(planSpeechFit({ speed: 1, speedMax: 1, audioSec: 10, timing: null, target: { availableSec: 5 }, maxStretch: 1.1 }).stretchRate).toBeCloseTo(1.1);
    expect(planSpeechFit({ speed: 1, speedMax: 1, audioSec: 10, timing: null, target: { availableSec: 5 }, maxStretch: 1 }).stretchRate).toBe(1);
  });
  it('extends the scene (when allowed) only after stretching has used its share', () => {
    const f = planSpeechFit({ speed: 1, speedMax: 1, audioSec: 7, timing: null, target: { availableSec: 5, canExtend: true }, maxStretch: 1.25, allowExtendSec: 5 });
    expect(f.stretchRate).toBeCloseTo(1.25);
    expect(f.extendSec).toBeCloseTo(7 / 1.25 - 5);
    expect(f.fits).toBe(true);
  });
  it('is described to the person', () => {
    const f = planSpeechFit({ speed: 1, speedMax: 1, audioSec: 6, timing: null, target: { availableSec: 5 }, maxStretch: 1.25 });
    expect(describeFit(f, { audioSec: 6, target: { availableSec: 5 } }).chips).toContain('Stretched 1.20× (pitch kept)');
  });
  it('scaleTiming moves every word and caption time by the same factor', () => {
    const t = scaleTiming({ speechStartSec: 1, speechEndSec: 5, words: [{ word: 'a', startSec: 1, endSec: 2 }], captions: [{ text: 'a', startSec: 1, endSec: 5 }] }, 1.25);
    expect(t.speechEndSec).toBeCloseTo(4); expect(t.words[0].endSec).toBeCloseTo(1.6); expect(t.captions[0].startSec).toBeCloseTo(0.8);
    expect(scaleTiming(null, 1.25)).toBeNull();
  });

  it('holds the last frame or plays the video again, only inside the allowed growth, and says so', () => {
    const t = { availableSec: 6, canTrim: false, canExtend: true };
    const frozen = planSpeechFit({ ...base, speed: 1, speedMax: 1, maxSpeedUp: 1, audioSec: 9, target: t, allowExtendSec: 5, hold: 'freeze' });
    expect(frozen).toMatchObject({ fits: true, hold: 'freeze' });
    expect(frozen.extendSec).toBeCloseTo(3);
    expect(frozen.steps.join(' ')).toMatch(/Last frame held 3\.00s/);
    const looped = planSpeechFit({ ...base, speed: 1, speedMax: 1, maxSpeedUp: 1, audioSec: 9, target: t, allowExtendSec: 5, hold: 'loop' });
    expect(looped.hold).toBe('loop');
    expect(looped.steps.join(' ')).toMatch(/plays again from the start for 3\.00s/);
    const tooLong = planSpeechFit({ ...base, speed: 1, speedMax: 1, maxSpeedUp: 1, audioSec: 12, target: t, allowExtendSec: 2, hold: 'freeze' });
    expect(tooLong.fits).toBe(false);
    expect(tooLong.extendSec).toBeCloseTo(2);
    expect(tooLong.warning).toMatch(/more than the 2\.0s the video may grow/);
    const fixed = planSpeechFit({ ...base, speed: 1, speedMax: 1, maxSpeedUp: 1, audioSec: 9, target: { ...t, canExtend: false }, allowExtendSec: 5, hold: 'freeze' });
    expect(fixed.fits).toBe(false);
    expect(fixed.hold).toBeUndefined();
  });
});
