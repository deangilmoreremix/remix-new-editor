import { describe, it, expect } from 'vitest';
import { EYE_CORRECT_DEFAULTS, eyeGeometry, irisShift, planCorrection, createCorrector, clampSettings, signedDistance, statusLine } from '../eyeCorrect.js';
import { makeFace, W, H } from './eyeFixtures.js';

const geo = (o, side = 'right') => eyeGeometry(makeFace(o), W, H, side);
const S = (o = {}) => ({ ...EYE_CORRECT_DEFAULTS, strength: 1, ...o });

/** Run the corrector for `ms` at 30 fps on the same landmarks; returns the last result and all of them. */
function run(c, lm, ms, { start = 0, fresh = true, every = 3, blend = null } = {}) {
  const out = [];
  for (let t = 0, n = 0; t <= ms; t += 33, n += 1) out.push(c.step({ landmarks: lm, blendshapes: blend, fresh: fresh && n % every === 0, width: W, height: H, now: start + t }));
  return out;
}
const shiftOf = (r) => Math.max(0, ...r.eyes.map((e) => Math.hypot(e.dx, e.dy)));

describe('eye geometry', () => {
  it('reads the eye width, the opening, the iris and the centre from landmarks', () => {
    const g = geo({ eyeW: 60, open: 0.34, gx: 0.1 });
    expect(g.width).toBeCloseTo(60, 3);
    expect(g.openness).toBeCloseTo(0.34, 2);
    expect(g.iris.x - g.center.x).toBeCloseTo(6, 3);
    expect(g.radius).toBeCloseTo(12, 3);
    expect(eyeGeometry(makeFace().slice(0, 400), W, H, 'right')).toBeNull();
  });
});

describe('the shift is small, proportional and clamped', () => {
  it('is zero when already looking at the camera (no fixed stare)', () => {
    expect(irisShift(geo({}), S())).toMatchObject({ dx: 0, dy: 0, limited: 'looking' });
    expect(irisShift(geo({ gx: 0.015 }), S())).toMatchObject({ dx: 0, dy: 0 }); // inside the dead band
  });

  it('moves the iris toward the middle of the opening, in proportion to how far off it is, up to the clamp', () => {
    const a = irisShift(geo({ gx: 0.06 }), S({ maxShiftFrac: 0.25 }));
    const b = irisShift(geo({ gx: 0.10 }), S({ maxShiftFrac: 0.25 }));
    expect(a.dx).toBeLessThan(0); // iris is right of centre, so it moves left
    expect(Math.abs(b.dx)).toBeGreaterThan(Math.abs(a.dx));
    expect(irisShift(geo({ gx: -0.1 }), S()).dx).toBeGreaterThan(0);
  });

  it('never exceeds maxShiftFrac of the centre-to-corner distance, whatever the strength or the deviation', () => {
    for (const frac of [0.05, 0.15, 0.25]) {
      for (let gx = -0.5; gx <= 0.5; gx += 0.01) for (const gy of [-0.1, 0, 0.1, 0.2]) {
        const g = geo({ gx, gy });
        const s = irisShift(g, S({ maxShiftFrac: frac }));
        expect(Math.hypot(s.dx, s.dy)).toBeLessThanOrEqual(frac * (g.width / 2) + 1e-9);
      }
    }
  });

  it('the share limit cannot be raised above 25 % and the default is 15 %', () => {
    expect(EYE_CORRECT_DEFAULTS.maxShiftFrac).toBe(0.15);
    expect(clampSettings({ maxShiftFrac: 5 }).maxShiftFrac).toBe(0.25);
    expect(clampSettings({ strength: 7 }).strength).toBe(1);
    expect(clampSettings({ strength: 'x' }).strength).toBe(EYE_CORRECT_DEFAULTS.strength);
  });

  it('strength scales it: 0 does nothing, higher does more', () => {
    const g = geo({ gx: 0.12 });
    expect(irisShift(g, S({ strength: 0 })).dx).toBe(0);
    const low = irisShift(g, S({ strength: 0.3, maxShiftFrac: 0.25 }));
    const high = irisShift(g, S({ strength: 1, maxShiftFrac: 0.25 }));
    expect(Math.abs(high.dx)).toBeGreaterThan(Math.abs(low.dx));
  });

  it('leaves a large look-away alone (fades to zero past the range), and says so', () => {
    const near = irisShift(geo({ gx: 0.14 }), S());
    const far = irisShift(geo({ gx: 0.34 }), S());
    expect(near.gain).toBeGreaterThan(0);
    expect(far.dx).toBe(0);
    expect(far.limited).toBe('range');
    // Past the start of the ramp (0.16) the shift only falls, and smoothly, as the deviation grows.
    let prev = Infinity;
    for (let gx = 0.17; gx <= 0.32; gx += 0.01) { const m = Math.abs(irisShift(geo({ gx }), S({ maxShiftFrac: 0.25 })).dx); expect(m).toBeLessThanOrEqual(prev + 1e-6); prev = m; }
  });

  it('keeps the iris inside the eyelid opening (its edge stays clear of the lid)', () => {
    // A narrow eye with a big iris: the iris is already close to the lid, so the shift must not push it into it.
    for (const open of [0.2, 0.25, 0.34]) for (let gy = -0.12; gy <= 0.12; gy += 0.02) for (let gx = -0.2; gx <= 0.2; gx += 0.04) {
      const g = geo({ open, gx, gy, irisR: 0.3 });
      const s = irisShift(g, S({ maxShiftFrac: 0.25 }));
      const before = signedDistance(g.polygon, g.iris);
      const after = signedDistance(g.polygon, { x: g.iris.x + s.dx, y: g.iris.y + s.dy });
      expect(after).toBeGreaterThanOrEqual(Math.min(before, EYE_CORRECT_DEFAULTS.minClear * g.radius) - 1e-6);
    }
  });
});

