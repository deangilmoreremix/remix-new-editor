import { describe, it, expect } from 'vitest';
import {
  GAZE_PRESETS, GAZE_KEYS, limitsFor, classifyVector, adjust, eyesClosed, eyeAspect, detectReading, createGazeTracker, calibrate, createCalibrationSession,
  loadGazeSettings, saveCalibration, loadCalibration, saveGazeOn, saveGazeSensitivity, stampCalibration, validCalibration, prompterAdvice, createLiveGazeCoach,
  samplesFromFrames, buildTimeline, buildGazeReport, consistencyScore, MIN_RUN_S,
} from '../gazeCoach.js';
import { gazeVector } from '../faceFrame.js';

// SYNTHETIC landmark fixtures (not real faces). `g` = horizontal gaze (-0.5..0.5, 0 = centred), `dn` = downward gaze,
// `turn` = head turn, `open` = eyelid gap in picture units (0.04 is open).
function pts({ g = 0, dn = 0, turn = 0, open = 0.04 } = {}) {
  const p = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  const eye = (a, b, up, down, iris, x0, x1) => {
    Object.assign(p[a], { x: x0, y: 0.45 }); Object.assign(p[b], { x: x1, y: 0.45 });
    const cx = (x0 + x1) / 2;
    Object.assign(p[up], { x: cx, y: 0.45 - open / 2 }); Object.assign(p[down], { x: cx, y: 0.45 + open / 2 });
    Object.assign(p[iris], { x: Math.min(x0, x1) + (0.5 + g) * Math.abs(x1 - x0), y: 0.45 - open / 2 + (0.5 + dn) * open });
  };
  eye(33, 133, 159, 145, 468, 0.40, 0.47); eye(263, 362, 386, 374, 473, 0.60, 0.53);
  Object.assign(p[1], { x: 0.5 + turn * 0.4, y: 0.55 }); Object.assign(p[234], { x: 0.30, y: 0.5 }); Object.assign(p[454], { x: 0.70, y: 0.5 });
  return p;
}
const f = (o, blend) => ({ pts: pts(o), ...(blend ? { blend } : {}) });
const blinkBlend = { eyeBlinkLeft: 0.9, eyeBlinkRight: 0.85 };
const openBlend = { eyeBlinkLeft: 0.05, eyeBlinkRight: 0.04 };

/** Feed a scripted take at `hz` and return every output. */
function run(tracker, parts, hz = 10) {
  const out = []; let t = 0;
  for (const [seconds, face] of parts) for (let i = 0; i < Math.round(seconds * hz); i += 1) { out.push(tracker.push({ t, face: typeof face === 'function' ? face(t) : face })); t += 1000 / hz; }
  return out;
}

describe('presets and limits', () => {
  it('maps relaxed / standard / strict to widening limits, with a wider "enter" than "exit" (hysteresis)', () => {
    const r = limitsFor('relaxed'); const s = limitsFor('standard'); const k = limitsFor('strict');
    expect(s.exit).toEqual({ gaze: 0.14, turn: 0.12, down: 0.22 }); // the first eye check's limits
    expect(r.exit.gaze).toBeGreaterThan(s.exit.gaze); expect(s.exit.gaze).toBeGreaterThan(k.exit.gaze);
    expect(s.enter.gaze).toBeGreaterThan(s.exit.gaze);
    expect(Object.keys(GAZE_PRESETS)).toEqual(['relaxed', 'standard', 'strict']);
    expect(limitsFor('nonsense')).toEqual(s);
  });
  it('classifies straight, aside, up, down and a turned head', () => {
    const L = limitsFor('standard');
    const c = (o) => classifyVector(adjust(gazeVector(pts(o)), null), L);
    expect(c({})).toBe('looking');
    expect(c({ g: 0.4 })).toBe('away');
    expect(c({ dn: -0.45 })).toBe('away');
    expect(c({ dn: 0.45 })).toBe('down');
    expect(c({ turn: 0.3 })).toBe('away');
    expect(classifyVector(null, L)).toBe('none');
  });
  it('a reading between the two limits keeps whatever state it was in (no flapping)', () => {
    const L = limitsFor('standard');
    const mid = { gaze: (L.exit.gaze + L.enter.gaze) / 2, turn: 0, down: 0 };
    expect(classifyVector(mid, L, 'looking')).toBe('looking');
    expect(classifyVector(mid, L, 'away')).toBe('away');
  });
});

