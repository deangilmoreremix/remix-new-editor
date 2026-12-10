import { describe, it, expect } from 'vitest';
import { trackFromFrames, cleanTrack, smooth, trackPlan, planAt, simplify, segmentKeyframes, pathTravel, TRACK_MAX } from '../reframe.js';
import { normalizeEdit, blankEdit, editProject, followPlan } from '../editTools.js';
import { framingOffset, fillScale } from '../faceFrame.js';
import { faceFrame, hand } from './_visionFixtures.js';

// A speaker who walks from the left of the picture to the right over `n` frames.
const walk = (n = 20, { from = 0.25, to = 0.75, dt = 0.5 } = {}) => Array.from({ length: n }, (_, i) => faceFrame(i * dt, { cx: from + ((to - from) * i) / (n - 1) }));
const SRC = 16 / 9; const DST = 9 / 16;

describe('the track', () => {
  it('records where the face was, with a hand box beside it', () => {
    const track = trackFromFrames(walk(10));
    expect(track).toHaveLength(10);
    expect(track[0]).toHaveLength(8);
    expect(track[0][1]).toBeLessThan(track[9][1]);
    // [t, faceX, faceY, faceH, boxX, boxY, boxW, boxH]; with no hands the box is the face.
    expect(track[3][4]).toBeCloseTo(track[3][1], 2);
  });

  it('widens the box to hold a hand that is in view', () => {
    const frames = walk(10).map((f, i) => (i === 4 ? { ...f, hands: [hand({ x: 0.9, y: 0.8 })] } : f));
    const t = trackFromFrames(frames);
    expect(t[4][6]).toBeGreaterThan(t[3][6]);
  });

  it('is null when the face was found too rarely to follow', () => {
    const frames = walk(10).map((f, i) => (i % 5 ? { ...f, faces: [] } : f));
    expect(trackFromFrames(frames)).toBeNull();
    expect(trackFromFrames([])).toBeNull();
  });

  it('keeps a long track to a storable size', () => {
    const t = trackFromFrames(walk(900, { dt: 0.1 }));
    expect(t.length).toBe(TRACK_MAX);
    expect(t[0][0]).toBeLessThan(t[t.length - 1][0]);
  });

  it('cleans a stored track and drops a broken one', () => {
    const ok = [[0, .5, .4, .3, .5, .4, .2, .3], [1, .5, .4, .3, .5, .4, .2, .3], [2, .5, .4, .3, .5, .4, .2, .3], [3, .5, .4, .3, .5, .4, .2, .3]];
    expect(cleanTrack(ok)).toHaveLength(4);
    expect(cleanTrack([...ok].reverse())[0][0]).toBe(0); // sorted by time
    expect(cleanTrack([...ok, ['a', 1]])).toHaveLength(4);
    expect(cleanTrack(ok.slice(0, 2))).toBeNull(); expect(cleanTrack('x')).toBeNull(); expect(cleanTrack(null)).toBeNull();
  });
});

describe('smoothing', () => {
  it('removes a one-off jump and a wobble, and keeps a real move', () => {
    const jump = [0.5, 0.5, 0.5, 0.9, 0.5, 0.5, 0.5];
    expect(Math.max(...smooth(jump))).toBeLessThan(0.55);
    const wobble = [0.5, 0.505, 0.495, 0.5, 0.505, 0.495];
    expect(new Set(smooth(wobble)).size).toBe(1);
    const real = Array.from({ length: 10 }, (_, i) => 0.3 + i * 0.05);
    const s = smooth(real);
    expect(s[9] - s[0]).toBeGreaterThan(0.3);
  });
  it('leaves tiny inputs alone', () => { expect(smooth([0.4])).toEqual([0.4]); expect(smooth([])).toEqual([]); });
});

