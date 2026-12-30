// FIT-009 approved picture, FIT-010 closing transition, FIT-014 fixed speech duration, FIT-033 fit after insertion.
import { describe, it, expect } from 'vitest';
import { planSpeechFit, fitAfterInsert, MIN_TRANSITION_SEC } from '../speechFit.js';
import { fitNarration } from '../../../../features/personalization/shared/personalization/localAI/fitting/durationFit';

const tg = (o = {}) => ({ availableSec: 5, canTrim: false, canExtend: true, ...o });
const base = { speed: 1, speedMax: 1, maxSpeedUp: 1, maxStretch: 1 };

describe('fixed speech duration (FIT-014)', () => {
  it('stretches a 6 s line to exactly 5 s with the pitch kept (rate 1.2)', () => {
    const r = planSpeechFit({ audioSec: 6, target: tg({ availableSec: 8 }), fixedSpeechSec: 5, ...base });
    expect(r.fixedSpeech).toMatchObject({ targetSec: 5, reachable: true });
    expect(r.stretchRate).toBeCloseTo(1.2, 5);
    expect(r.fits).toBe(true);
  });
  it('lengthens a short line (rate below 1) and trims measured silence first', () => {
    const timing = { speechStartSec: 0.4, speechEndSec: 3.4, verified: true, source: 'whisper' };
    const r = planSpeechFit({ audioSec: 4, timing, target: tg({ canTrim: true, availableSec: 8 }), fixedSpeechSec: 3.5, ...base });
    expect(r.trimStartSec).toBeCloseTo(0.35, 2);
    expect(r.stretchRate).toBeLessThan(1);
    expect(r.lengthSec / r.stretchRate).toBeCloseTo(3.5, 2);
  });
  it('refuses an unnatural length and changes nothing', () => {
    const r = planSpeechFit({ audioSec: 10, target: tg({ availableSec: 20 }), fixedSpeechSec: 4, ...base });
    expect(r.fits).toBe(false);
    expect(r.fixedSpeech.reachable).toBe(false);
    expect(r.stretchRate).toBe(1);
    expect(r.warning).toMatch(/1\.5x/);
  });
  it('says so when the fixed length does not fit the room', () => {
    const r = planSpeechFit({ audioSec: 6, target: tg({ availableSec: 4 }), fixedSpeechSec: 5, ...base });
    expect(r.fits).toBe(false);
    expect(r.warning).toMatch(/only has 4\.0 s/);
  });
});

describe('closing transition (FIT-010)', () => {
  it('reserves the fade, then shortens it (never below the minimum) when that makes the line fit', () => {
    const r = planSpeechFit({ audioSec: 4.6, target: tg({ availableSec: 5 }), transitionOutSec: 1, ...base });
    expect(r.fits).toBe(true);
    expect(r.transitionTrimSec).toBeCloseTo(0.6, 5);
    expect(r.transitionNewSec).toBeCloseTo(0.4, 5);
  });
  it('never removes the fade: a line that needs more than the slack stays flagged or extends', () => {
    const r = planSpeechFit({ audioSec: 5, target: tg({ availableSec: 5, canExtend: false }), transitionOutSec: 1, ...base });
    expect(r.transitionNewSec).toBeCloseTo(MIN_TRANSITION_SEC, 5);
    expect(r.fits).toBe(false);
  });
  it('does nothing without a transition', () => {
    const r = planSpeechFit({ audioSec: 4.6, target: tg({ availableSec: 5 }), ...base });
    expect(r.transitionTrimSec).toBeUndefined();
  });
});

describe('approved picture (FIT-009)', () => {
  it('covers the extra seconds only when a picture was chosen', () => {
    const w = planSpeechFit({ audioSec: 7, target: tg({ availableSec: 5 }), allowExtendSec: 5, hold: 'imagery', imagery: true, ...base });
    expect(w.hold).toBe('imagery');
    expect(w.extendSec).toBeCloseTo(2, 5);
    expect(w.fits).toBe(true);
    const n = planSpeechFit({ audioSec: 7, target: tg({ availableSec: 5 }), allowExtendSec: 5, hold: 'imagery', imagery: false, ...base });
    expect(n.hold).toBeUndefined(); // falls back to making the video longer, no picture the person did not approve
  });
  it('is bounded by the longest the video may grow', () => {
    const r = planSpeechFit({ audioSec: 12, target: tg({ availableSec: 5 }), allowExtendSec: 3, hold: 'imagery', imagery: true, ...base });
    expect(r.fits).toBe(false);
    expect(r.extendSec).toBe(3);
  });
  it('is never used for a locked scene', () => {
    const r = fitNarration({ speechSec: 7, trimmableSilenceSec: 0, sceneSec: 5, sceneLocked: true, maxSpeed: 1, maxExtendSec: 5, canFreeze: false, canLoopBroll: false, canInsertImagery: true, order: ['insert-imagery', 'flag'] });
    expect(r.imagerySec).toBe(0);
    expect(r.fits).toBe(false);
  });
});

describe('fit after insertion (FIT-033)', () => {
  it('reads the placed line against the scene end', () => {
    expect(fitAfterInsert({ startSec: 1, audioSec: 3, sceneEndSec: 6 })).toMatchObject({ fits: true });
    const bad = fitAfterInsert({ startSec: 1, audioSec: 6, sceneEndSec: 6 });
    expect(bad.fits).toBe(false);
    expect(bad.overSec).toBeCloseTo(1, 5);
    expect(bad.message).toMatch(/Check it/);
  });
  it('counts the closing fade as the limit when the line had to end before it', () => {
    const r = fitAfterInsert({ startSec: 0, audioSec: 5.4, sceneEndSec: 6, reserveSec: 0.4 });
    expect(r.fits).toBe(true);
    expect(r.limitSec).toBeCloseTo(5.6, 5);
  });
});
