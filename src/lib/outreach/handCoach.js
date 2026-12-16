// src/lib/outreach/handCoach.js
//
// Free, in-browser hand coaching from the 21 hand points per hand (MediaPipe Gesture Recognizer, which returns the
// same landmarks as the Hand Landmarker next to its gesture label; see `vision/models.js`). Pure functions over frames
// that were already read: `{ t, hands: [{ pts, side, gesture }] }`, tested without a browser or a model.
//
// Movement, "excessive" and "cut off" are estimates from sampled frames; the limits are exported and can be passed in.
// Pointing and annotation spots are logic written here on top of the landmarks, not a ready-made model feature.
const round = (v, n = 1000) => Math.round(v * n) / n;
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Starting points; pass `limits` to `handReport` to change them. */
export const HAND_LIMITS = Object.freeze({
  edge: 0.01,          // a hand point within this of the picture's edge (or outside it) counts as cut off
  busy: 0.6,           // palm speed, in picture-widths per second, from which hands count as busy
  excessive: 1.2,      // ... and from which movement is flagged as too much
  still: 0.12,         // below this the hands are still
  pointHold: 0.3,      // seconds a pointing hand must stay pointing to count as a point
});

// Landmark indices.
const WRIST = 0;
const PALM = [0, 5, 9, 13, 17];
const FINGERS = { index: [8, 6], middle: [12, 10], ring: [16, 14], pinky: [20, 18] }; // [tip, pip]

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Bounding box of one hand in 0..1 (points may sit just outside when the hand is partly out of the picture). */
export function handBox(pts = []) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const p of pts) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
  }
  if (!Number.isFinite(x0)) return null;
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

/** The middle of the palm. */
export function palmCentre(pts = []) {
  const p = PALM.map((i) => pts[i]).filter(Boolean);
  if (p.length < 3) return null;
  return { x: mean(p.map((q) => q.x)), y: mean(p.map((q) => q.y)) };
}

/** Is any part of the hand at or past the edge of the picture? */
export function handCutOff(pts = [], edge = HAND_LIMITS.edge) {
  return pts.some((p) => p && (p.x < edge || p.x > 1 - edge || p.y < edge || p.y > 1 - edge));
}

const extended = (pts, [tip, pip]) => {
  const w = pts[WRIST]; const t = pts[tip]; const p = pts[pip];
  if (!w || !t || !p) return null;
  return dist(t, w) > dist(p, w) * 1.12;
};

/**
 * Is this hand pointing: the index finger out and the other three curled in?
 * @returns {{ at:{x:number,y:number}, toward:{x:number,y:number}, angle:number } | null}
 *   `at`: the fingertip; `toward`: a spot a short way along the finger's direction; `angle`: degrees, 0 = to the
 *   right of the picture, 90 = down.
 */
export function pointing(pts = []) {
  if (pts.length < 21) return null;
  const e = Object.fromEntries(Object.entries(FINGERS).map(([k, v]) => [k, extended(pts, v)]));
  if (e.index !== true || e.middle !== false || e.ring !== false || e.pinky !== false) return null;
  const tip = pts[8]; const base = pts[5];
  const dx = tip.x - base.x; const dy = tip.y - base.y; const n = Math.hypot(dx, dy);
  if (n < 1e-6) return null;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  return {
    at: { x: round(clamp01(tip.x)), y: round(clamp01(tip.y)) },
    toward: { x: round(clamp01(tip.x + (dx / n) * 0.18)), y: round(clamp01(tip.y + (dy / n) * 0.18)) },
    angle: round((Math.atan2(dy, dx) * 180) / Math.PI, 10),
  };
}

/**
 * Pair hands between two frames: the same side label when there is one, else the nearest palm.
 * @returns {[any, any][]}
 */
