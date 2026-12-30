// src/lib/recorder/eyeCorrect.js
//
// EXPERIMENTAL, small gaze adjustment for the recorder. Pure geometry: no model, canvas or camera here, so every rule is unit tested.
//
// What it does: given MediaPipe Face Landmarker landmarks (478 points, irises included) it works out, per eye, how far to
// slide the iris toward the middle of the eyelid opening. The shift is
//   - proportional to the measured deviation (zero when the eye already points at the lens: no fixed stare),
//   - scaled by the strength (0..1) and clamped to a small share of the eye (default 15 % of the centre-to-corner distance),
//   - kept inside the eyelid opening (the iris never leaves it),
//   - faded out (never switched off abruptly) on a blink, a turned or tilted head, a large look-away, a face that is too small,
//     cut by the frame edge, or tracked badly, and when no landmarks have arrived for a while.
// It is NOT a gaze-redirection model: nothing is learned or downloaded, and a large look-away is deliberately left alone.
//
// Limits that cannot be detected from landmarks (stated, not guessed): glasses, glare and reflections, heavy eye make-up, a hand
// or hair over the eye, and how natural the result looks on a real face. The renderer (eyeCorrectRender.js) draws the result.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** MediaPipe Face Mesh indices (478-point model with irises). "right"/"left" are the person's eyes (right is on the left of the picture). */
export const EYES = Object.freeze({
  right: Object.freeze({
    corners: [33, 133], up: 159, down: 145, iris: 468, ring: [469, 470, 471, 472],
    // Eyelid contour, in order around the opening.
    contour: [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7],
  }),
  left: Object.freeze({
    corners: [263, 362], up: 386, down: 374, iris: 473, ring: [474, 475, 476, 477],
    contour: [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249],
  }),
});
const NOSE = 1;
const CHEEK = { a: 234, b: 454 };

/** Defaults. Everything here is conservative: the feature is experimental and small adjustments only. */
export const EYE_CORRECT_DEFAULTS = Object.freeze({
  strength: 0.4, // 0..1 share of the measured deviation that is corrected
  maxShiftFrac: 0.15, // clamp: share of the centre-to-corner distance (half the eye width) the iris may move
  verticalWeight: 0.5, // up/down deviation is corrected less than sideways (vertical changes read as odd sooner, and the landmark height is the noisier reading)
  deadband: 0.04, // deviation (share of the eye width) that is ignored: an eye already at the lens, within natural wobble, is left alone
  rampStart: 0.16, // a look-away larger than this (share of the eye width) is corrected less ...
  rampEnd: 0.30, // ... and not at all from here: large look-aways are not "fixed"
  turnStart: 0.10, turnEnd: 0.18, // head turn (0 = facing the camera; the coaching "looking" limit is 0.12)
  rollStart: 0.30, rollEnd: 0.50, // head tilt in radians (about 17 to 29 degrees)
  minEyePx: 12, goodEyePx: 28, // eye width in pixels: below the first, nothing; full from the second
  blinkClosed: 0.12, blinkOpen: 0.20, // eyelid opening as a share of the eye width: closed below the first, fully open from the second
  blinkShapeStart: 0.35, blinkShapeEnd: 0.6, // blendshape blink score (when the model supplies it)
  edgeMargin: 0.005, // eye points closer than this to the picture edge count as cut off
  staleStart: 600, staleEnd: 1200, // ms since the last landmark result: fade out (the model looks every 80 to 300 ms)
  tau: 110, // ms: smoothing of the shift
  deadbandPx: 0.12, // pixels of the shift that are ignored (stops shimmer)
  gateTau: 45, gateRelease: 140, // ms: how fast the blink gate closes and reopens
  fadeIn: 450, fadeOut: 180, // ms for the whole-correction fade up and down
  minClear: 0.35, // the iris edge keeps at least this share of its radius clear of the eyelid
});

export const clampSettings = (o = {}) => {
  const d = EYE_CORRECT_DEFAULTS;
  const num = (v, lo, hi, def) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, lo, hi) : def; };
  return {
    ...d,
    ...o,
    strength: num(o.strength, 0, 1, d.strength),
    maxShiftFrac: num(o.maxShiftFrac, 0, 0.25, d.maxShiftFrac), // hard ceiling: never more than 25 % whatever is asked
  };
};

// ---- geometry helpers (pixel space) ----

const pt = (lm, i, w, h) => { const p = lm[i]; return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x * w, y: p.y * h } : null; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Distance from p to the polygon's edge, positive inside, negative outside. */
export function signedDistance(poly, p) {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i]; const b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    const abx = b.x - a.x; const aby = b.y - a.y;
    const len2 = abx * abx + aby * aby || 1e-9;
    const t = clamp(((p.x - a.x) * abx + (p.y - a.y) * aby) / len2, 0, 1);
    best = Math.min(best, Math.hypot(p.x - (a.x + t * abx), p.y - (a.y + t * aby)));
  }
  return inside ? best : -best;
}

