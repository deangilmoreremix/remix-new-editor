/**
 * Subject tracking over time. Pure: detection happens elsewhere (the on-device detector, with consent); this module turns
 * per-frame candidate boxes into a clean track, then into (a) a moving crop anchor and (b) keyframes that move overlays off
 * the subject. No identity is ever determined: a candidate is just a box. Everything is positions in 0..1 fractions.
 */
import type { LayerKeyframe } from '../preview/keyframes'
import { MAX_KEYFRAMES } from '../preview/keyframes'
import type { FocusPoint } from '../preview/focusTrack'

export interface Rect { x: number; y: number; w: number; h: number }
/** Candidates for ONE sampled frame, in fractions of the SOURCE frame, best first. */
export interface FrameCandidates { t: number; rects: { rect: Rect; score: number }[] }
export type Priority = 'main' | 'left' | 'right' | 'center' | 'largest'

export interface TrackPoint { t: number; rect: Rect; state: 'detected' | 'interpolated'; confidence: number }
export interface SubjectTrack {
  points: TrackPoint[]
  /** Share of sampled frames with a real detection (0..1). */
  coverage: number
  /** Spans (seconds) with no usable subject: nothing is assumed there. */
  lostSpans: { start: number; end: number }[]
  /** Longest gap between detections that is bridged by interpolation. */
  maxGapSec: number
  duration: number
  src: { w: number; h: number }
}

const cx = (r: Rect) => r.x + r.w / 2
const cy = (r: Rect) => r.y + r.h / 2
const dist = (a: Rect, b: Rect) => Math.hypot(cx(a) - cx(b), cy(a) - cy(b))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const lerpRect = (a: Rect, b: Rect, k: number): Rect => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), w: lerp(a.w, b.w, k), h: lerp(a.h, b.h, k) })
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/**
 * One candidate per frame. 'main' keeps continuity: it prefers the candidate nearest the previous pick among those almost as
 * good as the best, so the track does not hop between two people. The others follow the customer's priority.
 */
export function chooseSamples(frames: FrameCandidates[], priority: Priority = 'main'): { t: number; rect: Rect | null; score: number }[] {
  let prev: Rect | null = null
  return frames.map((f) => {
    if (!f.rects.length) return { t: f.t, rect: null, score: 0 }
    let pick = f.rects[0]!
    if (priority === 'left') pick = [...f.rects].sort((a, b) => cx(a.rect) - cx(b.rect))[0]!
    else if (priority === 'right') pick = [...f.rects].sort((a, b) => cx(b.rect) - cx(a.rect))[0]!
    else if (priority === 'center') pick = [...f.rects].sort((a, b) => Math.abs(cx(a.rect) - 0.5) - Math.abs(cx(b.rect) - 0.5))[0]!
    else if (priority === 'largest') pick = [...f.rects].sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h)[0]!
    else if (prev) {
      const near = f.rects.filter((c) => c.score >= f.rects[0]!.score * 0.6)
      pick = [...near].sort((a, b) => dist(a.rect, prev!) - dist(b.rect, prev!))[0]!
    }
    prev = pick.rect
    return { t: f.t, rect: pick.rect, score: pick.score }
  })
}

/** How long a position is held on either side of a detection before the subject counts as lost. */
export const HOLD_SEC = 1.25

export interface TrackOptions { maxGapSec?: number; maxJumpPerSec?: number; smoothing?: number }

/**
 * Cleans the samples: drops a detection that jumps implausibly far from BOTH neighbours (a false hit), fills short gaps by
 * interpolation, leaves long gaps as lost spans (the track never invents a position there), and smooths what is left.
 * Returns null when nothing usable was detected.
 */
