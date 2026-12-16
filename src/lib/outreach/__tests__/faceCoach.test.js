import { describe, it, expect } from 'vitest';
import {
  headAngles, rollFromLandmarks, smileScore, blinkScore, countBlinks, faceReport, readingDirection,
  frameScore, bestFrames, liveHints, cameraAdvice, mainFace, FACE_LIMITS,
} from '../faceCoach.js';
import { gazeVector, gazeOf } from '../faceFrame.js';
import { face, faceRead, faceFrame, poseMatrix } from './_visionFixtures.js';

const seq = (n, make, dt = 0.5) => Array.from({ length: n }, (_, i) => make(i, i * dt));

describe('head angles from the matrix', () => {
  it('reads zero for a head facing the camera', () => {
    expect(headAngles(poseMatrix())).toEqual({ yaw: 0, pitch: 0, roll: 0 });
  });
  it('recovers known yaw, pitch and roll', () => {
    const a = headAngles(poseMatrix({ yaw: 25, pitch: -15, roll: 12 }));
    expect(a.yaw).toBeCloseTo(25, 0); expect(a.pitch).toBeCloseTo(-15, 0); expect(a.roll).toBeCloseTo(12, 0);
  });
  it('ignores a scale on the matrix', () => {
    const a = headAngles(poseMatrix({ yaw: 30, scale: 7.5 }));
    expect(a.yaw).toBeCloseTo(30, 0);
  });
  it('returns null for anything that is not a 4×4 matrix', () => {
    expect(headAngles(null)).toBeNull(); expect(headAngles([1, 2, 3])).toBeNull(); expect(headAngles(Array(16).fill(NaN))).toBeNull();
  });
});

describe('sideways tilt from the eyes', () => {
  it('is 0 for a level face and follows a tilt', () => {
    expect(rollFromLandmarks(face())).toBeCloseTo(0, 1);
    expect(rollFromLandmarks(face({ roll: 15 }))).toBeCloseTo(15, 0);
    expect(rollFromLandmarks(face({ roll: -9 }))).toBeCloseTo(-9, 0);
  });
  it('takes the picture shape into account', () => {
    // The same normalised points are a flatter line in a wide picture: tilt is measured in pixels.
    const wide = rollFromLandmarks(face({ roll: 20 }), 1920, 1080);
    const square = rollFromLandmarks(face({ roll: 20 }), 1000, 1000);
    expect(wide).toBeLessThan(square);
  });
  it('is null without the eye points', () => { expect(rollFromLandmarks([])).toBeNull(); });
});

describe('expressions', () => {
  it('averages the two sides, and is null when the scores are missing', () => {
    expect(smileScore({ mouthSmileLeft: 0.2, mouthSmileRight: 0.6 })).toBeCloseTo(0.4);
    expect(blinkScore({ eyeBlinkLeft: 1, eyeBlinkRight: 0.5 })).toBeCloseTo(0.75);
    expect(smileScore({})).toBeNull(); expect(blinkScore(undefined)).toBeNull();
  });
});

describe('blinks', () => {
  const series = (pattern, dt = 0.1) => pattern.split('').map((c, i) => ({ t: i * dt, closed: c === 'x' ? true : c === 'o' ? false : null }));
  it('counts short closings between open eyes and gives a rate', () => {
    const r = countBlinks(series('oooxxooooxooooxxxoo'));
    expect(r.count).toBe(3); expect(r.reliable).toBe(true);
    expect(r.perMinute).toBeGreaterThan(0);
  });
  it('does not count eyes that stay shut or a clip that ends closed', () => {
    expect(countBlinks(series('oooxxxxxxxxxxxoooo')).count).toBe(0); // 1.1 s closed: not a blink
  });
  it('says it cannot count when the frames are too far apart', () => {
    const r = countBlinks(series('oxoxoxox', 1));
    expect(r.reliable).toBe(false); expect(r.count).toBe(0); expect(r.perMinute).toBeNull();
  });
  it('skips frames where the face was not clear', () => {
    expect(countBlinks(series('oo__xo_oxoo')).count).toBe(2);
  });
});

