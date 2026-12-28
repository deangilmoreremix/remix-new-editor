import { describe, it, expect } from 'vitest';
import {
  handBox, palmCentre, handCutOff, pointing, visibilityTimeline, handReport, pointEvents, subjectBox, fitsWindow, HAND_LIMITS,
} from '../handCoach.js';
import { shoulderTilt, headLean, poseReport, mainPose } from '../poseCoach.js';
import { hand, body } from './_visionFixtures.js';

const fr = (t, ...hands) => ({ t, faces: [], hands, poses: [] });
const POINT = { index: true, middle: false, ring: false, pinky: false };
const FIST = { index: false, middle: false, ring: false, pinky: false };

describe('one hand', () => {
  it('finds the box and the middle of the palm', () => {
    const h = hand({ x: 0.5, y: 0.8 });
    const b = handBox(h.pts);
    expect(b.y0).toBeLessThan(0.65); expect(b.cx).toBeGreaterThan(0.4); expect(b.cx).toBeLessThan(0.6);
    expect(palmCentre(h.pts).y).toBeLessThan(0.8);
    expect(handBox([])).toBeNull();
  });

  it('knows a hand cut off by the edge, with a hand wholly inside as fine', () => {
    expect(handCutOff(hand({ x: 0.5, y: 0.8 }).pts)).toBe(false);
    expect(handCutOff(hand({ x: 0.5, y: 1.02 }).pts)).toBe(true);
    expect(handCutOff(hand({ x: 0.01, y: 0.8 }).pts)).toBe(true);
  });

  it('knows pointing: the index out, the other fingers curled', () => {
    const p = pointing(hand({ fingers: POINT }).pts);
    expect(p).not.toBeNull();
    expect(p.angle).toBeCloseTo(-90, 0); // straight up the picture
    expect(p.toward.y).toBeLessThan(p.at.y);
    expect(pointing(hand({ fingers: FIST }).pts)).toBeNull();
    expect(pointing(hand({}).pts)).toBeNull(); // open hand
    expect(pointing([])).toBeNull();
  });

  it('keeps the spot inside the picture', () => {
    const p = pointing(hand({ x: 0.5, y: 0.25, fingers: POINT }).pts);
    expect(p.toward.y).toBeGreaterThanOrEqual(0); expect(p.at.x).toBeLessThanOrEqual(1);
  });
});

describe('the hand timeline', () => {
  it('merges runs of the same state and ends where the recording ends', () => {
    const frames = [fr(0), fr(1), fr(2, hand()), fr(3, hand()), fr(4, hand({ y: 1.05 })), fr(5)];
    const tl = visibilityTimeline(frames, { duration: 6 });
    expect(tl.map((s) => s.state)).toEqual(['none', 'visible', 'cut', 'none']);
    expect(tl[0].start).toBe(0); expect(tl[tl.length - 1].end).toBe(6);
    expect(visibilityTimeline([])).toEqual([]);
  });
});

describe('the hand report', () => {
  const still = Array.from({ length: 12 }, (_, i) => fr(i * 0.5, hand({ x: 0.5, y: 0.8 })));
  const waving = Array.from({ length: 12 }, (_, i) => fr(i * 0.5, hand({ x: i % 2 ? 0.2 : 0.8, y: 0.8 })));

  it('sees hands that stay still', () => {
    const r = handReport(still);
    expect(r.share).toBe(1); expect(r.movement.level).toBe('still');
    expect(r.cut.share).toBe(0);
  });

  it('flags a lot of movement, and where the most was', () => {
    const r = handReport(waving);
    expect(r.movement.level).toBe('excessive'); expect(r.movement.peakAt).toBeGreaterThan(0);
    expect(r.notes.join(' ')).toMatch(/move a lot/);
  });

  it('lets the movement limits be changed', () => {
    expect(handReport(waving, { limits: { excessive: 99, busy: 98 } }).movement.level).not.toBe('excessive');
  });

  it('flags hands cut off at the edge, with the times', () => {
    const frames = Array.from({ length: 10 }, (_, i) => fr(i * 0.5, hand({ y: i >= 4 ? 1.04 : 0.8 })));
    const r = handReport(frames);
    expect(r.cut.share).toBeGreaterThan(0.5); expect(r.cut.times.length).toBeGreaterThan(0);
    expect(r.notes.join(' ')).toMatch(/cut off/);
  });

  it('says so when no hands were seen', () => {
    const r = handReport([fr(0), fr(1), fr(2)]);
    expect(r.seen).toBe(0); expect(r.notes[0]).toMatch(/No hands/); expect(r.movement).toBeNull();
  });

  it('counts the gestures the model named, ignoring weak ones', () => {
    const g = (name, score) => hand({ gesture: { name, score } });
    const frames = [fr(0, g('Thumb_Up', 0.9)), fr(1, g('Thumb_Up', 0.8)), fr(2, g('Open_Palm', 0.9)), fr(3, g('Victory', 0.3)), fr(4, g('None', 0.9))];
    expect(handReport(frames).gestures).toEqual([{ name: 'Thumb_Up', count: 2 }, { name: 'Open_Palm', count: 1 }]);
  });

  it('does not measure speed across a long gap in the frames', () => {
    const frames = [fr(0, hand({ x: 0.1 })), fr(30, hand({ x: 0.9 }))];
    expect(handReport(frames).movement).toBeNull();
  });
});