describe('blink detection', () => {
  it('uses blink blendshapes when present, else the eye-aspect ratio, else null', () => {
    expect(eyesClosed(f({}, blinkBlend))).toBe(true);
    expect(eyesClosed(f({}, openBlend))).toBe(false);
    expect(eyesClosed(f({ open: 0.04 }))).toBe(false); // 0.04 / 0.07 = 0.57
    expect(eyesClosed(f({ open: 0.004 }))).toBe(true);
    expect(eyeAspect(pts({ open: 0.04 }))).toBeGreaterThan(0.5);
    expect(eyesClosed({ pts: [] })).toBeNull();
  });
});

describe('tracker: blinks, dwell, hysteresis', () => {
  it('a 300 ms blink in the middle of looking is never away, and is counted as a blink', () => {
    const tr = createGazeTracker();
    const out = run(tr, [[2, f({}, openBlend)], [0.3, f({ g: 0.4 }, blinkBlend)], [2, f({}, openBlend)]]);
    expect(out.every((o) => o.state === 'looking')).toBe(true);
    expect(out.at(-1).blinks).toBe(1);
  });
  it('a blink while looking away does not reset the away timer either', () => {
    const tr = createGazeTracker();
    const out = run(tr, [[1, f({}, openBlend)], [3, f({ g: 0.4 }, openBlend)], [0.3, f({ g: 0.4 }, blinkBlend)], [1, f({ g: 0.4 }, openBlend)]]);
    expect(out.at(-1).state).toBe('away');
    expect(out.at(-1).since).toBeCloseTo(1000, -2); // away is dated from when the eyes moved, and the blink did not restart it
  });
  it('a closure longer than 400 ms is "closed": left out, not counted as away, and recovers', () => {
    const tr = createGazeTracker();
    const out = run(tr, [[1, f({}, openBlend)], [1.2, f({}, blinkBlend)], [1, f({}, openBlend)]]);
    expect(out.some((o) => o.state === 'closed')).toBe(true);
    expect(out.some((o) => o.state === 'away')).toBe(false);
    expect(out.at(-1).state).toBe('looking');
  });
  it('a glance shorter than the dwell time does not change the state; a longer look does', () => {
    const tr = createGazeTracker();
    const a = run(tr, [[1, f({})], [0.2, f({ g: 0.4 })], [1, f({})]]);
    expect(a.every((o) => o.state === 'looking')).toBe(true);
    const tr2 = createGazeTracker();
    const b = run(tr2, [[1, f({})], [1, f({ g: 0.4 })]]);
    expect(b.at(-1).state).toBe('away');
  });
  it('micro-movements around the limit do not flap', () => {
    const L = limitsFor('standard');
    const wob = (t) => f({ g: (L.exit.gaze + L.enter.gaze) / 2 * (Math.sin(t / 90) > 0 ? 1 : 0.94) });
    const out = run(createGazeTracker(), [[1, f({})], [6, wob]], 20);
    const changes = out.filter((o, i) => i && o.state !== out[i - 1].state).length;
    expect(changes).toBe(0);
  });
  it('a missing face for a moment keeps the state; a long absence is "none"', () => {
    const out = run(createGazeTracker(), [[1, f({})], [0.5, null], [1, f({})], [2, null]]);
    expect(out[14].state).toBe('looking');
    expect(out.at(-1).state).toBe('none');
  });
  it('sensitivity changes how far the eyes can wander', () => {
    const wander = f({ g: 0.17 }); // about 0.24 of the eye width: between standard and strict, inside relaxed
    const end = (id) => run(createGazeTracker({ sensitivity: id }), [[1, f({})], [2, wander]]).at(-1).state;
    expect(end('relaxed')).toBe('looking');
    expect(end('strict')).toBe('away');
  });
});