/**
 * Everything the correction needs about one eye. null when a landmark is missing or the eye is degenerate.
 * Pixel coordinates (landmarks are normalised, `w` x `h` is the picture).
 */
export function eyeGeometry(lm, w, h, side) {
  const def = EYES[side];
  if (!def || !Array.isArray(lm) || lm.length < 478) return null;
  const a = pt(lm, def.corners[0], w, h); const b = pt(lm, def.corners[1], w, h);
  const up = pt(lm, def.up, w, h); const down = pt(lm, def.down, w, h);
  const iris = pt(lm, def.iris, w, h);
  if (!a || !b || !up || !down || !iris) return null;
  const polygon = def.contour.map((i) => pt(lm, i, w, h));
  if (polygon.some((p) => !p)) return null;
  const ring = def.ring.map((i) => pt(lm, i, w, h)).filter(Boolean);
  const radius = ring.length ? ring.reduce((s, p) => s + dist(p, iris), 0) / ring.length : 0;
  const width = dist(a, b);
  const opening = down.y - up.y;
  if (!(width > 1e-6) || !(radius > 0)) return null;
  return {
    side, polygon, iris, radius, width,
    corners: [a, b],
    center: { x: (a.x + b.x) / 2, y: (up.y + down.y) / 2 }, // the middle of the eyelid opening
    openness: opening / width, // eyelid opening as a share of the eye width
    roll: b.x >= a.x ? Math.atan2(b.y - a.y, b.x - a.x) : Math.atan2(a.y - b.y, a.x - b.x), // tilt of the eye line, from the picture's left corner to its right
  };
}

/**
 * The shift (pixels) that moves the iris toward the middle of the opening, before any smoothing or fade.
 * `limited` says why it is smaller than asked: 'looking' (already at the lens), 'range' (a look-away too large to touch),
 * 'clamp' (the share limit) or 'lid' (kept inside the opening).
 */
export function irisShift(g, settings = EYE_CORRECT_DEFAULTS, shared = null) {
  const s = clampSettings(settings);
  // `shared` is the two eyes' average deviation (share of the eye width). Landmark noise differs eye to eye, so one eye can
  // look centred and the other 14 % off in the same frame; moving them by different amounts would look cross-eyed. Both eyes
  // follow the average, like the gaze measure in gaze.js does.
  const vx = shared ? shared.x * g.width : g.center.x - g.iris.x;
  const vy = (shared ? shared.y * g.width : g.center.y - g.iris.y) * s.verticalWeight;
  const mag = Math.hypot(vx, vy);
  const norm = mag / g.width;
  const out = { dx: 0, dy: 0, deviation: norm, gain: 1, limited: null };
  if (norm <= s.deadband) { out.limited = 'looking'; return out; }
  // Soft deadband: continuous from zero, so a tiny wobble around "looking" cannot flick the eye.
  const soft = (mag - s.deadband * g.width) / mag;
  out.gain = 1 - smoothstep(s.rampStart, s.rampEnd, norm);
  let dx = vx * soft * s.strength * out.gain;
  let dy = vy * soft * s.strength * out.gain;
  if (out.gain < 1) out.limited = 'range';
  const limit = s.maxShiftFrac * (g.width / 2);
  const m = Math.hypot(dx, dy);
  if (m > limit && m > 0) { dx *= limit / m; dy *= limit / m; out.limited = 'clamp'; }
  // Keep the iris inside the eyelid opening: shrink the shift until its edge keeps clear of the lid.
  const needed = Math.min(signedDistance(g.polygon, g.iris), s.minClear * g.radius);
  let scale = 1;
  const at = (k) => signedDistance(g.polygon, { x: g.iris.x + dx * k, y: g.iris.y + dy * k });
  if (at(1) < needed) {
    let lo = 0; let hi = 1;
    for (let i = 0; i < 8; i += 1) { const mid = (lo + hi) / 2; if (at(mid) >= needed) lo = mid; else hi = mid; }
    scale = lo;
    out.limited = 'lid';
  }
  out.dx = dx * scale || 0; out.dy = dy * scale || 0; // `|| 0` turns a negative zero into 0
  return out;
}

/** Head turn like gaze.js (nose against the cheeks, 0 = facing the camera); null when the points are missing. */
export function headTurn(lm) {
  const n = lm?.[NOSE]; const a = lm?.[CHEEK.a]; const b = lm?.[CHEEK.b];
  if (!n || !a || !b || Math.abs(b.x - a.x) < 1e-6) return null;
  return (n.x - a.x) / (b.x - a.x) - 0.5;
}