export function buildTrack(samples: { t: number; rect: Rect | null; score: number }[], duration: number, src: { w: number; h: number }, opts: TrackOptions = {}): SubjectTrack | null {
  const { maxGapSec = 2.5, maxJumpPerSec = 0.9, smoothing = 0.5 } = opts
  const sorted = [...samples].sort((a, b) => a.t - b.t)
  const total = sorted.length
  let det = sorted.filter((s): s is { t: number; rect: Rect; score: number } => !!s.rect)
  // Outlier rejection: far from both kept neighbours relative to the time between them.
  det = det.filter((s, i) => {
    const p = det[i - 1], n = det[i + 1]
    if (!p || !n) return true
    const far = (o: typeof s) => dist(s.rect, o.rect) > Math.max(0.12, maxJumpPerSec * Math.abs(s.t - o.t))
    return !(far(p) && far(n) && dist(p.rect, n.rect) < dist(s.rect, p.rect))
  })
  if (!det.length) return null
  // Smooth centres and sizes (EMA, speed-free: the interpolation below keeps motion continuous).
  const sm: typeof det = []
  for (const s of det) {
    const prev = sm[sm.length - 1]
    sm.push(prev ? { ...s, rect: lerpRect(s.rect, prev.rect, clamp01(smoothing) * 0.7) } : s)
  }
  const points: TrackPoint[] = []
  const lost: { start: number; end: number }[] = []
  const first = sm[0]!, last = sm[sm.length - 1]!
  if (first.t - HOLD_SEC > 0.05) lost.push({ start: 0, end: first.t - HOLD_SEC })
  sm.forEach((s, i) => {
    points.push({ t: s.t, rect: s.rect, state: 'detected', confidence: s.score })
    const n = sm[i + 1]
    if (!n) return
    const gap = n.t - s.t
    if (gap > maxGapSec) { if (gap > 2 * HOLD_SEC) lost.push({ start: s.t + HOLD_SEC, end: n.t - HOLD_SEC }); return }
    // Missing frames between two detections inside the allowed gap: interpolate (flagged, with reduced confidence).
    const between = sorted.filter((q) => q.t > s.t && q.t < n.t)
    for (const q of between) points.push({ t: q.t, rect: lerpRect(s.rect, n.rect, (q.t - s.t) / gap), state: 'interpolated', confidence: Math.min(s.score, n.score) * 0.6 })
  })
  if (duration - last.t - HOLD_SEC > 0.05) lost.push({ start: last.t + HOLD_SEC, end: duration })
  points.sort((a, b) => a.t - b.t)
  return { points, coverage: total ? det.length / total : 0, lostSpans: lost, maxGapSec, duration, src }
}

/** The subject's box at a time, or null inside a lost span. Ends hold the nearest detection for HOLD_SEC. */
export function rectAt(track: SubjectTrack, t: number): Rect | null {
  if (track.lostSpans.some((l) => t > l.start && t < l.end)) return null
  const p = track.points
  if (!p.length) return null
  if (t <= p[0]!.t) return p[0]!.t - t <= HOLD_SEC ? p[0]!.rect : null
  const last = p[p.length - 1]!
  if (t >= last.t) return t - last.t <= HOLD_SEC ? last.rect : null
  let i = 0
  while (i < p.length - 2 && t >= p[i + 1]!.t) i++
  const a = p[i]!, b = p[i + 1]!
  if (b.t - a.t > track.maxGapSec) {
    // A gap too long to bridge is never interpolated: hold the nearer end briefly, otherwise the subject is unknown.
    if (t - a.t <= HOLD_SEC) return a.rect
    if (b.t - t <= HOLD_SEC) return b.rect
    return null
  }
  return lerpRect(a.rect, b.rect, (t - a.t) / Math.max(1e-6, b.t - a.t))
}

// ─────────────── source space -> composition space ───────────────