describe('the plan for a shape', () => {
  it('follows the speaker across the picture', () => {
    const plan = trackPlan(trackFromFrames(walk()), { srcAspect: SRC, dstAspect: DST });
    // The face moves right, so the picture moves left to keep it in the window.
    expect(plan[0].x).toBeGreaterThan(plan[plan.length - 1].x);
    expect(plan[0].x).toBeGreaterThan(0); expect(plan[plan.length - 1].x).toBeLessThan(0);
    expect(pathTravel(plan)).toBeGreaterThan(20);
  });

  it('never pushes the picture past its own edge', () => {
    const plan = trackPlan(trackFromFrames(walk(20, { from: 0.02, to: 0.98 })), { srcAspect: SRC, dstAspect: DST });
    const max = ((SRC / DST - 1) / 2) * 100;
    plan.forEach((p) => expect(Math.abs(p.x)).toBeLessThanOrEqual(max + 0.01));
  });

  it('matches the still framing when the speaker does not move', () => {
    const still = trackFromFrames(walk(12, { from: 0.3, to: 0.3 }));
    const plan = trackPlan(still, { srcAspect: SRC, dstAspect: DST });
    const one = framingOffset({ x: 0.3, y: plan.length ? still[0][2] : 0.42 }, { srcAspect: SRC, dstAspect: DST });
    expect(plan[5].x).toBeCloseTo(one.x, 0);
    expect(pathTravel(plan)).toBeLessThan(0.5);
  });

  it('zooms in on a small face when asked, never past the limit', () => {
    const small = trackFromFrames(Array.from({ length: 12 }, (_, i) => faceFrame(i, { w: 0.07, h: 0.1 })));
    const off = trackPlan(small, { srcAspect: SRC, dstAspect: DST });
    const on = trackPlan(small, { srcAspect: SRC, dstAspect: DST, autoZoom: true });
    expect(off[0].scale).toBe(1); expect(on[0].scale).toBeGreaterThan(1.2); expect(on[0].scale).toBeLessThanOrEqual(1.6);
  });

  it('keeps the chosen zoom as the floor', () => {
    const plan = trackPlan(trackFromFrames(walk(12)), { srcAspect: SRC, dstAspect: DST, zoom: 1.5, autoZoom: true });
    plan.forEach((p) => expect(p.scale).toBeGreaterThanOrEqual(1.5));
  });

  it('zooms out of the way of the hands when it follows them too', () => {
    const frames = walk(12, { from: 0.4, to: 0.4 }).map((f) => ({ ...f, hands: [hand({ x: 0.75, y: 0.8 })] }));
    const track = trackFromFrames(frames);
    const faceOnly = trackPlan(track, { srcAspect: SRC, dstAspect: DST, zoom: 2 });
    const withHands = trackPlan(track, { srcAspect: SRC, dstAspect: DST, zoom: 2, hands: true });
    expect(faceOnly[0].scale).toBe(2); expect(withHands[0].scale).toBeLessThan(2);
    expect(withHands[0].x).not.toBe(faceOnly[0].x);
  });

  it('is null without a usable track or shape', () => {
    expect(trackPlan(null, { srcAspect: SRC, dstAspect: DST })).toBeNull();
    expect(trackPlan(trackFromFrames(walk()), { srcAspect: 0, dstAspect: DST })).toBeNull();
  });

  it('reads a value between rows and holds past the ends', () => {
    const plan = [{ t: 0, x: 0, y: 0, scale: 1 }, { t: 10, x: 10, y: -10, scale: 2 }];
    expect(planAt(plan, 5)).toMatchObject({ x: 5, y: -5, scale: 1.5 });
    expect(planAt(plan, -3).x).toBe(0); expect(planAt(plan, 99).x).toBe(10); expect(planAt([], 1)).toBeNull();
  });
});

describe('keyframes for a piece of the recording', () => {
  const plan = trackPlan(trackFromFrames(walk(20)), { srcAspect: SRC, dstAspect: DST });

  it('starts at 0 and ends at the length of the piece, in seconds from the clip start', () => {
    const kf = segmentKeyframes(plan, 2, 8);
    expect(kf.x[0].t).toBe(0); expect(kf.x[kf.x.length - 1].t).toBe(6);
    expect(kf.x.every((k) => k.easing === 'linear')).toBe(true);
    expect(kf.y.length).toBeGreaterThanOrEqual(2); expect(kf.scale.length).toBeGreaterThanOrEqual(2);
  });

  it('agrees with the plan at the piece\'s own start, however it was cut', () => {
    const kf = segmentKeyframes(plan, 3.3, 7.7);
    expect(kf.x[0].v).toBeCloseTo(planAt(plan, 3.3).x, 1);
    expect(kf.x[kf.x.length - 1].v).toBeCloseTo(planAt(plan, 7.7).x, 1);
  });

  it('drops keyframes that lie on a straight line', () => {
    const line = Array.from({ length: 8 }, (_, i) => ({ t: i, v: i * 2, easing: 'linear' }));
    expect(simplify(line, 0.01)).toHaveLength(2);
    const bend = [{ t: 0, v: 0 }, { t: 1, v: 5 }, { t: 2, v: 0 }];
    expect(simplify(bend, 0.01)).toHaveLength(3);
  });

  it('is null for an empty piece', () => { expect(segmentKeyframes(plan, 5, 5)).toBeNull(); expect(segmentKeyframes([], 0, 3)).toBeNull(); });
});