const blendshapeScore = (blendshapes, name) => {
  const list = blendshapes?.categories || blendshapes;
  if (!Array.isArray(list)) return 0;
  const hit = list.find((c) => c?.categoryName === name);
  return Number(hit?.score) || 0;
};

/**
 * One reading of the landmarks: per-eye shift and the gains (0..1) that fade the correction.
 * @param {{x:number,y:number}[]|null} lm  478 normalised landmarks of one face, or null
 * @param {{width:number,height:number,blendshapes?:any,settings?:object}} o
 */
export function planCorrection(lm, { width, height, blendshapes = null, settings = EYE_CORRECT_DEFAULTS } = {}) {
  const s = clampSettings(settings);
  const plan = { ok: false, eyes: [], gains: { track: 0, turn: 0, roll: 0, size: 0, frame: 0 }, reason: 'no_face', turn: null };
  if (!Array.isArray(lm) || lm.length < 478 || !(width > 0) || !(height > 0)) return plan;
  const geo = ['right', 'left'].map((side) => eyeGeometry(lm, width, height, side));
  if (geo.some((g) => !g)) { plan.reason = 'no_eyes'; return plan; }
  const turn = headTurn(lm);
  if (turn === null) { plan.reason = 'no_eyes'; return plan; }
  const m = s.edgeMargin;
  const inFrame = geo.every((g) => g.polygon.every((p) => p.x >= m * width && p.x <= (1 - m) * width && p.y >= m * height && p.y <= (1 - m) * height));
  const minWidth = Math.min(...geo.map((g) => g.width));
  const roll = Math.abs((geo[0].roll + geo[1].roll) / 2);
  const gains = {
    frame: inFrame ? 1 : 0,
    size: smoothstep(s.minEyePx, s.goodEyePx, minWidth),
    turn: 1 - smoothstep(s.turnStart, s.turnEnd, Math.abs(turn)),
    roll: 1 - smoothstep(s.rollStart, s.rollEnd, roll),
    track: 1,
  };
  plan.gains = gains;
  plan.turn = turn;
  // The common deviation of the two eyes (toward the middle of the opening), as a share of each eye's width.
  const shared = {
    x: geo.reduce((a, g) => a + (g.center.x - g.iris.x) / g.width, 0) / geo.length,
    y: geo.reduce((a, g) => a + (g.center.y - g.iris.y) / g.width, 0) / geo.length,
  };
  plan.eyes = geo.map((g) => {
    const shift = irisShift(g, s, shared);
    const blink = Math.max(blendshapeScore(blendshapes, g.side === 'right' ? 'eyeBlinkRight' : 'eyeBlinkLeft'), 0);
    const gate = smoothstep(s.blinkClosed, s.blinkOpen, g.openness) * (1 - smoothstep(s.blinkShapeStart, s.blinkShapeEnd, blink));
    const feather = clamp(0.25 * Math.max(0, g.openness) * g.width, 1.5, 6);
    return { side: g.side, polygon: g.polygon, iris: g.iris, radius: g.radius, width: g.width, openness: g.openness, shift, gate, feather };
  });
  plan.ok = true;
  plan.reason = null;
  return plan;
}

/** Plain-language text for each reason, for the status line (wording: experimental, small adjustments only). */
export const REASON_TEXT = Object.freeze({
  no_face: 'No face found',
  no_eyes: 'Eyes not clear',
  tracking_unstable: 'Tracking is jumping',
  stale: 'Tracking paused',
  out_of_frame: 'Face is cut by the picture edge',
  eyes_too_small: 'Face too small or far away',
  head_turn: 'Head turned too far',
  head_roll: 'Head tilted too far',
  look_away_too_large: 'Looking too far away to adjust',
  blink: 'Blinking',
  looking_at_camera: 'Already looking at the camera',
  off: 'Off',
});

/** What landmarks cannot tell us. Shown in the notes so nobody mistakes "no warning" for "verified". */
export const UNDETECTABLE = Object.freeze([
  'glasses, glare or reflections over the eyes',
  'a hand, hair or a microphone over an eye',
  'whether the result looks natural on a real face (only a person watching can judge that)',
]);

/**
 * The stateful part: call `step` every frame with the latest landmark result (the same result may be passed many times;
 * mark it `fresh` only the first time). It smooths the shift, fades the correction in and out, and reports why it is reduced.
 */