/** Where a source-frame box lands in the composition when the footage is drawn object-fit: cover with anchor (fx, fy). May fall partly or fully outside 0..1. */
export function sourceRectToComposition(r: Rect, src: { w: number; h: number }, comp: { w: number; h: number }, focus: { x: number; y: number } = { x: 0.5, y: 0.5 }): Rect {
  const s = Math.max(comp.w / src.w, comp.h / src.h)
  const ox = (src.w * s - comp.w) * focus.x, oy = (src.h * s - comp.h) * focus.y
  return { x: (r.x * src.w * s - ox) / comp.w, y: (r.y * src.h * s - oy) / comp.h, w: (r.w * src.w * s) / comp.w, h: (r.h * src.h * s) / comp.h }
}

/** The anchor that puts the subject's centre at the centre of the crop when possible; 0.5 on an axis with nothing to crop. */
export function focusForSubject(r: Rect, src: { w: number; h: number }, comp: { w: number; h: number }): { x: number; y: number } {
  const s = Math.max(comp.w / src.w, comp.h / src.h)
  const ovX = src.w * s - comp.w, ovY = src.h * s - comp.h
  return {
    x: ovX > 0.5 ? clamp01((cx(r) * src.w * s - comp.w / 2) / ovX) : 0.5,
    y: ovY > 0.5 ? clamp01((cy(r) * src.h * s - comp.h / 2) / ovY) : 0.5,
  }
}

/** Removes the points that a straight line between their neighbours already describes, until at most `max` remain. */
function simplify<T extends { t: number }>(pts: T[], max: number, value: (p: T) => number[], tol: number): T[] {
  const out = [...pts]
  const err = (i: number) => {
    const a = out[i - 1]!, b = out[i]!, c = out[i + 1]!
    const k = (b.t - a.t) / Math.max(1e-6, c.t - a.t)
    const va = value(a), vb = value(b), vc = value(c)
    return Math.max(...va.map((x, j) => Math.abs(x + (vc[j]! - x) * k - vb[j]!)))
  }
  for (;;) {
    if (out.length <= 2) return out
    let best = -1, bestErr = Infinity
    for (let i = 1; i < out.length - 1; i++) { const e = err(i); if (e < bestErr) { bestErr = e; best = i } }
    if (out.length <= max && bestErr > tol) return out
    out.splice(best, 1)
  }
}

/** Moving crop anchor following the subject, sampled over the clip. Frames inside lost spans hold the last good anchor. */
export function planFocusTrack(track: SubjectTrack, comp: { w: number; h: number }, fps: number, durationInFrames: number, smoothing = 0.5): FocusPoint[] {
  const step = 0.4
  const times: number[] = []
  for (let t = 0; t < track.duration; t += step) times.push(t)
  times.push(Math.max(0, track.duration - 1 / fps))
  let held = focusForSubject(track.points[0]!.rect, track.src, comp)
  const raw = times.map((t) => { const r = rectAt(track, t); if (r) held = focusForSubject(r, track.src, comp); return { t, x: held.x, y: held.y } })
  // Exponential smoothing: a lower pull toward the new target means a calmer crop.
  const a = 1 - clamp01(smoothing) * 0.8
  const sm: typeof raw = []
  for (const p of raw) { const q = sm[sm.length - 1]; sm.push(q ? { t: p.t, x: lerp(q.x, p.x, a), y: lerp(q.y, p.y, a) } : p) }
  const kept = simplify(sm, 24, (p) => [p.x, p.y], 0.004)
  return kept.map((p) => ({ frame: Math.min(durationInFrames - 1, Math.round(p.t * fps)), x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 }))
}

// ─────────────── overlays that keep clear of the subject ───────────────

export interface AvoidOptions { margin?: number; safe?: number; stepSec?: number; startFrame?: number; endFrame?: number; fps: number; smoothing?: number }
export interface AvoidPlan { keyframes: LayerKeyframe[]; unresolved: number[]; moved: boolean }

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