describe('the face report', () => {
  const steady = seq(12, (i, t) => faceFrame(t, {}, { smile: 0.1 }));

  it('is not sure when the face was seen too rarely', () => {
    const r = faceReport([faceFrame(0, {}), faceFrame(1, null), faceFrame(2, null), faceFrame(3, null), faceFrame(4, null)]);
    expect(r.state).toBe('unsure'); expect(r.notes[0]).toMatch(/not sure/i);
  });

  it('reports a steady, centred face as fine, with no complaints', () => {
    const r = faceReport(steady);
    expect(r.state).toBe('ok'); expect(r.presence).toBe(1);
    expect(r.head.state).toBe('ok'); expect(r.absent).toEqual([]); expect(r.people.max).toBe(1);
    expect(r.position.advice).toEqual([]);
    expect(r.notes.join(' ')).not.toMatch(/tilted|left the picture|low in the picture/);
  });

  it('flags a face that left the picture, and when', () => {
    const frames = seq(14, (i, t) => (i >= 5 && i <= 8 ? faceFrame(t, null) : faceFrame(t, {})));
    const r = faceReport(frames);
    expect(r.absent).toHaveLength(1);
    expect(r.absent[0].start).toBeCloseTo(2.5); expect(r.absent[0].end).toBeCloseTo(4);
    expect(r.notes.join(' ')).toMatch(/left the picture around 0:02/);
  });

  it('does not flag one dropped frame as leaving', () => {
    const frames = seq(14, (i, t) => (i === 6 ? faceFrame(t, null) : faceFrame(t, {})), 0.2);
    expect(faceReport(frames).absent).toEqual([]);
  });

  it('notices more than one person', () => {
    const frames = seq(12, (i, t) => ({ ...faceFrame(t, {}), faces: i > 7 ? [faceRead({}), faceRead({ cx: 0.15, w: 0.1, h: 0.16 })] : [faceRead({})] }));
    const r = faceReport(frames);
    expect(r.people.max).toBe(2); expect(r.people.share).toBeCloseTo(4 / 12, 1);
    expect(r.notes.join(' ')).toMatch(/more than one face/i);
  });

  it('measures how often the presenter smiles', () => {
    const frames = seq(10, (i, t) => faceFrame(t, {}, { smile: i < 4 ? 0.8 : 0.05 }));
    expect(faceReport(frames).smile.percent).toBe(40);
  });

  it('counts blinks from the expression scores when frames are close together', () => {
    const closed = new Set([3, 4, 9, 14]);
    const frames = seq(20, (i, t) => faceFrame(t, {}, { blink: closed.has(i) ? 0.9 : 0.05 }), 0.1);
    const r = faceReport(frames);
    expect(r.blinks.reliable).toBe(true); expect(r.blinks.count).toBe(3);
  });

  it('flags a head tilted sideways', () => {
    const frames = seq(12, (i, t) => faceFrame(t, { roll: 16 }));
    const r = faceReport(frames);
    expect(r.head.state).toBe('tilted'); expect(r.head.roll).toBeCloseTo(16, 0);
    expect(r.notes.join(' ')).toMatch(/tilted sideways/);
  });

  it('flags a head turned away, from the matrix', () => {
    const frames = seq(12, (i, t) => faceFrame(t, {}, { yaw: 40 }));
    expect(faceReport(frames).head.state).toBe('turned');
  });

  it('suggests moving the camera up when the face sits low, and down when it sits high', () => {
    expect(faceReport(seq(12, (i, t) => faceFrame(t, { cy: 0.7 }))).position.advice.join(' ')).toMatch(/Raise the camera/);
    expect(faceReport(seq(12, (i, t) => faceFrame(t, { cy: 0.2 }))).position.advice.join(' ')).toMatch(/Lower or tilt the camera/);
  });

  it('says when the speaker is too far, too close, or off to one side', () => {
    expect(cameraAdvice({ faceHeight: 0.1, centerY: 0.4, centerX: 0.5 }).join(' ')).toMatch(/far from the camera/);
    expect(cameraAdvice({ faceHeight: 0.8, centerY: 0.4, centerX: 0.5 }).join(' ')).toMatch(/very close/);
    expect(cameraAdvice({ faceHeight: 0.3, centerY: 0.4, centerX: 0.8 }).join(' ')).toMatch(/right of the picture/);
    expect(cameraAdvice({ faceHeight: 0.3, centerY: 0.4, centerX: 0.5 })).toEqual([]);
  });

  it('lets the limits be changed', () => {
    const frames = seq(12, (i, t) => faceFrame(t, { roll: 6 }));
    expect(faceReport(frames).head.state).toBe('ok');
    expect(faceReport(frames, { limits: { tiltDeg: 4 } }).head.state).toBe('tilted');
  });
});

