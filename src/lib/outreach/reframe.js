// src/lib/outreach/reframe.js
//
// Dynamic face tracking, automatic pan and zoom, and hand-aware cropping, as clip keyframes the composition already
// plays (`clip.keyframes`: x and y as % of the frame, scale; seconds from the clip's start).
//
// The scan stores a small TRACK of where the speaker was over the recording (source seconds, so cutting or trimming the
// recording does not break it): one row per sampled frame, `[t, faceX, faceY, faceHeight, boxX, boxY, boxW, boxH]`, all
// 0..1 of the picture. The keyframes are built from the track when the video is built, for the current shape and zoom,
// so changing the shape reframes without scanning again. Pure functions; no model or browser needed here.
import { faceBox, framingOffset } from './faceFrame.js';
import { mainFace } from './faceCoach.js';
import { subjectBox } from './handCoach.js';

const round = (v, n = 1000) => Math.round(v * n) / n;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const TRACK_MAX = 400;
/** Fewest rows that make a track, and the share of frames the face must have been found in. */
export const TRACK_MIN = 4;
export const TRACK_MIN_SHARE = 0.4;

/** Face height (share of the picture) the automatic zoom aims for inside the crop window. */
export const TARGET_FACE_IN_WINDOW = 0.42;
/** Never zoom in further than this on top of the chosen zoom. */
export const MAX_AUTO_ZOOM = 1.6;
/** Movement smaller than this (share of the picture) is ignored, so the picture does not wobble. */
export const DEAD_ZONE = 0.012;

// ---- The track ----

/**
 * Scan frames → the stored track. Frames where no face was found are left out (the path holds across them).
 * @param {{ t:number, faces?:any[], hands?:any[] }[]} frames
 * @returns {number[][] | null}  null when the face was found too rarely to follow
 */
export function trackFromFrames(frames = []) {
  const rows = [];
  frames.forEach((f, i) => {
    const face = mainFace(f);
    const fb = face ? faceBox(face.pts) : null;
    if (!fb) return;
    const u = subjectBox(frames, i, { hands: true, carry: 1, faceBoxOf: () => fb });
    rows.push([round(f.t, 100), round(fb.cx), round(fb.cy), round(fb.y1 - fb.y0), round(u.cx), round(u.cy), round(u.x1 - u.x0), round(u.y1 - u.y0)]);
  });
  if (rows.length < TRACK_MIN || !frames.length || rows.length / frames.length < TRACK_MIN_SHARE) return null;
  if (rows.length <= TRACK_MAX) return rows;
  // Too many rows to store: keep an even spread.
  const keep = []; const step = (rows.length - 1) / (TRACK_MAX - 1);
  for (let i = 0; i < TRACK_MAX; i += 1) keep.push(rows[Math.round(i * step)]);
  return keep;
}

/** A stored track made safe: numbers only, sorted by time, capped. Anything unusable becomes null. */
export function cleanTrack(raw) {
  if (!Array.isArray(raw)) return null;
  const rows = raw
    .filter((r) => Array.isArray(r) && r.length >= 8 && r.slice(0, 8).every((v) => Number.isFinite(Number(v))))
    .map((r) => r.slice(0, 8).map((v, i) => (i === 0 ? Math.max(0, Number(v)) : clamp(Number(v), 0, 1.5))))
    .sort((a, b) => a[0] - b[0])
    .slice(0, TRACK_MAX);
  return rows.length >= TRACK_MIN ? rows : null;
}

// ---- Smoothing ----

const med3 = (xs) => xs.map((_, i) => {
  const w = [xs[Math.max(0, i - 1)], xs[i], xs[Math.min(xs.length - 1, i + 1)]].sort((a, b) => a - b);
  return w[1];
});

/** Smooth one series: drop one-off jumps, then average forward and backward so the path has no lag; then a dead zone. */
export function smooth(xs, { alpha = 0.45, dead = DEAD_ZONE } = {}) {
  if (xs.length < 2) return xs.slice();
  const m = med3(xs);
  const fwd = []; const bwd = new Array(m.length);
  m.forEach((v, i) => fwd.push(i ? alpha * v + (1 - alpha) * fwd[i - 1] : v));
  for (let i = m.length - 1; i >= 0; i -= 1) bwd[i] = i < m.length - 1 ? alpha * m[i] + (1 - alpha) * bwd[i + 1] : m[i];
  const avg = fwd.map((v, i) => (v + bwd[i]) / 2);
  // Hold still until the path has really moved, then follow it.
  const out = [avg[0]];
  for (let i = 1; i < avg.length; i += 1) out.push(Math.abs(avg[i] - out[i - 1]) > dead ? avg[i] : out[i - 1]);
  return out;
}

