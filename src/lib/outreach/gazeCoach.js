// src/lib/outreach/gazeCoach.js
//
// Eye-contact tracking, live coaching and reports (VO-08). It MEASURES and COACHES; it does not change the video.
//
// Everything here is pure and framework-free (no DOM, no model, no storage unless one is passed in), so it is tested
// with synthetic landmarks and can be copied unchanged into another app. It sits on top of what already exists:
//   - `faceFrame.gazeVector` turns the 478 face landmarks (MediaPipe Face Landmarker, with irises) into
//     { gaze, turn, down }: irises in the eyes, head turn, downward gaze. 0 for all three = straight at the camera.
//   - the face task also gives 52 blendshape scores (`eyeBlinkLeft/Right`), which this module uses to tell a blink from
//     a look-away.
//
// Every number is an ESTIMATE from a 2-D face model on a webcam picture. The default thresholds are the ones the
// original eye check used (|gaze| 0.14, |turn| 0.12, |down| 0.22) scaled by a sensitivity preset; they are reasonable
// starting points, NOT calibrated on a study of real faces. A personal calibration (look at the lens for 3 seconds)
// shifts them to the person's own "straight at the camera".
import { gazeVector } from './faceFrame.js';

const round = (v, n = 1000) => Math.round(v * n) / n;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const median = (xs) => {
  const s = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
export const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---- Storage keys (so the port can mirror them) ----
export const GAZE_KEYS = Object.freeze({
  on: 'outreach-gaze-coach',               // '1' | '0'; the live coach is OFF until switched on, and the choice is remembered
  sensitivity: 'outreach-gaze-sensitivity', // 'relaxed' | 'standard' | 'strict'
  calibration: 'outreach-gaze-calibration', // JSON from `calibrate`, per browser profile
});

// ---- Sensitivity presets ----

/** Looking-at-the-camera limits at "standard": the thresholds the first eye check used. */
export const BASE_LIMITS = Object.freeze({ gaze: 0.14, turn: 0.12, down: 0.22 });
/** How much wider than the "back to looking" limit the "now looking away" limit is (this gap is the hysteresis). */
export const ENTER_RATIO = 1.25;

/**
 * relaxed / standard / strict.
 *  - `scale`      multiplies the limits (a bigger number lets the eyes wander further before it counts as away)
 *  - `dwellMs`    a new state must hold this long before it replaces the old one (no flapping on micro-movements)
 *  - `warnAfterMs` a live warning needs the away/down/reading state to have lasted this long
 *  - `cooldownMs` and no second warning comes sooner than this
 */
export const GAZE_PRESETS = Object.freeze({
  relaxed: { id: 'relaxed', label: 'Relaxed', scale: 1.3, dwellMs: 500, warnAfterMs: 5000, cooldownMs: 20000 },
  standard: { id: 'standard', label: 'Standard', scale: 1, dwellMs: 400, warnAfterMs: 3500, cooldownMs: 12000 },
  strict: { id: 'strict', label: 'Strict', scale: 0.8, dwellMs: 300, warnAfterMs: 2500, cooldownMs: 8000 },
});
export const presetFor = (id) => GAZE_PRESETS[id] || GAZE_PRESETS.standard;

/** Blinks up to this long are ignored; a longer closure is "eyes closed" and is left out of the percentages. */
export const BLINK_MAX_MS = 400;
/** Eyelid closure from the blendshapes (0..1) at which the eye counts as closed. Looking down lowers the lids a little, so this is not 0.5. */
export const BLINK_SCORE = 0.6;
/** Eye-aspect ratio (lid gap / eye width) under which an eye counts as closed when there are no blendshapes. */
export const EAR_CLOSED = 0.12;
/** Down for this long with line-by-line sweeps = reading; reading needs at least this many direction changes. */
export const READ_MIN_MS = 2000;
export const READ_MIN_SWEEPS = 2;
export const READ_SWEEP = 0.035;
/** No face for this long and the state becomes "none" (a dropped frame or two keeps the last state). */
export const NO_FACE_MS = 1500;

// ---- One frame ----

const EAR_EYES = [{ a: 33, b: 133, up: 159, down: 145 }, { a: 263, b: 362, up: 386, down: 374 }];

/** Eye-aspect ratio of one face from the landmarks (average of both eyes), or null. */
export function eyeAspect(pts) {
  if (!Array.isArray(pts) || pts.length < 400) return null;
  const vals = EAR_EYES.map(({ a, b, up, down }) => {
    const A = pts[a]; const B = pts[b]; const U = pts[up]; const D = pts[down];
    if (!A || !B || !U || !D) return null;
    const w = Math.hypot(B.x - A.x, B.y - A.y);
    return w < 1e-6 ? null : Math.hypot(D.x - U.x, D.y - U.y) / w;
  }).filter(Number.isFinite);
  return vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null;
}

/**
 * Are the eyes closed in this frame? Uses the blink blendshapes when the model gave them, else the eye-aspect ratio.
 * @param {{pts?:{x:number,y:number}[], blend?:Record<string,number>}} face
 * @returns {boolean|null}  null when it cannot be told (then the frame is NOT treated as a blink)
 */
export function eyesClosed(face) {
  const b = face?.blend;
  if (b && Number.isFinite(b.eyeBlinkLeft) && Number.isFinite(b.eyeBlinkRight)) return (b.eyeBlinkLeft + b.eyeBlinkRight) / 2 >= BLINK_SCORE;
  const ear = eyeAspect(face?.pts);
  return ear === null ? null : ear < EAR_CLOSED;
}

/** The limits for a preset and a calibration: { enter, exit } per axis. `enter` is the wider one. */
export function limitsFor(sensitivity = 'standard', calibration = null) {
  const p = presetFor(sensitivity);
  const wide = calibration?.widen || { gaze: 1, turn: 1, down: 1 };
  const exit = {
    gaze: BASE_LIMITS.gaze * p.scale * (wide.gaze || 1),
    turn: BASE_LIMITS.turn * p.scale * (wide.turn || 1),
    down: BASE_LIMITS.down * p.scale * (wide.down || 1),
  };
  return { exit, enter: { gaze: exit.gaze * ENTER_RATIO, turn: exit.turn * ENTER_RATIO, down: exit.down * ENTER_RATIO } };
}

/** The raw vector minus the person's own "looking at the lens" offsets. */
export function adjust(vec, calibration) {
  if (!vec) return null;
  const o = calibration?.offset || { gaze: 0, turn: 0, down: 0 };
  return { gaze: vec.gaze - (o.gaze || 0), turn: vec.turn - (o.turn || 0), down: vec.down - (o.down || 0) };
}

/**
 * One frame's raw answer, no memory: 'looking', 'down' or 'away'.
 * `from` picks the limit: coming from 'looking' the wider ("enter") limit applies, coming from anything else the
 * narrower ("exit") limit, so a reading just under the line cannot flip the state back and forth.
 * Down wins over a sideways glance when the head is facing the camera (reading below the lens); upward gaze is "away".
 */
export function classifyVector(adj, limits, from = 'looking') {
  if (!adj) return 'none';
  const L = from === 'looking' ? limits.enter : limits.exit;
  const sideways = Math.abs(adj.gaze) > L.gaze || Math.abs(adj.turn) > L.turn;
  if (adj.down > L.down && Math.abs(adj.turn) <= L.turn * 1.5) return 'down';
  if (sideways || adj.down < -L.down) return 'away';
  return 'looking';
}

// ---- Reading detection ----

/**
 * Is this stretch of downward gaze someone reading lines? Reading = down for a while AND the irises sweep side to
 * side (along a line, then back for the next) a couple of times. Down with a steady eye is "looking down" (notes,
 * keyboard, phone). The sweeps are counted from direction changes of at least `sweep` in the horizontal gaze.
 * @param {{ t:number, gaze:number }[]} samples  one downward stretch, t in ms
 */
export function detectReading(samples, { minMs = READ_MIN_MS, minSweeps = READ_MIN_SWEEPS, sweep = READ_SWEEP } = {}) {
  if (!Array.isArray(samples) || samples.length < 4) return { reading: false, sweeps: 0, ms: 0 };
  const ms = samples[samples.length - 1].t - samples[0].t;
  const g = samples.map((s, i) => median([samples[Math.max(0, i - 1)].gaze, s.gaze, samples[Math.min(samples.length - 1, i + 1)].gaze]));
  let sweeps = 0; let dir = 0; let ext = g[0];
  for (const x of g) {
    if (dir === 0) { if (x - ext >= sweep) { dir = 1; ext = x; } else if (ext - x >= sweep) { dir = -1; ext = x; } }
    else if (dir === 1) { if (x > ext) ext = x; else if (ext - x >= sweep) { sweeps += 1; dir = -1; ext = x; } }
    else if (x < ext) ext = x; else if (x - ext >= sweep) { sweeps += 1; dir = 1; ext = x; }
  }
  return { reading: ms >= minMs && sweeps >= minSweeps, sweeps, ms };
}

// ---- The tracker: blink filter + hysteresis + dwell + reading ----

/**
 * Feeds frames in, gives a steady state out. States: 'looking' | 'away' | 'down' | 'reading' | 'closed' | 'none'.
 *  - a closure of `blinkMaxMs` or less keeps the previous state and is counted as a blink, never as away;
 *    a longer closure is 'closed' (eyes shut or covered), which the report leaves out of its percentages
 *  - a different state must hold for `dwellMs` before it replaces the current one
 *  - no face for `noFaceMs` is 'none'; a dropped frame before that keeps the last state
 * @param {{ sensitivity?:string, calibration?:object|null, blinkMaxMs?:number }} [o]
 */
export function createGazeTracker({ sensitivity = 'standard', calibration = null, blinkMaxMs = BLINK_MAX_MS } = {}) {
  let preset = presetFor(sensitivity); let cal = calibration; let limits = limitsFor(sensitivity, cal);
  let state = 'none'; let since = null;
  let pending = null; let pendingSince = 0;
  let closedSince = null; let lastFaceAt = null;
  let downRun = []; let blinks = 0;
  const reset = () => { state = 'none'; since = null; pending = null; closedSince = null; lastFaceAt = null; downRun = []; blinks = 0; };

  /** @param {{ t:number, face:{pts:any[],blend?:any}|null }} frame  t in milliseconds */
  function push({ t, face }) {
    const out = (extra = {}) => ({ t, state, raw: extra.raw ?? state, since, blinking: !!extra.blinking, vec: extra.vec || null, adj: extra.adj || null, blinks });
    const vec = face?.pts ? gazeVector(face.pts) : null;
    if (!vec) {
      if (lastFaceAt === null || t - lastFaceAt >= NO_FACE_MS) { if (state !== 'none') { state = 'none'; since = t; downRun = []; } pending = null; }
      return out({ raw: 'none' });
    }
    lastFaceAt = t;
    // Blink filter: while the eyes are shut the irises are not reliable, so the frame decides nothing.
    if (eyesClosed(face) === true) {
      if (closedSince === null) closedSince = t;
      if (t - closedSince > blinkMaxMs) {
        if (state !== 'closed') { state = 'closed'; since = closedSince; pending = null; downRun = []; }
        return out({ raw: 'closed', vec });
      }
      return out({ raw: state, blinking: true, vec });
    }
    if (closedSince !== null) {
      if (t - closedSince <= blinkMaxMs) blinks += 1; // a blink: state and dwell timers carry on as if it had not happened
      else if (state === 'closed') { state = 'none'; since = t; } // eyes open again after a long closure: decide afresh
      closedSince = null;
    }
    const adj = adjust(vec, cal);
    const base = state === 'reading' ? 'down' : state;
    // From "looking" (or from nothing yet) the wider limit applies; from away/down the narrower one, so it must clearly come back.
    const raw = classifyVector(adj, limits, state === 'away' || state === 'down' || state === 'reading' ? 'away' : 'looking');
    // The first frame ever answers at once (nothing to protect); after that a change must hold for dwellMs.
    if (state === 'none' || state === 'closed') { state = raw; since = t; pending = null; downRun = raw === 'down' ? [{ t, gaze: adj.gaze }] : []; }
    else if (raw === base) {
      pending = null;
      if (state === 'down' || state === 'reading') {
        downRun.push({ t, gaze: adj.gaze });
        if (state === 'down' && detectReading(downRun).reading) state = 'reading';
      }
    } else {
      if (pending !== raw) { pending = raw; pendingSince = t; }
      if (t - pendingSince >= preset.dwellMs) { state = raw; since = pendingSince; pending = null; downRun = raw === 'down' ? [{ t, gaze: adj.gaze }] : []; }
    }
    return out({ raw, adj, vec });
  }

  return {
    push, reset,
    setSensitivity(id) { preset = presetFor(id); limits = limitsFor(id, cal); },
    setCalibration(c) { cal = c; limits = limitsFor(preset.id, cal); },
    state: () => ({ state, since }),
    limits: () => limits,
  };
}

// ---- Personal calibration ----

/** Seconds the person looks at the lens, and the fewest usable frames that makes a calibration trustworthy. */
export const CALIBRATION_MS = 3000;
export const CALIBRATION_MIN_SAMPLES = 8;
/** Steady-gaze jitter we expect (a guess, not a measurement); more spread than this widens the limits, up to MAX_WIDEN. */
export const REF_SPREAD = 0.025;
export const MAX_WIDEN = 1.5;
/** A calibration is refused when the eyes were not steady, or "straight at the lens" is implausibly far from the middle. */
export const MAX_SPREAD = 0.08;
export const MAX_OFFSET = { gaze: 0.25, turn: 0.2, down: 0.3 };

/**
 * From raw vectors taken while the person looked at the lens: their own "straight ahead" and how steady they were.
 * Blink frames are left out by the caller. Median and median-absolute-deviation, so one stray frame does not move it.
 * @param {{gaze:number,turn:number,down:number}[]} vectors
 * @returns {{ ok:true, offset:object, spread:object, widen:object, n:number } | { ok:false, reason:string, message:string }}
 */
export function calibrate(vectors = []) {
  const v = (vectors || []).filter((x) => x && Number.isFinite(x.gaze) && Number.isFinite(x.turn) && Number.isFinite(x.down));
  if (v.length < CALIBRATION_MIN_SAMPLES) return { ok: false, reason: 'few', message: 'Your eyes were not clear enough for long enough. Face the light, keep your eyes open and look at the camera lens.' };
  const axes = ['gaze', 'turn', 'down'];
  const offset = {}; const spread = {}; const widen = {};
  for (const a of axes) {
    const xs = v.map((p) => p[a]);
    const m = median(xs);
    offset[a] = round(m);
    spread[a] = round(1.4826 * median(xs.map((x) => Math.abs(x - m))));
    widen[a] = round(clamp(spread[a] / REF_SPREAD, 1, MAX_WIDEN), 100);
  }
  if (axes.some((a) => spread[a] > MAX_SPREAD)) return { ok: false, reason: 'moving', message: 'Your eyes or head moved too much. Keep still and look at the camera lens for the whole 3 seconds.' };
  if (axes.some((a) => Math.abs(offset[a]) > MAX_OFFSET[a])) return { ok: false, reason: 'off', message: 'You do not look to have been facing the camera. Look straight at the lens and try again.' };
  return { ok: true, offset, spread, widen, n: v.length };
}

/** A running calibration: feed it the frames for `durationMs`, then read the result. */
export function createCalibrationSession({ durationMs = CALIBRATION_MS } = {}) {
  let t0 = null; const vectors = []; let last = 0;
  return {
    /** @param {{t:number, vec:object|null, closed?:boolean}} s */
    add({ t, vec, closed = false }) {
      if (t0 === null) t0 = t;
      last = t;
      if (vec && !closed) vectors.push(vec);
      return { done: t - t0 >= durationMs, progress: clamp((t - t0) / durationMs, 0, 1) };
    },
    result: () => calibrate(vectors),
    samples: () => vectors.length,
    elapsed: () => (t0 === null ? 0 : last - t0),
  };
}

export const stampCalibration = (c, at = Date.now()) => ({ v: 1, offset: c.offset, spread: c.spread, widen: c.widen, n: c.n, at });
/** Only a calibration this module wrote and that has sane numbers is used. */
export function validCalibration(c) {
  if (!c || c.v !== 1 || !c.offset || !c.widen) return null;
  const axes = ['gaze', 'turn', 'down'];
  if (!axes.every((a) => Number.isFinite(c.offset[a]) && Math.abs(c.offset[a]) <= MAX_OFFSET[a] && Number.isFinite(c.widen[a]) && c.widen[a] >= 1 && c.widen[a] <= MAX_WIDEN)) return null;
  return c;
}
export function loadCalibration(storage = globalThis.localStorage) { try { return validCalibration(JSON.parse(storage?.getItem(GAZE_KEYS.calibration) || 'null')); } catch { return null; } }
export function saveCalibration(c, storage = globalThis.localStorage) { try { if (c) storage?.setItem(GAZE_KEYS.calibration, JSON.stringify(c)); else storage?.removeItem(GAZE_KEYS.calibration); } catch { /* blocked */ } }
export function loadGazeSettings(storage = globalThis.localStorage) {
  let on = false; let sensitivity = 'standard';
  try { on = storage?.getItem(GAZE_KEYS.on) === '1'; } catch { /* blocked */ }
  try { const s = storage?.getItem(GAZE_KEYS.sensitivity); if (GAZE_PRESETS[s]) sensitivity = s; } catch { /* blocked */ }
  return { on, sensitivity, calibration: loadCalibration(storage) };
}
export function saveGazeOn(on, storage = globalThis.localStorage) { try { storage?.setItem(GAZE_KEYS.on, on ? '1' : '0'); } catch { /* blocked */ } }
export function saveGazeSensitivity(id, storage = globalThis.localStorage) { try { storage?.setItem(GAZE_KEYS.sensitivity, GAZE_PRESETS[id] ? id : 'standard'); } catch { /* blocked */ } }

// ---- Teleprompter guidance ----

/**
 * One-click suggestions for the teleprompter, as patches to its existing settings (`position`, `fontSize`) and the
 * new `width`. Offered when the person was reading or looking down, or the script sits far from the lens.
 * @param {{ position?:string, fontSize?:number, width?:string }} prompter
 * @param {{ reading?:boolean, down?:boolean, share?:number }} [signal]  what was seen: now (live) or a share of the take (report)
 */
export function prompterAdvice(prompter = {}, signal = {}) {
  const trouble = !!(signal.reading || signal.down) || (signal.share || 0) >= 0.25;
  const far = (prompter.position || 'top') !== 'top';
  if (!trouble && !far) return [];
  const out = [];
  if (far) out.push({ id: 'position-top', label: 'Move the script to the top, nearest the camera', patch: { position: 'top' } });
  if (trouble && (prompter.width || 'full') !== 'narrow') out.push({ id: 'width-narrow', label: 'Make the script narrower, so your eyes sweep less', patch: { width: 'narrow' } });
  if (trouble && (prompter.fontSize || 24) > 20) out.push({ id: 'font-smaller', label: 'Use a smaller font, so it sits closer together', patch: { fontSize: Math.max(18, (prompter.fontSize || 24) - 4) } });
  return out;
}

// ---- Live session: tracker + warnings + take timeline ----

/** Words for each live state. */
export const STATE_LABEL = Object.freeze({ looking: 'Looking at the camera', away: 'Looking away', down: 'Looking down', reading: 'Reading', closed: 'Eyes closed', none: 'No face' });

/**
 * The live coach for one recording. Feed it one reading at a time (about 8 a second).
 * It returns the steady state, a marker for where the eyes are relative to the lens, and a throttled warning.
 * Warnings never fire during a blink or a long closure, need the state to have lasted `warnAfterMs`, and then wait out `cooldownMs`.
 * While `recording` is true each reading is also kept (bounded) so the take has a timeline.
 */
export function createLiveGazeCoach({ sensitivity = 'standard', calibration = null, maxSamples = 36000 } = {}) {
  const tracker = createGazeTracker({ sensitivity, calibration });
  let preset = presetFor(sensitivity); let lastWarnAt = -Infinity; let warning = null; let warnUntil = 0;
  let session = null; let samples = []; let lastKept = -Infinity;

  function feed({ t, face, recording = false }) {
    const r = tracker.push({ t, face });
    if (session) {
      const p = session.add({ t, vec: r.vec, closed: r.blinking || r.raw === 'closed' });
      if (p.done) { const res = session.result(); const done = { ...res, samples: session.samples() }; session = null; return { ...view(r, t), calibration: { state: 'done', result: done } }; }
      return { ...view(r, t), calibration: { state: 'collecting', progress: p.progress } };
    }
    if (recording && t - lastKept >= 90) { // about 10 a second at most
      lastKept = t; if (samples.length < maxSamples) samples.push({ t, state: r.blinking ? (samples.at(-1)?.state || r.state) : r.state });
    }
    return view(r, t, recording);
  }

  function view(r, t, recording = false) {
    const adj = r.adj;
    const marker = adj ? { x: round(clamp(adj.gaze / 0.5, -1, 1), 100), y: round(clamp(adj.down / 0.5, -1, 1), 100) } : null; // -1..1, 0,0 = the lens
    if (warning && t > warnUntil) warning = null;
    const bad = r.state === 'away' || r.state === 'down' || r.state === 'reading';
    if (recording && bad && !r.blinking && r.since !== null && t - r.since >= preset.warnAfterMs && t - lastWarnAt >= preset.cooldownMs) {
      lastWarnAt = t; warnUntil = t + 4000;
      warning = { state: r.state, text: r.state === 'reading' ? 'You are reading. Move the script closer to the camera lens, or look up at the lens between lines.' : r.state === 'down' ? 'You are looking down. Lift your eyes to the camera lens.' : 'You are looking away from the camera. Look at the lens.' };
    }
    return { state: r.state, since: r.since, blinking: r.blinking, marker, warning, blinks: r.blinks, calibration: null };
  }

  return {
    feed,
    startCalibration() { session = createCalibrationSession(); },
    cancelCalibration() { session = null; },
    calibrating: () => !!session,
    setSensitivity(id) { preset = presetFor(id); tracker.setSensitivity(id); },
    setCalibration(c) { tracker.setCalibration(c); },
    /** The take so far as report-ready samples (ms → seconds). */
    samples: () => samples.map((s) => ({ t: s.t / 1000, state: s.state })),
    resetTake() { samples = []; lastKept = -Infinity; lastWarnAt = -Infinity; warning = null; },
    reset() { tracker.reset(); samples = []; session = null; lastKept = -Infinity; lastWarnAt = -Infinity; warning = null; },
  };
}

// ---- Offline: a recording's frames → timeline → report ----

/**
 * Run the tracker over frames read from a recording (`scanVideo` gives `{ t (s), faces:[{pts,blend}] }`).
 * @returns {{ t:number, state:string }[]}  t in seconds
 */
export function samplesFromFrames(frames = [], { sensitivity = 'standard', calibration = null } = {}) {
  const tr = createGazeTracker({ sensitivity, calibration });
  const out = [];
  for (const f of frames) {
    const face = (f.faces || []).filter((x) => x?.pts?.length).sort((a, b) => spanOf(b.pts) - spanOf(a.pts))[0] || null;
    const r = tr.push({ t: f.t * 1000, face }); // a blink keeps the state it interrupted
    // A new state is confirmed only after the dwell time, but it began when the eyes moved: date the frames since then to it.
    if (out.length && r.state !== out[out.length - 1].state && r.since !== null) for (let k = out.length - 1; k >= 0 && out[k].t * 1000 >= r.since; k -= 1) out[k].state = r.state;
    out.push({ t: f.t, state: r.state });
  }
  return out;
}
const spanOf = (pts) => { let a = Infinity; let b = -Infinity; for (const p of pts) { if (p.x < a) a = p.x; if (p.x > b) b = p.x; } return b - a; };

/**
 * Samples → consecutive segments { start, end, state } (seconds). A sample lasts until the next one; a gap longer than
 * `maxGap` (default: 1.5 s, or 2.5 typical steps when the video was sampled thinly) is 'none'; the last sample lasts one typical step.
 */
export function buildTimeline(samples = [], { duration, maxGap } = {}) {
  const s = samples.filter((x) => x && Number.isFinite(x.t)).slice().sort((a, b) => a.t - b.t);
  if (!s.length) return [];
  const steps = s.slice(1).map((x, i) => x.t - s[i].t).filter((d) => d > 0);
  const typical = median(steps) || 0.25;
  const gap = Number.isFinite(maxGap) ? maxGap : Math.max(1.5, typical * 2.5); // a thinly sampled long video is not "no face" between frames
  const segs = [];
  const add = (start, end, state) => {
    if (end <= start) return;
    const last = segs[segs.length - 1];
    if (last && last.state === state && Math.abs(last.end - start) < 1e-6) last.end = round(end, 100); else segs.push({ start: round(start, 100), end: round(end, 100), state });
  };
  s.forEach((x, i) => {
    const next = s[i + 1];
    const span = next ? next.t - x.t : typical;
    if (span > gap) { add(x.t, x.t + typical, x.state); add(x.t + typical, next ? next.t : x.t + typical, 'none'); } else add(x.t, next ? next.t : x.t + typical, x.state);
  });
  if (Number.isFinite(duration) && segs.length) { const e = segs[segs.length - 1]; if (e.end > duration) e.end = round(Math.max(e.start, duration), 100); }
  return segs.filter((g) => g.end > g.start);
}

/** Runs shorter than this (seconds) are natural movement and are not listed or penalised. */
export const MIN_RUN_S = 1;
/** The share of the take that needs a face with clear eyes before the report says anything. */
export const MIN_COVERAGE = 0.4;

/**
 * Consistency score, 0..100: 100 minus three penalties, each capped, from the runs of away / down / reading that last at least MIN_RUN_S.
 * A run ends at looking, no face or closed eyes, so closed-eye time is never part of its length; glances shorter than MIN_RUN_S add nothing to any penalty.
 *   share:      40 * min(1, notLooking / 0.5)       the share of rated time spent in qualifying runs (50% or more = the full 40)
 *   longest:    35 * min(1, longestRun / 8 s)       the longest unbroken stretch (8 seconds or more = the full 35)
 *   frequency:  25 * min(1, runsPerMinute / 6)      how often it happened (6 or more a minute = the full 25)
 * Reading counts as not looking, like the others, because the viewer sees it the same way.
 */
export function consistencyScore({ notLookingShare, longestRun, runsPerMinute }) {
  const penalty = 40 * Math.min(1, notLookingShare / 0.5) + 35 * Math.min(1, longestRun / 8) + 25 * Math.min(1, runsPerMinute / 6);
  return Math.round(clamp(100 - penalty, 0, 100));
}

const NOT_LOOKING = new Set(['away', 'down', 'reading']);

/**
 * The report. Every figure is an estimate.
 * @param {{t:number,state:string}[]} samples  from `samplesFromFrames` or the live coach
 * @param {{ duration?:number, prompter?:object, sensitivity?:string, calibrated?:boolean }} [o]
 */
export function buildGazeReport(samples = [], { duration, prompter = null, sensitivity = 'standard', calibrated = false } = {}) {
  const timeline = buildTimeline(samples, { duration });
  const total = Number.isFinite(duration) && duration > 0 ? duration : (timeline.length ? timeline[timeline.length - 1].end - timeline[0].start : 0);
  const sec = { looking: 0, away: 0, down: 0, reading: 0, closed: 0, none: 0 };
  for (const g of timeline) sec[g.state] = (sec[g.state] || 0) + (g.end - g.start);
  const rated = sec.looking + sec.away + sec.down + sec.reading;
  const covered = total > 0 ? rated / total : 0;
  const base = { estimated: true, sensitivity, calibrated, timeline, seconds: mapVals(sec), duration: round(total, 100), ratedSeconds: round(rated, 100), coverage: { percent: Math.round(covered * 100), noFaceSeconds: round(sec.none, 10), eyesClosedSeconds: round(sec.closed, 10) } };
  if (!(rated > 0) || covered < MIN_COVERAGE) {
    return { ...base, state: 'unsure', percent: null, score: null, runs: [], recommendations: [], notes: [`Not sure: your face and eyes were clear in only ${Math.round(covered * 100)}% of the video. Face the light, keep your head up and your eyes visible, and try again.`] };
  }
  const pc = (k) => Math.round((sec[k] / rated) * 100);
  const percent = { looking: pc('looking'), away: pc('away'), down: pc('down'), reading: pc('reading') };
  // Runs that need work: consecutive not-looking time (away, down and reading next to each other are one stretch), at least MIN_RUN_S.
  const runs = [];
  let cur = null;
  for (const g of timeline) {
    if (NOT_LOOKING.has(g.state)) { cur = cur ? { ...cur, end: g.end, parts: [...cur.parts, g] } : { start: g.start, end: g.end, parts: [g] }; }
    else { if (cur) runs.push(cur); cur = null; } // looking, no face or eyes shut end a stretch: closed time is never counted as looking away
  }
  if (cur) runs.push(cur);
  const listed = runs.map((r) => {
    const by = {}; for (const p of r.parts) by[p.state] = (by[p.state] || 0) + (p.end - p.start);
    const state = Object.entries(by).sort((a, b) => b[1] - a[1])[0][0];
    return { start: round(r.start, 10), end: round(r.end, 10), seconds: round(r.end - r.start, 10), state };
  }).filter((r) => r.seconds >= MIN_RUN_S);
  const longest = listed.reduce((m, r) => Math.max(m, r.seconds), 0);
  const minutes = Math.max(rated / 60, 1 / 60);
  const notLookingShare = listed.reduce((m, r) => m + r.seconds, 0) / rated; // only runs of at least MIN_RUN_S are penalised; `percent` above keeps every second
  const score = consistencyScore({ notLookingShare, longestRun: longest, runsPerMinute: listed.length / minutes });
  const state = percent.looking >= 70 ? 'good' : percent.looking >= 40 ? 'ok' : 'low';
  const rep = { ...base, state, percent, score, runs: listed.sort((a, b) => b.seconds - a.seconds).slice(0, 12).sort((a, b) => a.start - b.start), longestRun: round(longest, 10), eyeContactSeconds: round(sec.looking, 10) };
  const recommendations = recommend(rep, prompter);
  const notes = [
    state === 'good' ? `You looked toward the camera for about ${percent.looking}% of the time we could see your eyes. That reads as natural eye contact.`
      : state === 'ok' ? `You looked toward the camera for about ${percent.looking}% of the time we could see your eyes. Try looking at the lens, not at the screen, while you speak.`
        : `You looked away from the camera for most of the video (toward the camera about ${percent.looking}%). Look at the lens, and put your notes just below it.`,
    'Estimated from a webcam picture, not measured. Looking away briefly (and blinking) is natural and is not counted against you.',
  ];
  return { ...rep, recommendations, notes };
}
const mapVals = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v, 10)]));