describe('where the reading eyes point (teleprompter)', () => {
  const v = (gazeH, gazeV, turn = 0) => gazeVector(face({ gazeH, gazeV, turn }));
  it('is close when the eyes stay near the lens', () => {
    expect(readingDirection(Array.from({ length: 6 }, () => v(0.5, 0.5))).state).toBe('close');
  });
  it('says far, below the lens, when the script sits low', () => {
    const r = readingDirection(Array.from({ length: 6 }, () => v(0.5, 0.95)));
    expect(r.state).not.toBe('close'); expect(r.note).toMatch(/below/); expect(r.down).toBeGreaterThan(0.2);
  });
  it('names the side in the picture', () => {
    const r = readingDirection(Array.from({ length: 6 }, () => v(0.95, 0.5)));
    expect(r.note).toMatch(/right of/);
  });
  it('is not sure with too few clear frames', () => {
    expect(readingDirection([v(0.5, 0.5)]).state).toBe('unsure');
  });
});

describe('best thumbnail frame', () => {
  const row = (opts, extra = {}, count = 1) => {
    const f = faceRead(opts, extra);
    const pts = f.pts;
    let x0 = 1; let x1 = 0; let y0 = 1; let y1 = 0;
    pts.forEach((p) => { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); });
    return { t: 0, face: f, box: { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }, angles: { yaw: extra.yaw || 0, pitch: 0, roll: opts.roll || 0 }, roll: opts.roll || 0, smile: f.blend.mouthSmileLeft, blink: f.blend.eyeBlinkLeft, count, gaze: gazeVector(pts) };
  };
  it('prefers open eyes, level head and facing the camera', () => {
    const good = frameScore(row({}));
    expect(good).toBeGreaterThan(0.6);
    expect(frameScore(row({}, { blink: 0.9 }))).toBeLessThan(good);
    expect(frameScore(row({ roll: 18 }))).toBeLessThan(good);
    expect(frameScore(row({}, { yaw: 40 }))).toBeLessThan(good);
    expect(frameScore(row({}, {}, 2))).toBeLessThan(good);
  });
  it('likes a smile a little and a face that sits well', () => {
    expect(frameScore(row({}, { smile: 0.8 }))).toBeGreaterThan(frameScore(row({}, { smile: 0 })));
    expect(frameScore(row({ cx: 0.9 }))).toBeLessThan(frameScore(row({})));
  });
  it('is null with no face', () => { expect(frameScore({ face: null })).toBeNull(); });
  it('picks the best frames, best first, apart in time', () => {
    const frames = seq(10, (i, t) => faceFrame(t, {}, { blink: i === 3 ? 0 : 0.9, smile: i === 3 ? 0.9 : 0 }), 1);
    const r = faceReport(frames);
    expect(r.best[0].t).toBe(3);
    const gaps = r.best.slice(1).every((b) => Math.abs(b.t - r.best[0].t) >= 1);
    expect(gaps).toBe(true);
    expect(bestFrames([], FACE_LIMITS)).toEqual([]);
  });
});

describe('live hints', () => {
  it('says nothing for a good frame', () => {
    expect(liveHints({ faces: [faceRead({})] })).toEqual([]);
  });
  it('says the face is out of the picture only after a moment', () => {
    expect(liveHints({ faces: [] }, { absentFor: 0.3 })).toEqual([]);
    expect(liveHints({ faces: [] }, { absentFor: 2 })[0].id).toBe('gone');
  });
  it('names the camera, tilt, turn and people problems', () => {
    const ids = (frame) => liveHints(frame).map((h) => h.id);
    expect(ids({ faces: [faceRead({ cy: 0.75 })] })).toContain('low');
    expect(ids({ faces: [faceRead({ roll: 20 })] })).toContain('tilt');
    expect(ids({ faces: [faceRead({}, { yaw: 40 })] })).toContain('turn');
    expect(ids({ faces: [faceRead({}), faceRead({ cx: 0.15, w: 0.1, h: 0.16 })] })).toContain('people');
    expect(ids({ faces: [faceRead({ cx: 0.1, w: 0.18 })] })).toContain('edge');
  });
});

describe('the existing eye contact check still agrees', () => {
  it('splits the gaze into the three parts the old check used', () => {
    const p = face({ gazeH: 0.5, gazeV: 0.5 });
    expect(gazeOf(p).looking).toBe(true);
    expect(gazeVector(p)).toMatchObject({ gaze: expect.any(Number), turn: expect.any(Number), down: expect.any(Number) });
    expect(gazeOf(face({ gazeH: 0.95 })).looking).toBe(false);
    expect(gazeVector(face({ irises: false }))).toBeNull();
  });
  it('picks the largest face', () => {
    const f = { faces: [faceRead({ w: 0.1, h: 0.15 }), faceRead({ w: 0.3, h: 0.45 })] };
    expect(mainFace(f)).toBe(f.faces[1]);
  });
});