describe('pointing events', () => {
  it('finds a point that is held, with its spot and direction', () => {
    const frames = Array.from({ length: 10 }, (_, i) => fr(i * 0.2, hand({ fingers: i >= 3 && i <= 7 ? POINT : FIST })));
    const ev = pointEvents(frames);
    expect(ev).toHaveLength(1);
    expect(ev[0].start).toBeCloseTo(0.6); expect(ev[0].end).toBeCloseTo(1.4);
    expect(ev[0].at.x).toBeGreaterThan(0); expect(ev[0].toward.y).toBeLessThan(ev[0].at.y);
  });
  it('ignores a flick that is not held long enough', () => {
    const frames = Array.from({ length: 10 }, (_, i) => fr(i * 0.5, hand({ fingers: i === 4 ? POINT : FIST })));
    expect(pointEvents(frames, { ...HAND_LIMITS, pointHold: 0.8 })).toEqual([]);
  });
  it('is reported in the hand notes', () => {
    const frames = Array.from({ length: 8 }, (_, i) => fr(i * 0.3, hand({ fingers: POINT })));
    expect(handReport(frames).notes.join(' ')).toMatch(/pointed once/);
  });
});

describe('cropping around the speaker', () => {
  const faceBox = (f) => ({ x0: 0.4, y0: 0.2, x1: 0.6, y1: 0.5, cx: 0.5, cy: 0.35 });
  it('adds the hands in view to the face box', () => {
    const frames = [fr(0, hand({ x: 0.8, y: 0.8 }))];
    const b = subjectBox(frames, 0, { hands: true, faceBoxOf: faceBox });
    expect(b.x1).toBeGreaterThan(0.8); expect(b.y1).toBeGreaterThanOrEqual(0.8); expect(b.x0).toBe(0.4);
  });
  it('is just the face with hands off', () => {
    expect(subjectBox([fr(0, hand())], 0, { hands: false, faceBoxOf: faceBox })).toMatchObject({ x0: 0.4, x1: 0.6 });
  });
  it('carries a hand that just left the frame for a moment, not for long', () => {
    const frames = [fr(0, hand({ x: 0.85, y: 0.8 })), fr(0.5), fr(3)];
    expect(subjectBox(frames, 1, { hands: true, carry: 1, faceBoxOf: faceBox }).x1).toBeGreaterThan(0.8);
    expect(subjectBox(frames, 2, { hands: true, carry: 1, faceBoxOf: faceBox }).x1).toBe(0.6);
  });
  it('is null with nothing to frame', () => { expect(subjectBox([fr(0)], 0, { hands: true })).toBeNull(); });

  it('says whether the speaker fits the tall window', () => {
    // A 16:9 recording cropped to 9:16 shows 0.316 of its width.
    const narrow = { x0: 0.45, x1: 0.6, y0: 0.2, y1: 0.7 };
    const wide = { x0: 0.2, x1: 0.8, y0: 0.2, y1: 0.7 };
    expect(fitsWindow([narrow], { srcAspect: 16 / 9, dstAspect: 9 / 16 }).fits).toBe(true);
    const r = fitsWindow([narrow, wide], { srcAspect: 16 / 9, dstAspect: 9 / 16 });
    expect(r.fits).toBe(false); expect(r.share).toBe(0.5);
    expect(fitsWindow([wide], { srcAspect: 16 / 9, dstAspect: 1 }).fits).toBe(false);
    expect(fitsWindow([], { srcAspect: 16 / 9, dstAspect: 1 }).fits).toBe(true);
  });
});

describe('posture', () => {
  it('measures shoulder tilt', () => {
    expect(shoulderTilt(body().pts)).toBe(0);
    expect(shoulderTilt(body({ left: 0.78, right: 0.84 }).pts)).toBeGreaterThan(0);
    expect(shoulderTilt(body({ left: 0.84, right: 0.78 }).pts)).toBeLessThan(0);
  });
  it('is null when a shoulder is not seen', () => {
    const b = body(); b.pts[11] = { ...b.pts[11], v: 0.1 };
    expect(shoulderTilt(b.pts)).toBeNull();
  });
  it('measures how far the head sits from over the shoulders', () => {
    expect(headLean(body().pts)).toBe(0);
    expect(headLean(body({ noseX: 0.7 }).pts)).toBeGreaterThan(0.5);
  });

  const frames = (make) => Array.from({ length: 10 }, (_, i) => ({ t: i, poses: [make(i)], faces: [], hands: [] }));
  it('likes level shoulders near the middle', () => {
    const r = poseReport(frames(() => body()));
    expect(r.state).toBe('ok'); expect(r.tilt.state).toBe('level'); expect(r.lean.state).toBe('centred'); expect(r.centre.state).toBe('centred');
    expect(r.notes[0]).toMatch(/level/);
  });
  it('flags sloping shoulders, a leaning head and an off-centre seat', () => {
    expect(poseReport(frames(() => body({ left: 0.74, right: 0.88 }))).tilt.state).toBe('tilted');
    expect(poseReport(frames(() => body({ noseX: 0.72 }))).lean.state).toBe('leaning');
    expect(poseReport(frames(() => body({ sx: [0.65, 0.95], noseX: 0.8 }))).centre.state).toBe('off-centre');
  });
  it('is not sure when the shoulders are rarely in view', () => {
    const r = poseReport([{ t: 0, poses: [], faces: [], hands: [] }, { t: 1, poses: [], faces: [], hands: [] }, { t: 2, poses: [body()], faces: [], hands: [] }]);
    expect(r.state).toBe('unsure');
  });
  it('picks the first body in a frame', () => {
    expect(mainPose({ poses: [body()] })).not.toBeNull(); expect(mainPose({ poses: [] })).toBeNull();
  });
});