/** Plain-words advice from a report. */
export function recommend(rep, prompter = null) {
  const out = [];
  const p = rep.percent;
  if (!p) return out;
  if (p.reading >= 20 || (p.reading + p.down) >= 30) out.push('You spent a lot of the take reading or looking down. Move the script to the top of the preview, nearest the camera, make it narrower, and look up at the lens at the end of each sentence.');
  else if (p.down >= 12) out.push('You looked down for part of the take. Keep notes just under the lens, and glance back up between points.');
  if (p.away >= 20) out.push('You looked to the side for a good part of the take. Keep the camera and anything you read straight in front of you.');
  if (rep.longestRun >= 8) out.push(`The longest stretch away from the camera was ${Math.round(rep.longestRun)} seconds (starting ${fmtTime(rep.runs.find((r) => r.seconds === rep.longestRun)?.start ?? 0)}). Break long reads into short lines you can say while looking at the lens.`);
  if (rep.coverage.percent < 80) out.push(`Your eyes were clear in ${rep.coverage.percent}% of the video, so these figures cover only that part. Face the light and keep your head up.`);
  if (rep.coverage.eyesClosedSeconds >= 3) out.push('Your eyes were shut or hidden for several seconds (counted separately, not as looking away).');
  if (!rep.calibrated) out.push('For a closer fit to you, calibrate: look at the camera lens for 3 seconds in the recorder.');
  if (!out.length) out.push('Nothing needs fixing. Keep looking at the lens when you make your main points.');
  void prompter;
  return out;
}