function pairs(a, b) {
  const out = []; const used = new Set();
  for (const h of a) {
    const ci = palmCentre(h.pts);
    if (!ci) continue;
    let best = -1; let bd = Infinity;
    b.forEach((g, i) => {
      if (used.has(i)) return;
      const cg = palmCentre(g.pts);
      if (!cg) return;
      const same = h.side && g.side && h.side === g.side ? 0 : 0.5;
      const d = dist(ci, cg) + same;
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0) { used.add(best); out.push([h, b[best]]); }
  }
  return out;
}

/**
 * Stretches of the recording where the hands are fully in view, cut off, or not there, for a timeline bar.
 * Each frame stands for the time until the next frame.
 * @returns {{ start:number, end:number, state:'visible'|'cut'|'none' }[]}
 */
export function visibilityTimeline(frames = [], { duration, edge = HAND_LIMITS.edge } = {}) {
  if (!frames.length) return [];
  const steps = []; for (let i = 1; i < frames.length; i += 1) steps.push(frames[i].t - frames[i - 1].t);
  const step = steps.length ? steps.sort((a, b) => a - b)[steps.length >> 1] : 1;
  const end = Number.isFinite(duration) && duration > frames[frames.length - 1].t ? duration : frames[frames.length - 1].t + step;
  const out = [];
  frames.forEach((f, i) => {
    const hands = f.hands || [];
    const state = !hands.length ? 'none' : hands.some((h) => handCutOff(h.pts, edge)) ? 'cut' : 'visible';
    const start = i === 0 ? 0 : (f.t + frames[i - 1].t) / 2;
    const stop = i === frames.length - 1 ? end : (f.t + frames[i + 1].t) / 2;
    const last = out[out.length - 1];
    if (last && last.state === state) last.end = round(stop, 100);
    else out.push({ start: round(start, 100), end: round(stop, 100), state });
  });
  return out;
}

/**
 * What the frames show about the hands.
 * @param {{ t:number, hands:{pts:any[],side?:string|null,gesture?:{name:string,score:number}|null}[] }[]} frames
 * @param {{ width?:number, height?:number, duration?:number, limits?:Partial<typeof HAND_LIMITS> }} [o]
 */
export function handReport(frames = [], { width = 1, height = 1, duration, limits: custom } = {}) {
  const L = { ...HAND_LIMITS, ...(custom || {}) };
  const total = frames.length;
  const withHands = frames.filter((f) => (f.hands || []).length);
  const base = { total, seen: withHands.length, share: total ? round(withHands.length / total, 100) : 0 };
  const timeline = visibilityTimeline(frames, { duration, edge: L.edge });
  if (!total) return { ...base, state: 'unsure', timeline, notes: ['No frames were checked.'], movement: null, cut: { share: 0, times: [] }, points: [], gestures: [] };

  // Cut off at the edge.
  const cutFrames = withHands.filter((f) => f.hands.some((h) => handCutOff(h.pts, L.edge)));
  const cutRuns = timeline.filter((s) => s.state === 'cut');
  const cut = { share: withHands.length ? round(cutFrames.length / withHands.length, 100) : 0, times: cutRuns };

  // Movement: how fast the palms travel, in picture-widths per second, over frames close enough to compare.
  const aspect = width / height;
  const speeds = [];
  let peak = null;
  for (let i = 1; i < frames.length; i += 1) {
    const dt = frames[i].t - frames[i - 1].t;
    if (!(dt > 0) || dt > 1.5) continue;
    for (const [a, b] of pairs(frames[i - 1].hands || [], frames[i].hands || [])) {
      const ca = palmCentre(a.pts); const cb = palmCentre(b.pts);
      if (!ca || !cb) continue;
      const v = Math.hypot(cb.x - ca.x, (cb.y - ca.y) / aspect) / dt;
      speeds.push(v);
      if (!peak || v > peak.speed) peak = { t: frames[i].t, speed: v };
    }
  }
  const speed = mean(speeds);
  const level = speed === null ? null : speed >= L.excessive ? 'excessive' : speed >= L.busy ? 'busy' : speed >= L.still ? 'natural' : 'still';
  const movement = speed === null ? null : { level, speed: round(speed, 100), peakAt: peak ? round(peak.t, 10) : null, samples: speeds.length };

  // Gestures the model named, and pointing.
  const counts = {};
  for (const f of withHands) for (const h of f.hands) { const n = h.gesture?.name; if (n && n !== 'None' && h.gesture.score >= 0.5) counts[n] = (counts[n] || 0) + 1; }
  const gestures = Object.entries(counts).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  const points = pointEvents(frames, L);

  const notes = [];
  if (!withHands.length) notes.push('No hands were seen. That is fine if you do not use them; if you do, keep them inside the picture.');
  else {
    notes.push(`Your hands were in view in about ${Math.round(base.share * 100)}% of the frames.`);
    if (cut.share > 0.2) notes.push(`A hand was cut off by the edge of the picture in about ${Math.round(cut.share * 100)}% of those frames${cutRuns.length ? ` (around ${cutRuns.slice(0, 3).map((r) => fmtTime(r.start)).join(', ')})` : ''}. Gesture higher or closer to the middle, or sit further back.`);
    if (level === 'excessive') notes.push(`Your hands move a lot (${movement.speed} picture-widths a second on average${movement.peakAt !== null ? `, most around ${fmtTime(movement.peakAt)}` : ''}). Slower, smaller gestures read as calmer.`);
    else if (level === 'busy') notes.push('Your hands are busy. That can read as energetic; keep the key moments still.');
    else if (level === 'still') notes.push('Your hands are mostly still.');
    if (points.length) notes.push(`You pointed ${points.length === 1 ? 'once' : `${points.length} times`}${points[0] ? `, first around ${fmtTime(points[0].start)}` : ''}. You can mark those spots with an arrow.`);
  }
  notes.push(`An estimate from ${total} frames; fast movement between frames is under-counted.`);
  return { ...base, state: 'ok', timeline, cut, movement, gestures, points, notes };
}

/** Times the presenter pointed, as stretches (merged frames), each with the fingertip spot and where it points. */
export function pointEvents(frames = [], limits = HAND_LIMITS) {
  const out = []; let run = null;
  const step = frames.length > 1 ? (frames[frames.length - 1].t - frames[0].t) / (frames.length - 1) : 0;
  const close = () => { if (run) { if (run.end - run.start + step >= limits.pointHold - 1e-9) out.push(run); run = null; } };
  for (const f of frames) {
    let found = null;
    for (const h of f.hands || []) { const p = pointing(h.pts); if (p) { found = p; break; } }
    if (!found) { close(); continue; }
    run = run ? { ...run, end: f.t, at: found.at, toward: found.toward, angle: found.angle } : { start: f.t, end: f.t, at: found.at, toward: found.toward, angle: found.angle };
  }
  close();
  return out.map((r) => ({ ...r, start: round(r.start, 100), end: round(r.end, 100) }));
}

// ---- Cropping around the speaker ----

/**
 * The box that holds the face and, when `hands` is on, the hands that were in view in the last `carry` seconds
 * (so a hand that flickers in and out does not make the crop jump).
 * @param {{ t:number, faces?:any[], hands?:any[] }} frame
 */
export function subjectBox(frames, index, { hands = true, carry = 1, faceBoxOf } = {}) {
  const f = frames[index];
  const boxes = [];
  const face = faceBoxOf ? faceBoxOf(f) : null;
  if (face) boxes.push(face);
  if (hands) {
    for (let i = index; i >= 0 && f.t - frames[i].t <= carry; i -= 1) {
      for (const h of frames[i].hands || []) { const b = handBox(h.pts); if (b) boxes.push(b); }
      if (i === index && boxes.length > (face ? 1 : 0)) break; // hands in this very frame: no need to look back
    }
  }
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b.x0)); const y0 = Math.min(...boxes.map((b) => b.y0));
  const x1 = Math.max(...boxes.map((b) => b.x1)); const y1 = Math.max(...boxes.map((b) => b.y1));
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

/**
 * Do the subject boxes fit inside the crop window of a frame of another shape?
 * The window is the part of the picture a `dstAspect` frame shows at `zoom`.
 * @returns {{ fits:boolean, share:number, windowW:number, windowH:number }}
 */
export function fitsWindow(boxes, { srcAspect, dstAspect, zoom = 1 } = {}) {
  const z = Math.max(1, Number(zoom) || 1);
  const windowW = Math.min(1, dstAspect / srcAspect) / z;
  const windowH = Math.min(1, srcAspect / dstAspect) / z;
  const list = (boxes || []).filter(Boolean);
  if (!list.length || !(srcAspect > 0) || !(dstAspect > 0)) return { fits: true, share: 1, windowW, windowH };
  const ok = list.filter((b) => b.x1 - b.x0 <= windowW + 1e-9 && b.y1 - b.y0 <= windowH + 1e-9);
  return { fits: ok.length === list.length, share: round(ok.length / list.length, 100), windowW: round(windowW), windowH: round(windowH) };
}
