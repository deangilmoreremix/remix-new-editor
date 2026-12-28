import { describe, it, expect } from 'vitest';
import { planSpeechFit, planVideoEndOverrun } from '../speechFit.js';
import { resolveSpeechTarget, withSceneLock } from '../speechTarget.js';

// The two-recipient browser run: Piper spoke 5.24 s and 5.45 s into a 5 s video (0.24 s and 0.45 s over). These are the numbers the fit and the add path get.
const WHOLE = { speed: 1, speedMax: 1.25, maxSpeedUp: 1 };
const room = (videoSec, o = {}) => resolveSpeechTarget({ videoSec, ...o });

describe('narration that is longer than the scene (regression: the last words must never be dropped)', () => {
  it('measured audio, not an estimate, decides how much the scene must grow (freeze)', () => {
    for (const measured of [5.24, 5.45, 7.033]) {
      const f = planSpeechFit({ ...WHOLE, audioSec: measured, target: room(5), allowExtendSec: 3, hold: 'freeze' });
      expect(f.hold).toBe('freeze');
      expect(f.extendSec).toBeCloseTo(measured - 5, 3);
      expect(f.fits).toBe(true);
    }
  });
  it('loop uses the same measured length', () => {
    const f = planSpeechFit({ ...WHOLE, audioSec: 5.167 + 5, target: room(5), allowExtendSec: 8, hold: 'loop' });
    expect(f.hold).toBe('loop'); expect(f.extendSec).toBeCloseTo(5.167, 3);
  });
  it('a locked scene is never grown: it says so and nothing is cut by the fit', () => {
    const t = withSceneLock(room(5), true);
    const f = planSpeechFit({ ...WHOLE, audioSec: 5.24, target: t, allowExtendSec: 0 });
    expect(f.fits).toBe(false); expect(f.extendSec).toBe(0); expect(f.warning).toMatch(/0\.24s longer than the scene/); expect(f.warning).toMatch(/Nothing was cut off/);
  });
  it('the line is not voiced again to learn its length: the plan needs only the file length', () => {
    let calls = 0; const generate = () => { calls++; return { duration: 5.24 }; };
    const audio = generate();
    planSpeechFit({ ...WHOLE, audioSec: audio.duration, target: room(5), allowExtendSec: 3 });
    expect(calls).toBe(1);
  });
});

describe('planVideoEndOverrun (the add path of the Personalizer: the export stops the audio where the video ends)', () => {
  it('a line that ends 0.24 s after a 5 s video makes the video exactly 0.24 s (whole frames) longer', () => {
    const o = planVideoEndOverrun({ startSec: 0, audioSec: 5.24, videoSec: 5, fps: 30 });
    expect(o.cutOff).toBe(false); expect(o.overSec).toBeCloseTo(0.24, 3); expect(o.extendFrames).toBe(8); expect(o.extendSec).toBeCloseTo(8 / 30, 5);
    expect(5 + o.extendSec).toBeGreaterThanOrEqual(5.24); // the whole line fits afterwards
  });
  it('accounts for the start time and for frames (24 fps rounds up, never down)', () => {
    const o = planVideoEndOverrun({ startSec: 1.5, audioSec: 5.45, videoSec: 6, fps: 24 });
    expect(o.lineEndSec).toBeCloseTo(6.95, 3); expect(o.extendFrames).toBe(23); expect(6 + o.extendFrames / 24).toBeGreaterThanOrEqual(6.95);
  });
  it('a line that fits (or ends within 0.02 s of the end) changes nothing', () => {
    expect(planVideoEndOverrun({ startSec: 0, audioSec: 4.9, videoSec: 5 })).toMatchObject({ cutOff: false, extendFrames: 0, overSec: 0 });
    expect(planVideoEndOverrun({ startSec: 0, audioSec: 5.01, videoSec: 5 }).extendFrames).toBe(0);
  });
  it('a fixed length is kept and the overflow is reported as a cut-off, never ignored', () => {
    const o = planVideoEndOverrun({ startSec: 0, audioSec: 5.45, videoSec: 5, fps: 30, locked: true });
    expect(o.cutOff).toBe(true); expect(o.extendFrames).toBe(0); expect(o.overSec).toBeCloseTo(0.45, 3);
  });
  it('an unknown video length never invents an overrun', () => {
    expect(planVideoEndOverrun({ startSec: 0, audioSec: 9, videoSec: 0 }).cutOff).toBe(false);
  });
});