// ---- The plan ----

/**
 * The framing at every row of the track, for one output shape.
 * @param {number[][]} track
 * @param {{ srcAspect:number, dstAspect:number, zoom?:number, flipH?:boolean, flipV?:boolean, hands?:boolean, autoZoom?:boolean }} o
 * @returns {{ t:number, x:number, y:number, scale:number }[] | null}  x/y in % of the frame; scale on top of the base fill scale
 */
export function trackPlan(track, { srcAspect, dstAspect, zoom = 1, flipH = false, flipV = false, hands = false, autoZoom = false } = {}) {
  const rows = cleanTrack(track);
  if (!rows || !(srcAspect > 0) || !(dstAspect > 0)) return null;
  const baseZoom = Math.max(1, Number(zoom) || 1);
  // The part of the picture a frame of this shape shows at zoom 1.
  const winW = Math.min(1, dstAspect / srcAspect);
  const winH = Math.min(1, srcAspect / dstAspect);

  const xs = smooth(rows.map((r) => (hands ? r[4] : r[1])));
  const ys = smooth(rows.map((r) => (hands ? r[5] : r[2])));
  let zs = rows.map((r) => {
    let z = baseZoom;
    // Zoom in until the face is about TARGET of the window's height (a face already that big is left as it is).
    if (autoZoom && r[3] > 0) z = clamp((TARGET_FACE_IN_WINDOW * winH) / r[3], baseZoom, baseZoom * MAX_AUTO_ZOOM);
    if (hands) {
      // Zoom out of the way of the hands: the box with the hands in it has to fit the window.
      const fit = Math.min(r[6] > 0 ? winW / r[6] : Infinity, r[7] > 0 ? winH / r[7] : Infinity);
      if (Number.isFinite(fit)) z = Math.min(z, Math.max(1, fit));
    }
    return z;
  });
  zs = smooth(zs, { dead: 0.02 });

  return rows.map((r, i) => {
    const o = framingOffset({ x: xs[i], y: ys[i] }, { srcAspect, dstAspect, zoom: zs[i], flipH, flipV });
    return { t: r[0], x: o.x, y: o.y, scale: round(zs[i], 1000) };
  });
}

/** Linear value of a plan at source time `t` (held before the first row and after the last). */
export function planAt(plan, t) {
  if (!plan?.length) return null;
  if (t <= plan[0].t) return plan[0];
  const last = plan[plan.length - 1];
  if (t >= last.t) return last;
  let i = 1; while (plan[i].t < t) i += 1;
  const a = plan[i - 1]; const b = plan[i];
  const k = (t - a.t) / (b.t - a.t || 1);
  return { t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, scale: a.scale + (b.scale - a.scale) * k };
}

/** Drop keyframes that lie on the straight line between their neighbours (within `eps`). */
export function simplify(kfs, eps) {
  if (kfs.length < 3) return kfs;
  const out = [kfs[0]];
  for (let i = 1; i < kfs.length - 1; i += 1) {
    const a = out[out.length - 1]; const b = kfs[i]; const c = kfs[i + 1];
    const k = (b.t - a.t) / (c.t - a.t || 1);
    if (Math.abs(a.v + (c.v - a.v) * k - b.v) > eps) out.push(b);
  }
  out.push(kfs[kfs.length - 1]);
  return out;
}

/**
 * The keyframes for one piece of the recording, `from`..`to` in source seconds; `t` is seconds from the piece's start.
 * @returns {{ x:{t:number,v:number,easing:string}[], y:..., scale:... }}
 */
export function segmentKeyframes(plan, from, to) {
  const len = to - from;
  if (!plan?.length || !(len > 0)) return null;
  const times = [from, ...plan.map((p) => p.t).filter((t) => t > from && t < to), to];
  // `t` after the spread: the plan's own `t` is source time, the keyframe's is seconds from the clip's start.
  const pts = times.map((t) => ({ ...planAt(plan, t), t: round(t - from, 100) }));
  const make = (key, eps, digits) => simplify(pts.map((p) => ({ t: p.t, v: round(p[key], digits), easing: 'linear' })), eps);
  return { x: make('x', 0.08, 100), y: make('y', 0.08, 100), scale: make('scale', 0.004, 1000) };
}

/** How far the picture moves over the track, in % of the frame: 0 means the path is a still crop. */
export function pathTravel(plan) {
  if (!plan?.length) return 0;
  const xs = plan.map((p) => p.x); const ys = plan.map((p) => p.y);
  return round(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), 100);
}