describe('reading and looking down', () => {
  const scan = (t) => f({ dn: 0.5, g: 0.1 * Math.sign(Math.sin(t / 250)) }); // line by line: the eyes sweep left and right
  it('sustained down with side-to-side sweeps becomes reading', () => {
    const out = run(createGazeTracker(), [[1, f({})], [4, scan]]);
    expect(out.at(-1).state).toBe('reading');
  });
  it('sustained down with a steady eye stays "down", not reading', () => {
    const out = run(createGazeTracker(), [[1, f({})], [4, f({ dn: 0.5 })]]);
    expect(out.at(-1).state).toBe('down');
  });
  it('sustained look to the side with no sweeps is away, not reading', () => {
    const out = run(createGazeTracker(), [[1, f({})], [4, f({ g: 0.4 })]]);
    expect(out.at(-1).state).toBe('away');
  });
  it('detectReading counts direction changes', () => {
    const mk = (fn, n = 40) => Array.from({ length: n }, (_, i) => ({ t: i * 100, gaze: fn(i) }));
    expect(detectReading(mk((i) => (Math.floor(i / 5) % 2 ? 0.08 : -0.08))).reading).toBe(true);
    expect(detectReading(mk(() => 0.01)).reading).toBe(false);
    expect(detectReading(mk((i) => (Math.floor(i / 5) % 2 ? 0.08 : -0.08), 10)).reading).toBe(false); // too short
    expect(detectReading([]).reading).toBe(false);
  });
});

describe('personal calibration', () => {
  const lensLook = (g, dn, n = 20) => Array.from({ length: n }, (_, i) => gazeVector(pts({ g: g + (i % 2 ? 0.004 : -0.004), dn })));
  it('finds the person\'s own "straight at the lens" and shifts the thresholds with it', () => {
    const c = calibrate(lensLook(0.2, 0.28)); // this person looks at the lens with irises well right and low
    expect(c.ok).toBe(true);
    expect(c.offset.gaze).toBeCloseTo(0.2, 1); expect(c.offset.down).toBeCloseTo(0.28, 1);
    const stance = f({ g: 0.2, dn: 0.28 });
    const without = run(createGazeTracker(), [[1, f({})], [2, stance]]).at(-1).state;
    const withCal = run(createGazeTracker({ calibration: c }), [[1, stance], [2, stance]]).at(-1).state;
    expect(without).not.toBe('looking'); // uncalibrated: reads as looking aside and down
    expect(withCal).toBe('looking');
  });
  it('refuses a calibration with too few frames, too much movement, or a look nowhere near the lens', () => {
    expect(calibrate([]).reason).toBe('few');
    const moving = Array.from({ length: 20 }, (_, i) => gazeVector(pts({ g: i % 2 ? 0.4 : -0.4 })));
    expect(calibrate(moving).reason).toBe('moving');
    expect(calibrate(lensLook(0.45, 0)).reason).toBe('off');
  });
  it('a restless looker gets wider limits, up to a cap', () => {
    const jitter = Array.from({ length: 20 }, (_, i) => gazeVector(pts({ g: (i % 2 ? 0.05 : -0.05) })));
    const c = calibrate(jitter);
    expect(c.ok).toBe(true); expect(c.widen.gaze).toBeGreaterThan(1); expect(c.widen.gaze).toBeLessThanOrEqual(1.5);
    expect(limitsFor('standard', c).exit.gaze).toBeGreaterThan(limitsFor('standard').exit.gaze);
  });
  it('the session collects ~3 s of non-blink frames', () => {
    const s = createCalibrationSession(); let done = false;
    for (let i = 0; i <= 35; i += 1) done = s.add({ t: i * 100, vec: gazeVector(pts({})), closed: i % 10 === 0 }).done;
    expect(done).toBe(true); expect(s.result().ok).toBe(true); expect(s.samples()).toBeLessThan(36);
  });
  it('is stored per browser, rejected when tampered with, and can be reset', () => {
    const store = (() => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; })();
    const c = stampCalibration(calibrate(lensLook(0.05, 0.05)), 123);
    saveCalibration(c, store);
    expect(loadCalibration(store).offset.gaze).toBeCloseTo(0.05, 1);
    store.setItem(GAZE_KEYS.calibration, JSON.stringify({ ...c, offset: { gaze: 9, turn: 0, down: 0 } }));
    expect(loadCalibration(store)).toBeNull();
    expect(validCalibration({ v: 2 })).toBeNull();
    saveCalibration(c, store); saveCalibration(null, store);
    expect(loadCalibration(store)).toBeNull();
  });
  it('the live coach is off by default; the choice and the sensitivity are remembered', () => {
    const store = (() => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; })();
    expect(loadGazeSettings(store)).toEqual({ on: false, sensitivity: 'standard', calibration: null });
    saveGazeOn(true, store); saveGazeSensitivity('strict', store);
    expect(loadGazeSettings(store)).toMatchObject({ on: true, sensitivity: 'strict' });
    saveGazeSensitivity('junk', store);
    expect(loadGazeSettings(store).sensitivity).toBe('standard');
  });
});