describe('both eyes follow the shared gaze', () => {
  it('one eye reading centred and the other off does not move the eyes by different amounts (no cross-eyed look)', () => {
    const p = planCorrection(makeFace({ gxRight: 0, gxLeft: 0.14 }), { width: W, height: H, settings: S({ maxShiftFrac: 0.25 }) });
    const [a, b] = p.eyes;
    // Same shift as a share of the eye width (the eyes are the same size here), and not the 0.14 the noisy eye alone would give.
    expect(a.shift.dx / a.width).toBeCloseTo(b.shift.dx / b.width, 9);
    const alone = irisShift(geo({ gx: 0.14 }, 'left'), S({ maxShiftFrac: 0.25 }));
    expect(Math.abs(a.shift.dx)).toBeLessThan(Math.abs(alone.dx));
    expect(Math.abs(a.shift.dx)).toBeGreaterThan(0);
  });
  it('an average inside the dead band leaves both eyes alone even if one eye alone is off', () => {
    const p = planCorrection(makeFace({ gxRight: 0.0, gxLeft: 0.07 }), { width: W, height: H, settings: S() }); // average 0.035 < 0.04
    expect(p.eyes.map((e) => e.shift.dx)).toEqual([0, 0]);
  });
});

describe('planCorrection: bypass rules', () => {
  const plan = (o, extra = {}) => planCorrection(makeFace(o), { width: W, height: H, settings: S(), ...extra });
  it('needs landmarks', () => {
    expect(planCorrection(null, { width: W, height: H })).toMatchObject({ ok: false, reason: 'no_face' });
    expect(planCorrection(makeFace().slice(0, 100), { width: W, height: H }).ok).toBe(false);
  });
  it('frontal face: all gains are 1', () => {
    expect(plan({}).gains).toMatchObject({ turn: 1, roll: 1, size: 1, frame: 1 });
  });
  it('a turned head, a tilted head and a tiny face reduce the gains', () => {
    expect(plan({ turn: 0.13 }).gains.turn).toBeLessThan(1);
    expect(plan({ turn: 0.2 }).gains.turn).toBe(0);
    expect(plan({ roll: 0.6 }).gains.roll).toBe(0);
    expect(plan({ eyeW: 10 }).gains.size).toBe(0);
    expect(plan({ eyeW: 40 }).gains.size).toBe(1);
  });
  it('an eye cut by the picture edge is not touched', () => {
    expect(plan({ cx: 20 }).gains.frame).toBe(0);
    expect(plan({ cy: H - 1 }).gains.frame).toBe(0);
  });
  it('blink: the gate closes as the lids close and when the blink score is high', () => {
    expect(plan({ open: 0.34 }).eyes[0].gate).toBe(1);
    expect(plan({ open: 0.16 }).eyes[0].gate).toBeGreaterThan(0);
    expect(plan({ open: 0.16 }).eyes[0].gate).toBeLessThan(1);
    expect(plan({ open: 0.08 }).eyes[0].gate).toBe(0);
    const blendshapes = { categories: [{ categoryName: 'eyeBlinkRight', score: 0.9 }, { categoryName: 'eyeBlinkLeft', score: 0.0 }] };
    const p = plan({ open: 0.34 }, { blendshapes });
    expect(p.eyes.find((e) => e.side === 'right').gate).toBe(0);
    expect(p.eyes.find((e) => e.side === 'left').gate).toBe(1);
  });
});