describe('in the edit', () => {
  const main = { src: 'blob:main', duration: 20, width: 1920, height: 1080 };
  const track = trackFromFrames(walk(20, { dt: 1 }));
  const edit = (look, rest = {}) => normalizeEdit({ ...blankEdit(), ...rest, look: { ...blankEdit().look, ...look } });
  const items = (e) => editProject({ main, edit: e }).project.tracks[0].items;

  it('keeps a good track and drops a broken one', () => {
    expect(edit({ follow: true, track }).look).toMatchObject({ follow: true, followHands: false, autoZoom: false });
    expect(edit({ follow: true, track }).look.track).toHaveLength(20);
    expect(edit({ follow: true, track: [[1, 2]] }).look.track).toBeNull();
    expect(edit({}).look).toMatchObject({ follow: false, track: null });
  });

  it('puts moving keyframes on the recording for a chosen shape', () => {
    const item = items(edit({ aspect: '9:16', follow: true, track }))[0];
    expect(item.transform).toMatchObject({ x: 0, y: 0, fit: 'contain' });
    expect(item.transform.scale).toBeCloseTo(fillScale(SRC, DST), 2);
    expect(item.keyframes.x.length).toBeGreaterThanOrEqual(2);
    expect(item.keyframes.x[0].v).toBeGreaterThan(item.keyframes.x[item.keyframes.x.length - 1].v);
  });

  it('plays each cut piece from its own place in the track', () => {
    const e = edit({ aspect: '9:16', follow: true, track }, { cuts: [[6, 10]] });
    const [a, b] = items(e);
    expect(a.keyframes.x[a.keyframes.x.length - 1].t).toBeCloseTo(6, 1);
    // The second piece starts at source second 10: its first keyframe is where the speaker was then.
    const plan = followPlan(e.look, DST, SRC);
    expect(b.keyframes.x[0].t).toBe(0);
    expect(b.keyframes.x[0].v).toBeCloseTo(plan.find((p) => p.t >= 10).x, 0);
  });

  it('does nothing for the recording\'s own shape, a turned picture, or when it is off', () => {
    expect(items(edit({ aspect: 'auto', follow: true, track }))[0].keyframes).toBeUndefined();
    expect(items(edit({ aspect: '9:16', rotate: 90, follow: true, track }))[0].keyframes).toBeUndefined();
    expect(items(edit({ aspect: '9:16', follow: false, track }))[0].keyframes).toBeUndefined();
  });

  it('goes before the still framing when both are on', () => {
    const item = items(edit({ aspect: '9:16', follow: true, track, faceFrame: true, focal: { x: 0.2, y: 0.5 } }))[0];
    expect(item.transform.x).toBe(0); expect(item.keyframes).toBeDefined();
  });

  it('does not move an intro clip', () => {
    const e = edit({ aspect: '9:16', follow: true, track }); e.before = { src: 'blob:intro', duration: 3 };
    const it2 = items(e);
    expect(it2[0].src).toBe('blob:intro'); expect(it2[0].keyframes).toBeUndefined(); expect(it2[1].keyframes).toBeDefined();
  });

  it('plays the keyframes the composition understands (seconds, % of the frame, scale)', async () => {
    const { valuesAt } = await import('../../editor/remotion/keyframes.js');
    const item = items(edit({ aspect: '9:16', follow: true, track }))[0];
    const kf = { x: item.keyframes.x, y: item.keyframes.y, scale: item.keyframes.scale };
    const v0 = valuesAt(kf, 0); const v1 = valuesAt(kf, 19);
    expect(Number.isFinite(v0.x)).toBe(true); expect(v0.x).toBeGreaterThan(v1.x); expect(v0.scale).toBeGreaterThanOrEqual(1);
  });
});