describe('live coach: warnings are throttled', () => {
  const feedAll = (coach, parts, { recording = true, hz = 10 } = {}) => {
    const out = []; let t = 0;
    for (const [s, face] of parts) for (let i = 0; i < Math.round(s * hz); i += 1) { out.push({ t, ...coach.feed({ t, face, recording }) }); t += 1000 / hz; }
    return out;
  };
  const warns = (o) => o.filter((x) => x.warning && !x.prevWarn);
  it('no warning during a blink or a short glance; one after a sustained look-away; then a cool-down', () => {
    const c = createLiveGazeCoach();
    const quiet = feedAll(c, [[2, f({}, openBlend)], [0.3, f({ g: 0.4 }, blinkBlend)], [1.5, f({ g: 0.4 }, openBlend)], [2, f({}, openBlend)]]);
    expect(quiet.some((o) => o.warning)).toBe(false);
    const c2 = createLiveGazeCoach();
    const out = feedAll(c2, [[1, f({})], [20, f({ g: 0.4 })]]);
    const firsts = out.filter((o, i) => o.warning && (!i || !out[i - 1].warning));
    expect(firsts.length).toBe(2); // at ~4 s of away, then not again until the 12 s cool-down is over
    expect(firsts[1].t - firsts[0].t).toBeGreaterThanOrEqual(12000);
    expect(firsts[0].warning.state).toBe('away');
  });
  it('gives no warning when not recording (setup only shows the indicator)', () => {
    const out = feedAll(createLiveGazeCoach(), [[1, f({})], [10, f({ g: 0.4 })]], { recording: false });
    expect(out.some((o) => o.warning)).toBe(false);
    expect(out.at(-1).state).toBe('away');
  });
  it('reading gets its own message, and a lens marker follows the eyes', () => {
    const scan = (t) => f({ dn: 0.5, g: 0.1 * Math.sign(Math.sin(t / 250)) });
    const c = createLiveGazeCoach(); let t = 0; let w = null;
    for (let i = 0; i < 120; i += 1) { const r = c.feed({ t, face: i < 10 ? f({}) : scan(t), recording: true }); if (r.warning) w = r.warning; t += 100; }
    expect(w.state).toBe('reading'); expect(w.text).toMatch(/script closer/);
    expect(c.feed({ t: t + 100, face: f({ g: 0.2, dn: 0.1 }), recording: false }).marker.x).toBeGreaterThan(0);
  });
  it('collects a take timeline only while recording, and calibrates on request', () => {
    const c = createLiveGazeCoach();
    feedAll(c, [[1, f({})]], { recording: false });
    expect(c.samples().length).toBe(0);
    feedAll(c, [[2, f({})]], { recording: true });
    expect(c.samples().length).toBeGreaterThan(10);
    c.resetTake(); expect(c.samples().length).toBe(0);
    c.startCalibration();
    const states = []; let result = null; let t = 0;
    for (let i = 0; i < 40; i += 1) { const r = c.feed({ t, face: f({ g: 0.05 }) }); if (r.calibration) { states.push(r.calibration.state); if (r.calibration.state === 'done') result = r.calibration.result; } t += 100; }
    expect(states[0]).toBe('collecting'); expect(result.ok).toBe(true); expect(result.offset.gaze).toBeCloseTo(0.05, 1); expect(c.calibrating()).toBe(false);
  });
});