describe('createCorrector: fades, smoothing and status', () => {
  it('fades in rather than popping, then settles on a small shift toward the middle', () => {
    const c = createCorrector({ strength: 1, maxShiftFrac: 0.25 });
    const r = run(c, makeFace({ gx: 0.1 }), 2000);
    expect(shiftOf(r[0])).toBeLessThan(0.05); // starts at nothing: the first frame is not a jump
    expect(shiftOf(r[3])).toBeGreaterThan(0);
    expect(shiftOf(r[3])).toBeLessThan(shiftOf(r[r.length - 1]));
    // No frame-to-frame jump larger than a fifth of the final shift.
    const final = shiftOf(r[r.length - 1]);
    for (let i = 1; i < r.length; i += 1) expect(Math.abs(shiftOf(r[i]) - shiftOf(r[i - 1]))).toBeLessThan(final * 0.2);
    expect(r[r.length - 1].state).toBe('correcting');
    expect(final).toBeLessThanOrEqual(0.25 * 30 + 1e-6);
  });

  it('reports "looking at the camera" with no shift when the eyes already point at the lens', () => {
    const r = run(createCorrector({ strength: 1 }), makeFace(), 1500);
    const last = r[r.length - 1];
    expect(shiftOf(last)).toBe(0);
    expect(last.state).toBe('idle');
    expect(last.reason).toBe('looking_at_camera');
  });

  it('bypasses gradually when the face is lost: still shifting a moment later, zero after the fade, reason reported', () => {
    const c = createCorrector({ strength: 1, maxShiftFrac: 0.25 });
    run(c, makeFace({ gx: 0.1 }), 2000);
    const lost = run(c, null, 1500, { start: 2100, every: 1 });
    expect(shiftOf(lost[0])).toBeGreaterThan(0); // not an instant cut
    expect(shiftOf(lost[lost.length - 1])).toBeLessThan(1e-3);
    expect(lost[lost.length - 1]).toMatchObject({ state: 'bypassed', reason: 'no_face', confidence: 0 });
    let prev = Infinity;
    for (const x of lost) { expect(shiftOf(x)).toBeLessThanOrEqual(prev + 1e-9); prev = shiftOf(x); }
  });

  it('bypasses with a named reason: head turn, tilt, small face, edge, large look-away', () => {
    const reason = (o) => { const r = run(createCorrector({ strength: 1 }), makeFace(o), 2500); return r[r.length - 1]; };
    expect(reason({ gx: 0.1, turn: 0.25 })).toMatchObject({ state: 'bypassed', reason: 'head_turn' });
    expect(reason({ gx: 0.1, roll: 0.7 })).toMatchObject({ state: 'bypassed', reason: 'head_roll' });
    expect(reason({ gx: 0.1, eyeW: 9 })).toMatchObject({ state: 'bypassed', reason: 'eyes_too_small' });
    expect(reason({ gx: 0.1, cx: 15 })).toMatchObject({ state: 'bypassed', reason: 'out_of_frame' });
    expect(reason({ gx: 0.4 })).toMatchObject({ state: 'bypassed', reason: 'look_away_too_large' });
    for (const o of [{ gx: 0.1, turn: 0.25 }, { gx: 0.4 }]) expect(shiftOf(reason(o))).toBeLessThan(1e-3);
  });

  it('bypasses when landmarks stop arriving (stalled tracking)', () => {
    const c = createCorrector({ strength: 1, maxShiftFrac: 0.25 });
    run(c, makeFace({ gx: 0.1 }), 1500);
    const stalled = run(c, makeFace({ gx: 0.1 }), 2000, { start: 1600, fresh: false });
    const last = stalled[stalled.length - 1];
    expect(last).toMatchObject({ state: 'bypassed', reason: 'stale' });
    expect(shiftOf(last)).toBeLessThan(1e-3);
  });

  it('a blink fades the shift out smoothly and it comes back after (no pop either way)', () => {
    const c = createCorrector({ strength: 1, maxShiftFrac: 0.25 });
    const open = makeFace({ gx: 0.1, open: 0.34 });
    const closed = makeFace({ gx: 0.1, open: 0.05 });
    const a = run(c, open, 1500);
    const full = shiftOf(a[a.length - 1]);
    const b = run(c, closed, 400, { start: 1600 });
    expect(shiftOf(b[b.length - 1])).toBeLessThan(full * 0.05);
    // The first closed frame still carries most of the shift (the gate takes a few frames), and it never jumps by more than half.
    for (let i = 1; i < b.length; i += 1) expect(Math.abs(shiftOf(b[i]) - shiftOf(b[i - 1]))).toBeLessThan(full * 0.5);
    const d = run(c, open, 800, { start: 2100 });
    expect(shiftOf(d[d.length - 1])).toBeGreaterThan(full * 0.9);
    for (let i = 1; i < d.length; i += 1) expect(Math.abs(shiftOf(d[i]) - shiftOf(d[i - 1]))).toBeLessThan(full * 0.5);
  });

  it('smoothing: the shift follows a change over a few frames; a change below the dead band is ignored', () => {
    const c = createCorrector({ strength: 1, maxShiftFrac: 0.25 });
    run(c, makeFace({ gx: 0.08 }), 1500);
    const before = shiftOf(run(c, makeFace({ gx: 0.08 }), 100, { start: 1600 }).pop());
    const step = run(c, makeFace({ gx: 0.12 }), 600, { start: 1800 });
    expect(shiftOf(step[0])).toBeLessThan(shiftOf(step[step.length - 1]));
    expect(shiftOf(step[1]) - before).toBeLessThan(shiftOf(step[step.length - 1]) - before);
  });

  it('dead band: a target that moves by less than the dead band leaves the output exactly where it is; a larger move is followed', () => {
    const c = createCorrector({ strength: 1, maxShiftFrac: 0.25, deadbandPx: 1 });
    run(c, makeFace({ gx: 0.1 }), 2500);
    const settled = shiftOf(run(c, makeFace({ gx: 0.1 }), 100, { start: 2600 }).pop());
    const small = run(c, makeFace({ gx: 0.1 - 0.5 / 60 }), 800, { start: 3000 }); // the iris is 0.5 px nearer the middle
    expect(shiftOf(small[small.length - 1])).toBeCloseTo(settled, 6);
    const large = run(c, makeFace({ gx: 0.1 - 3 / 60 }), 800, { start: 4000 }); // 3 px nearer the middle
    expect(settled - shiftOf(large[large.length - 1])).toBeGreaterThan(1.5); // followed to within the 1 px dead band
  });

  it('reset clears the state; settings can be changed live', () => {
    const c = createCorrector({ strength: 1 });
    run(c, makeFace({ gx: 0.1 }), 1500);
    c.reset();
    expect(shiftOf(c.step({ landmarks: makeFace({ gx: 0.1 }), fresh: true, width: W, height: H, now: 5000 }))).toBeLessThan(0.05);
    c.setSettings({ strength: 0.2 });
    expect(c.settings.strength).toBe(0.2);
  });

  it('status text says "bypassed", "no adjustment" or "small adjustment", never "fixed"', () => {
    expect(statusLine({ state: 'bypassed', reason: 'head_turn', confidence: 0.4 })).toMatch(/Bypassed: Head turned too far.*40%/);
    expect(statusLine({ state: 'idle', reason: 'looking_at_camera', confidence: 1 })).toMatch(/no adjustment/);
    expect(statusLine({ state: 'correcting', reason: null, confidence: 0.9 })).toMatch(/Small adjustment/);
    expect(statusLine(null)).toBe('Off');
    expect(['bypassed', 'idle', 'correcting'].map((state) => statusLine({ state, reason: 'no_face', confidence: 0 })).join(' ')).not.toMatch(/fix|AI/i);
  });
});