/** Smallest shift (dx, dy) that clears `box` of `subject` while keeping `box` inside the safe area; null if there is none. */
export function clearanceShift(box: Rect, subject: Rect, margin: number, safe: number, prefer?: { dx: number; dy: number }): { dx: number; dy: number } | null {
  const s = { x: subject.x - margin, y: subject.y - margin, w: subject.w + 2 * margin, h: subject.h + 2 * margin }
  if (!overlaps(box, s)) return { dx: 0, dy: 0 }
  const options = [
    { dx: s.x - (box.x + box.w), dy: 0 }, { dx: s.x + s.w - box.x, dy: 0 },
    { dx: 0, dy: s.y - (box.y + box.h) }, { dx: 0, dy: s.y + s.h - box.y },
  // A move is allowed when the box ends inside the safe area, or at least no further outside it than it already was
  // (a layer resting a hair past the margin must still be able to move along the other axis).
  ].filter((o) => box.x + o.dx >= Math.min(safe, box.x) - 1e-6 && box.x + box.w + o.dx <= Math.max(1 - safe, box.x + box.w) + 1e-6 && box.y + o.dy >= Math.min(safe, box.y) - 1e-6 && box.y + box.h + o.dy <= Math.max(1 - safe, box.y + box.h) + 1e-6)
  if (!options.length) return null
  const sorted = options.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))
  // Keep to the side the layer already went to: hopping across the subject to the other side would drag it through the subject.
  if (prefer && (prefer.dx !== 0 || prefer.dy !== 0)) {
    const same = sorted.find((o) => (o.dx !== 0 && Math.sign(o.dx) === Math.sign(prefer.dx)) || (o.dy !== 0 && Math.sign(o.dy) === Math.sign(prefer.dy)))
    if (same && Math.hypot(same.dx, same.dy) <= Math.hypot(sorted[0]!.dx, sorted[0]!.dy) * 1.8 + 0.02) return same
  }
  return sorted[0]!
}

/**
 * Keyframes (dx, dy offsets from the layer's own position) that keep a layer's box off the subject while it is visible.
 * `boxAt(t)` is the layer's resting box; `subjectAt(t)` the subject in COMPOSITION space (null = unknown, layer stays put).
 */
export function planAvoidKeyframes(boxAt: Rect, subjectAt: (t: number) => Rect | null, opts: AvoidOptions & { duration: number }): AvoidPlan {
  const { margin = 0.025, safe = 0.02, stepSec = 0.2, fps, duration, smoothing = 0.5 } = opts
  const t0 = Math.max(0, (opts.startFrame ?? 0) / fps)
  const t1 = Math.min(duration, opts.endFrame != null ? opts.endFrame / fps : duration)
  const times: number[] = []
  for (let t = t0; t < t1; t += stepSec) times.push(t)
  times.push(Math.max(t0, t1 - 1 / fps))
  const unresolved: number[] = []
  let prev = { dx: 0, dy: 0 }
  const raw = times.map((t) => {
    const s = subjectAt(t)
    if (!s) return { t, ...prev } // unknown: hold the last shift rather than snapping back
    const shift = clearanceShift(boxAt, s, margin, safe, prev)
    if (!shift) { unresolved.push(t); return { t, ...prev } }
    prev = shift
    return { t, ...shift }
  })
  const a = 1 - clamp01(smoothing) * 0.7
  const sm: typeof raw = []
  for (const p of raw) { const q = sm[sm.length - 1]; sm.push(q ? { t: p.t, dx: lerp(q.dx, p.dx, a), dy: lerp(q.dy, p.dy, a) } : p) }
  // A shift that never rises above a hair means the layer never needed to move.
  if (sm.every((p) => Math.abs(p.dx) < 0.004 && Math.abs(p.dy) < 0.004)) return { keyframes: [], unresolved, moved: false }
  const kept = simplify(sm, MAX_KEYFRAMES, (p) => [p.dx, p.dy], 0.004)
  const keyframes: LayerKeyframe[] = kept.map((p) => ({ frame: Math.max(0, Math.round(p.t * fps)), dx: Math.round(p.dx * 1000) / 1000, dy: Math.round(p.dy * 1000) / 1000, easing: 'linear' as const }))
  return { keyframes, unresolved, moved: true }
}