describe('teleprompter advice', () => {
  it('suggests the top, narrower and smaller when reading; only the position when merely far', () => {
    const adv = prompterAdvice({ position: 'bottom', fontSize: 28, width: 'full' }, { reading: true });
    expect(adv.map((a) => a.id)).toEqual(['position-top', 'width-narrow', 'font-smaller']);
    expect(adv[2].patch.fontSize).toBe(24);
    expect(prompterAdvice({ position: 'middle', fontSize: 24 }, {}).map((a) => a.id)).toEqual(['position-top']);
    expect(prompterAdvice({ position: 'top', fontSize: 24, width: 'full' }, {})).toEqual([]);
    expect(prompterAdvice({ position: 'top', fontSize: 18, width: 'narrow' }, { reading: true })).toEqual([]);
  });
});

describe('timeline and report', () => {
  const frames = (spec, step = 0.25) => { const out = []; let t = 0; for (const [s, face] of spec) for (let i = 0; i < Math.round(s / step); i += 1) { out.push({ t, faces: face ? [face] : [] }); t += step; } return out; };
  it('builds a per-second timeline from frames, with a blink inside looking staying looking', () => {
    const fr = frames([[2, f({}, openBlend)], [0.25, f({}, blinkBlend)], [2, f({}, openBlend)], [3, f({ g: 0.4 }, openBlend)], [2, f({ dn: 0.5 }, openBlend)]]);
    const s = samplesFromFrames(fr);
    const tl = buildTimeline(s);
    expect(tl[0]).toMatchObject({ state: 'looking', start: 0 });
    expect(tl.map((g) => g.state)).toEqual(['looking', 'away', 'down']);
  });
  it('reports percentages, coverage, ranges and a score; every figure is flagged estimated', () => {
    const fr = frames([[10, f({}, openBlend)], [4, f({ g: 0.4 }, openBlend)], [10, f({}, openBlend)], [6, f({ dn: 0.5 }, openBlend)], [10, null]]);
    const rep = buildGazeReport(samplesFromFrames(fr), { duration: 40, calibrated: false });
    expect(rep.estimated).toBe(true);
    expect(rep.state).toBe('ok');
    expect(rep.percent.looking).toBeGreaterThan(55); expect(rep.percent.looking).toBeLessThan(75);
    expect(rep.coverage.percent).toBeGreaterThanOrEqual(75); expect(rep.coverage.noFaceSeconds).toBeGreaterThan(8);
    expect(rep.runs.map((r) => r.state)).toEqual(['away', 'down']);
    expect(rep.runs[0].start).toBeGreaterThan(9); expect(rep.runs[0].seconds).toBeGreaterThanOrEqual(3);
    expect(rep.score).toBeGreaterThan(0); expect(rep.score).toBeLessThan(100);
    expect(rep.recommendations.join(' ')).toMatch(/calibrate/);
  });
  it('says "not sure" and gives no score when the face was not clear enough', () => {
    const fr = frames([[3, f({})], [20, null]]);
    const rep = buildGazeReport(samplesFromFrames(fr), { duration: 23 });
    expect(rep.state).toBe('unsure'); expect(rep.score).toBeNull(); expect(rep.notes[0]).toMatch(/Not sure/);
  });
  it('eyes closed are left out of the percentages and reported on their own', () => {
    const fr = frames([[5, f({}, openBlend)], [3, f({}, blinkBlend)], [5, f({}, openBlend)]]);
    const rep = buildGazeReport(samplesFromFrames(fr), { duration: 13 });
    expect(rep.percent.looking).toBe(100); expect(rep.coverage.eyesClosedSeconds).toBeGreaterThan(2);
  });
  it('a perfect take scores 100; short wobbles under the minimum run are not penalised', () => {
    expect(consistencyScore({ notLookingShare: 0, longestRun: 0, runsPerMinute: 0 })).toBe(100);
    const fr = frames([[10, f({})], [0.5, f({ g: 0.4 })], [10, f({})]]);
    const rep = buildGazeReport(samplesFromFrames(fr), { duration: 20.5 });
    expect(rep.runs).toEqual([]); expect(MIN_RUN_S).toBe(1);
  });
  it('the score formula: share 40 + longest 35 + frequency 25, each capped', () => {
    expect(consistencyScore({ notLookingShare: 0.5, longestRun: 8, runsPerMinute: 6 })).toBe(0);
    expect(consistencyScore({ notLookingShare: 0.25, longestRun: 4, runsPerMinute: 3 })).toBe(50); // 100 - 20 - 17.5 - 12.5 = 50
    expect(consistencyScore({ notLookingShare: 1, longestRun: 99, runsPerMinute: 99 })).toBe(0);
  });
  it('recommends the teleprompter fix when the take was mostly reading', () => {
    const fr = frames([[5, f({}, openBlend)], [20, (() => f({ dn: 0.5, g: 0.1 }))()]]);
    // build a scanning sweep per frame
    const sweep = []; let t = 0; for (let i = 0; i < 100; i += 1) { sweep.push({ t, faces: [f({ dn: 0.5, g: 0.1 * Math.sign(Math.sin(t / 0.25)) })] }); t += 0.25; }
    const rep = buildGazeReport(samplesFromFrames([...frames([[5, f({})]]), ...sweep.map((s) => ({ ...s, t: s.t + 5 }))]), { duration: 30 });
    void fr;
    expect(rep.percent.reading + rep.percent.down).toBeGreaterThan(60);
    expect(rep.recommendations.join(' ')).toMatch(/script to the top/);
  });
});