export function createCorrector(options = {}) {
  let s = clampSettings(options);
  const eyes = { right: { x: 0, y: 0, gate: 0 }, left: { x: 0, y: 0, gate: 0 } };
  let env = 0; // 0..1 fade of the whole correction
  let lastT = null;
  let plan = null;
  let lastOk = null; // the last usable reading: its eyes are kept to fade out on instead of cutting off
  let planAt = -Infinity;
  let prevIris = null;
  let stability = 1;

  const reset = () => { eyes.right = { x: 0, y: 0, gate: 0 }; eyes.left = { x: 0, y: 0, gate: 0 }; env = 0; lastT = null; plan = null; lastOk = null; planAt = -Infinity; prevIris = null; stability = 1; };

  const step = ({ landmarks = null, blendshapes = null, fresh = true, width, height, now }) => {
    const dt = lastT === null ? 16 : clamp(now - lastT, 0, 250);
    lastT = now;
    if (fresh) {
      plan = planCorrection(landmarks, { width, height, blendshapes, settings: s });
      if (plan.ok) {
        planAt = now; lastOk = plan;
        // A sudden jump of the iris between two readings means flicker, not a real movement: do not trust it.
        const iris = plan.eyes.map((e) => e.iris);
        if (prevIris) {
          const jump = Math.max(...iris.map((p, i) => dist(p, prevIris[i]) / plan.eyes[i].width));
          stability = 1 - smoothstep(0.25, 0.5, jump);
        } else stability = 1;
        prevIris = iris;
      } else { prevIris = null; }
    }
    const reasons = []; // [reason, gain]
    let track = 0;
    if (!plan || !plan.ok) {
      reasons.push([plan?.reason || 'no_face', 0]);
    } else {
      const g = plan.gains;
      const age = now - planAt;
      const stale = 1 - smoothstep(s.staleStart, s.staleEnd, age);
      reasons.push(['stale', stale], ['out_of_frame', g.frame], ['eyes_too_small', g.size], ['head_turn', g.turn], ['head_roll', g.roll], ['tracking_unstable', stability]);
      track = Math.min(stale, g.frame, g.size, g.turn, g.roll, stability);
    }
    // Fade the whole correction toward `track`, quickly down and slowly up (no pop either way).
    const up = dt / s.fadeIn; const down = dt / s.fadeOut;
    env = track > env ? Math.min(track, env + up) : Math.max(track, env - down);

    const out = [];
    let blinkGain = 1; let rangeGain = 1; let maxShift = 0;
    const aE = 1 - Math.exp(-dt / s.tau);
    for (const e of lastOk?.eyes || []) {
      const st = eyes[e.side];
      const rate = e.gate < st.gate ? s.gateTau : s.gateRelease;
      if (plan?.ok) st.gate += (e.gate - st.gate) * (1 - Math.exp(-dt / rate));
      // Exponential smoothing with a dead band: tiny changes of the target are ignored, so the eye never shimmers.
      const tx = e.shift.dx; const ty = e.shift.dy;
      if (plan?.ok && Math.hypot(tx - st.x, ty - st.y) >= s.deadbandPx) { st.x += (tx - st.x) * aE; st.y += (ty - st.y) * aE; }
      blinkGain = Math.min(blinkGain, e.gate);
      rangeGain = Math.min(rangeGain, e.shift.limited === 'looking' ? 1 : e.shift.gain);
      const k = env * st.gate;
      const dx = st.x * k; const dy = st.y * k;
      maxShift = Math.max(maxShift, Math.hypot(dx, dy));
      out.push({ side: e.side, polygon: e.polygon, dx, dy, feather: e.feather, iris: e.iris, radius: e.radius });
    }
    if (plan?.ok) reasons.push(['look_away_too_large', rangeGain], ['blink', blinkGain]);
    // The status: the weakest cause below one half names the reason; otherwise "correcting" or "already looking".
    const worst = reasons.reduce((m, r) => (r[1] < m[1] ? r : m), ['', 1]);
    let state = 'correcting'; let reason = null;
    if (worst[1] < 0.5 || (env < 0.05 && track < 0.5)) { state = 'bypassed'; reason = worst[0] || 'no_face'; }
    else if (maxShift < 0.15) { state = 'idle'; reason = 'looking_at_camera'; }
    const confidence = plan?.ok ? clamp(track, 0, 1) : 0;
    return { state, reason, confidence, fade: env, eyes: out, maxShift, active: maxShift >= 0.05 };
  };

  return {
    step,
    reset,
    setSettings(next) { s = clampSettings({ ...s, ...next }); },
    get settings() { return s; },
  };
}

/** One line for the live status (plain words; never says "fixed" or "AI eye contact"). */
export function statusLine(st) {
  if (!st) return REASON_TEXT.off;
  const pct = `${Math.round((st.confidence || 0) * 100)}%`;
  if (st.state === 'bypassed') return `Bypassed: ${REASON_TEXT[st.reason] || st.reason} (tracking ${pct})`;
  if (st.state === 'idle') return `${REASON_TEXT.looking_at_camera}: no adjustment (tracking ${pct})`;
  return `Small adjustment active (tracking ${pct})`;
}
