import { describe, it, expect } from 'vitest';
import { planRipple } from '../speechRipple.js';
import { resolveSpeechTarget, withSceneLock } from '../speechTarget.js';

const scenes = [{ id: 'a', startSec: 0, endSec: 4 }, { id: 'b', startSec: 4, endSec: 9 }, { id: 'c', startSec: 9, endSec: 12 }];
const by = (r) => Object.fromEntries(r.updates.map((u) => [u.id, u]));

describe('planRipple (the speech timing plan\'s recomputeFrames, mapped onto timeline items)', () => {
  it('pushes every item after the extended scene later by the extension', () => {
    const r = planRipple({ scenes, sceneId: 'b', extendSec: 1.5, items: [
      { id: 'clipC', kind: 'clip', startSec: 9, endSec: 12 }, { id: 'title', kind: 'overlay', startSec: 10, endSec: 11 }, { id: 'cue', kind: 'cue', startSec: 9.5, endSec: 10.5 }, { id: 'xfade', kind: 'transition', startSec: 9 },
    ] });
    expect(r.extendSec).toBeCloseTo(1.5);
    const u = by(r);
    expect(u.clipC).toMatchObject({ startSec: 10.5, endSec: 13.5 });
    expect(u.title).toMatchObject({ startSec: 11.5, endSec: 12.5 });
    expect(u.cue.startSec).toBeCloseTo(11);
    expect(u.xfade.startSec).toBeCloseTo(10.5);
    expect(r.totalSec).toBeCloseTo(13.5);
  });
  it('leaves earlier items alone', () => {
    const r = planRipple({ scenes, sceneId: 'b', extendSec: 2, items: [{ id: 'clipA', kind: 'clip', startSec: 0, endSec: 4 }, { id: 'capA', kind: 'caption', startSec: 1, endSec: 2 }] });
    expect(r.updates).toEqual([]);
  });
  it('a layer inside the scene that ends with it ends with its new end; a shorter one stays', () => {
    const r = planRipple({ scenes, sceneId: 'b', extendSec: 1, items: [{ id: 'lower', kind: 'overlay', startSec: 5, endSec: 9 }, { id: 'badge', kind: 'overlay', startSec: 5, endSec: 6 }] });
    const u = by(r);
    expect(u.lower).toMatchObject({ startSec: 5, endSec: 10 });
    expect(u.badge).toBeUndefined();
  });
  it('a layer that spans the scene stretches with it; a clip that spans it (music) cannot and is reported', () => {
    const r = planRipple({ scenes, sceneId: 'b', extendSec: 1, items: [{ id: 'logo', kind: 'overlay', startSec: 0, endSec: 12 }, { id: 'music', kind: 'clip', startSec: 0, endSec: 12 }] });
    expect(by(r).logo).toMatchObject({ endSec: 13 });
    expect(by(r).music).toBeUndefined();
    expect(r.notes.join(' ')).toMatch(/"music" runs across this scene and cannot be stretched/);
  });
  it('does nothing for no extension or an unknown scene', () => {
    expect(planRipple({ scenes, sceneId: 'b', extendSec: 0, items: [{ id: 'x', kind: 'clip', startSec: 9, endSec: 10 }] }).updates).toEqual([]);
    expect(planRipple({ scenes, sceneId: 'zz', extendSec: 2, items: [{ id: 'x', kind: 'clip', startSec: 9, endSec: 10 }] }).updates).toEqual([]);
  });
});

describe('a scene in the middle can be extended only when the host can ripple', () => {
  const mid = { videoSec: 12, selection: { startSec: 4, endSec: 9, label: 'clip' }, voiceovers: [] };
  it('not without ripple support (older rule: the video grows only at its end)', () => expect(resolveSpeechTarget(mid).canExtend).toBe(false));
  it('with ripple support', () => {
    const t = resolveSpeechTarget({ ...mid, canRipple: true });
    expect(t.canExtend).toBe(true);
    expect(withSceneLock(t, true).canExtend).toBe(false); // the scene lock still wins
    expect(withSceneLock(t, false).canExtend).toBe(true);
  });
  it('never for a playhead-only position (no scene to grow)', () => expect(resolveSpeechTarget({ videoSec: 12, playheadSec: 3, voiceovers: [{ startSec: 8, endSec: 10 }], canRipple: true }).canExtend).toBe(false));
});