describe('review fixes: run length and share penalty', () => {
  const seq = (spec, step = 0.25) => { const out = []; let t = 0; for (const [s, state] of spec) for (let i = 0; i < Math.round(s / step); i += 1) { out.push({ t, state }); t += step; } return out; };
  it('closed-eye time is not part of a look-away run (0.5 s away, 5 s closed, 0.5 s away, 9 s looking)', () => {
    const rep = buildGazeReport(seq([[0.5, 'away'], [5, 'closed'], [0.5, 'away'], [9, 'looking']]), { duration: 15 });
    expect(rep.seconds.away).toBe(1);
    expect(rep.runs).toEqual([]); expect(rep.longestRun).toBe(0);
    expect(rep.score).toBe(100);
  });
  it('1 s away, 6 s closed, 1 s away gives two 1 s runs, not one 8 s run', () => {
    const rep = buildGazeReport(seq([[5, 'looking'], [1, 'away'], [6, 'closed'], [1, 'away'], [5, 'looking']]), { duration: 18 });
    expect(rep.runs.map((r) => r.seconds)).toEqual([1, 1]);
    expect(rep.longestRun).toBe(1);
    expect(rep.score).toBeGreaterThan(50); // not the 8 s longest-run maximum (was 22)
    expect(rep.recommendations.join(' ')).not.toMatch(/longest stretch/);
  });
  it('a run that stays open across no-face time is split too', () => {
    const rep = buildGazeReport(seq([[5, 'looking'], [2, 'down'], [4, 'none'], [2, 'down'], [5, 'looking']]), { duration: 18 });
    expect(rep.runs.every((r) => r.seconds <= 2)).toBe(true);
  });
  it('glances under the minimum run do not lower the score, alone or repeated; percentages still count them', () => {
    const one = buildGazeReport(seq([[10, 'looking'], [0.75, 'away'], [9.25, 'looking']]), { duration: 20 });
    expect(one.runs).toEqual([]); expect(one.score).toBe(100); expect(one.percent.away).toBeGreaterThan(0);
    const many = buildGazeReport(seq(Array.from({ length: 10 }, () => [[1.25, 'looking'], [0.75, 'away']]).flat()), { duration: 20 });
    expect(many.runs).toEqual([]); expect(many.score).toBe(100); expect(many.percent.away).toBeGreaterThanOrEqual(30);
  });
  it('qualifying runs still count in the share penalty', () => {
    const rep = buildGazeReport(seq([[10, 'looking'], [5, 'away'], [5, 'looking']]), { duration: 20 });
    expect(rep.runs).toHaveLength(1); expect(rep.score).toBeLessThan(80);
  });
});

describe('timeline dates a change from when the eyes moved, not from when it was confirmed', () => {
  it('the away segment starts at the first away frame', () => {
    const fr = []; for (let i = 0; i < 40; i += 1) fr.push({ t: i / 4, faces: [i < 20 ? f({}) : f({ g: 0.4 })] });
    const tl = buildTimeline(samplesFromFrames(fr));
    expect(tl.map((g) => [g.state, g.start])).toEqual([['looking', 0], ['away', 5]]);
  });
});
