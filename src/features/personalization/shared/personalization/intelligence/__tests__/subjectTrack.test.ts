import { describe, expect, it } from 'vitest'
import { buildTrack, chooseSamples, clearanceShift, focusForSubject, planAvoidKeyframes, planFocusTrack, rectAt, sourceRectToComposition, type FrameCandidates, type Rect } from '../subjectTrack'
import { focusAt, focusPositionAt, normalizeFocusTrack } from '../../preview/focusTrack'
import { keyframeStateFor, MAX_KEYFRAMES } from '../../preview/keyframes'

const box = (cx: number, cy = 0.5, w = 0.14, h = 0.4): Rect => ({ x: cx - w / 2, y: cy - h / 2, w, h })
const frames = (xs: (number | null)[], dt = 0.5): FrameCandidates[] => xs.map((x, i) => ({ t: i * dt, rects: x == null ? [] : [{ rect: box(x), score: 0.9 }] }))
const SRC = { w: 1920, h: 1080 }, COMP = { w: 1080, h: 1920 }

describe('choosing a candidate per frame', () => {
  const two = (t: number, a: number, b: number): FrameCandidates => ({ t, rects: [{ rect: box(a), score: 0.9 }, { rect: box(b), score: 0.85 }] })
  it('follows the customer’s priority', () => {
    const f = [two(0, 0.2, 0.8)]
    expect(chooseSamples(f, 'left')[0]!.rect!.x + 0.07).toBeCloseTo(0.2)
    expect(chooseSamples(f, 'right')[0]!.rect!.x + 0.07).toBeCloseTo(0.8)
  })
  it('keeps to the same person across frames instead of hopping to a slightly better box', () => {
    const f = [{ t: 0, rects: [{ rect: box(0.3), score: 0.9 }] }, two(1, 0.7, 0.32)]   // 0.7 scores higher, 0.32 is where the subject was
    const out = chooseSamples(f, 'main')
    expect(out[1]!.rect!.x + 0.07).toBeCloseTo(0.32)
  })
  it('keeps a frame with nothing as null', () => { expect(chooseSamples([{ t: 0, rects: [] }])[0]!.rect).toBeNull() })
})

describe('building the track', () => {
  it('drops a one-frame false hit and reports coverage', () => {
    const t = buildTrack(chooseSamples(frames([0.3, 0.32, 0.9, 0.34, 0.36])), 2.5, SRC)!
    expect(t.points.every((p) => Math.abs(p.rect.x + p.rect.w / 2 - 0.9) > 0.1)).toBe(true)
    expect(t.coverage).toBeCloseTo(4 / 5)
  })
  it('fills a short gap by interpolation (flagged) and leaves a long gap as a lost span', () => {
    const short = buildTrack(chooseSamples(frames([0.2, null, 0.4])), 1, SRC)!
    const mid = short.points.find((p) => p.state === 'interpolated')!
    expect(mid.rect.x + mid.rect.w / 2).toBeCloseTo(0.3, 1); expect(mid.confidence).toBeLessThan(0.9)
    const long = buildTrack(chooseSamples(frames([0.2, null, null, null, null, null, null, 0.8], 1)), 7, SRC)!
    expect(long.lostSpans).toEqual([{ start: 1.25, end: 5.75 }])
    expect(rectAt(long, 1)).not.toBeNull()   // still held just after the last detection
    expect(rectAt(long, 6.5)).not.toBeNull() // and just before the next
    expect(rectAt(long, 3)).toBeNull()
    expect(rectAt(long, 0.5)).not.toBeNull()
  })
  it('returns null when nothing was found', () => { expect(buildTrack(chooseSamples(frames([null, null])), 1, SRC)).toBeNull() })
  it('holds the end positions only briefly', () => {
    const t = buildTrack(chooseSamples(frames([0.5, 0.5], 1)), 10, SRC)!
    expect(rectAt(t, 1.5)).not.toBeNull(); expect(rectAt(t, 5)).toBeNull()
  })
})

describe('crop anchor following the subject', () => {
  it('puts the subject at the centre of a portrait crop of landscape footage', () => {
    for (const cx of [0.3, 0.5, 0.75]) {
      const r = box(cx)
      const f = focusForSubject(r, SRC, COMP)
      const placed = sourceRectToComposition(r, SRC, COMP, f)
      expect(placed.x + placed.w / 2).toBeCloseTo(0.5, 2)
    }
  })
  it('clamps when the subject is at the edge and leaves an axis with nothing to crop alone', () => {
    expect(focusForSubject(box(0.02), SRC, COMP).x).toBe(0)
    expect(focusForSubject(box(0.5), SRC, COMP).y).toBe(0.5)
  })
  it('plans a smooth, short, ordered track that follows a subject walking across the frame', () => {
    const xs = Array.from({ length: 20 }, (_, i) => 0.25 + (i / 19) * 0.5)
    const track = buildTrack(chooseSamples(frames(xs, 0.5)), 10, SRC)!
    const plan = planFocusTrack(track, COMP, 30, 300)
    expect(plan.length).toBeGreaterThan(1); expect(plan.length).toBeLessThanOrEqual(24)
    expect(plan.every((p, i) => i === 0 || p.frame > plan[i - 1]!.frame)).toBe(true)
    expect(plan[plan.length - 1]!.x).toBeGreaterThan(plan[0]!.x + 0.3)
    expect(plan.every((p) => p.x >= 0 && p.x <= 1 && p.frame < 300)).toBe(true)
  })
})

describe('focus track in the composition', () => {
  const s = { videoFocusTrack: [{ frame: 0, x: 0, y: 0.5 }, { frame: 100, x: 1, y: 0.5 }], videoFocus: { x: 0.2, y: 0.2 } }
  it('interpolates, holds outside, and overrides the fixed anchor', () => {
    expect(focusAt(s, 50)).toEqual({ x: 0.5, y: 0.5 }); expect(focusAt(s, -10)!.x).toBe(0); expect(focusAt(s, 999)!.x).toBe(1)
    expect(focusAt({ videoFocus: { x: 0.2, y: 0.2 } }, 5)).toEqual({ x: 0.2, y: 0.2 }); expect(focusAt({}, 5)).toBeUndefined()
    expect(focusPositionAt(s, 50)).toBe('50.00% 50.00%')
  })
  it('restores safely', () => {
    expect(normalizeFocusTrack([{ frame: 5, x: 2, y: -1 }, { frame: 'a' }, null, { frame: 1, x: 0.4, y: 0.4 }])).toEqual([{ frame: 1, x: 0.4, y: 0.4 }, { frame: 5, x: 1, y: 0 }])
    expect(normalizeFocusTrack('x')).toBeUndefined(); expect(normalizeFocusTrack([])).toBeUndefined()
  })
})

describe('keeping overlays clear of the subject', () => {
  it('finds the smallest clearing shift inside the safe area, or none', () => {
    const logo = { x: 0.4, y: 0.4, w: 0.15, h: 0.1 }
    const s = clearanceShift(logo, { x: 0.35, y: 0.3, w: 0.3, h: 0.5 }, 0.02, 0.02)!
    expect(Math.hypot(s.dx, s.dy)).toBeGreaterThan(0.05)
    const moved = { x: logo.x + s.dx, y: logo.y + s.dy, w: logo.w, h: logo.h }
    expect(moved.x + moved.w <= 0.33 + 1e-6 || moved.x >= 0.67 - 1e-6 || moved.y + moved.h <= 0.28 + 1e-6 || moved.y >= 0.82 - 1e-6).toBe(true)
    expect(clearanceShift({ x: 0.1, y: 0.1, w: 0.1, h: 0.1 }, { x: 0, y: 0, w: 1, h: 1 }, 0.02, 0.02)).toBeNull()
    expect(clearanceShift(logo, { x: 0.8, y: 0.8, w: 0.1, h: 0.1 }, 0.02, 0.02)).toEqual({ dx: 0, dy: 0 })
  })
  it('can still move a layer that rests a hair outside the safe margin, along the other axis', () => {
    const box = { x: 0.0198, y: 0.653, w: 0.135, h: 0.063 }
    const s = clearanceShift(box, { x: 0.16, y: 0.3, w: 0.2, h: 0.45 }, 0.025, 0.02)!
    expect(s.dx).toBe(0); expect(s.dy).toBeGreaterThan(0.05)
    // ...but never lets it move further out
    expect(clearanceShift({ x: 0.0198, y: 0.1, w: 0.135, h: 0.063 }, { x: 0.0, y: 0.0, w: 0.1, h: 0.3 }, 0.01, 0.02)!.dx).toBeGreaterThanOrEqual(0)
  })
  const logo = { x: 0.7, y: 0.1, w: 0.15, h: 0.1 }
  it('moves a layer away only while the subject is near it, and stays within the keyframe limit', () => {
    // the subject walks from the left, passes under the logo's spot, and leaves on the right
    const subjectAt = (t: number): Rect => ({ x: -0.1 + (t / 10) * 1.2, y: 0.05, w: 0.18, h: 0.4 })
    const plan = planAvoidKeyframes(logo, subjectAt, { fps: 30, duration: 10 })
    expect(plan.moved).toBe(true); expect(plan.keyframes.length).toBeLessThanOrEqual(MAX_KEYFRAMES)
    expect(plan.keyframes.every((k) => k.easing === 'linear')).toBe(true) // linear: the layer follows the sampled path, an eased curve would lag behind a moving subject
    // at the moment of overlap the layer is displaced; far from it, it sits at rest
    const mid = keyframeStateFor(plan.keyframes, 30 * 6.3)
    expect(Math.hypot(mid.dx, mid.dy)).toBeGreaterThan(0.04)
    const start = keyframeStateFor(plan.keyframes, 0)
    expect(Math.hypot(start.dx, start.dy)).toBeLessThan(0.02)
  })
  it('makes no keyframes when the subject never comes near, and holds position when the subject is unknown', () => {
    expect(planAvoidKeyframes(logo, () => ({ x: 0.05, y: 0.5, w: 0.2, h: 0.4 }), { fps: 30, duration: 10 })).toMatchObject({ keyframes: [], moved: false })
    expect(planAvoidKeyframes(logo, () => null, { fps: 30, duration: 10 }).moved).toBe(false)
  })
  it('reports times it could not resolve instead of pretending', () => {
    const plan = planAvoidKeyframes({ x: 0.3, y: 0.3, w: 0.4, h: 0.4 }, () => ({ x: 0, y: 0, w: 1, h: 1 }), { fps: 30, duration: 4 })
    expect(plan.unresolved.length).toBeGreaterThan(0); expect(plan.moved).toBe(false)
  })
  it('limits keyframes to the layer’s visible window', () => {
    const plan = planAvoidKeyframes(logo, (t) => ({ x: 0.6 + t * 0.01, y: 0.05, w: 0.3, h: 0.3 }), { fps: 30, duration: 10, startFrame: 90, endFrame: 150 })
    expect(plan.keyframes.every((k) => k.frame >= 90 && k.frame <= 150)).toBe(true)
  })
})

import { deleteBoundary, moveBoundary, recommendTiming } from '../sceneDetect'
describe('scene boundary editing and timing', () => {
  const scenes = [{ start: 0, end: 3 }, { start: 3, end: 8 }, { start: 8, end: 10 }]
  it('deletes a cut by merging the two scenes, and ignores a bad index', () => {
    expect(deleteBoundary(scenes, 0)).toEqual([{ start: 0, end: 8 }, { start: 8, end: 10 }])
    expect(deleteBoundary(scenes, 2)).toEqual(scenes); expect(deleteBoundary(scenes, -1)).toEqual(scenes)
  })
  it('moves a cut but keeps every scene a minimum length', () => {
    expect(moveBoundary(scenes, 0, 4)).toEqual([{ start: 0, end: 4 }, { start: 4, end: 8 }, { start: 8, end: 10 }])
    expect(moveBoundary(scenes, 0, 99)[0]!.end).toBeCloseTo(7.7); expect(moveBoundary(scenes, 0, -5)[0]!.end).toBeCloseTo(0.3)
  })
  it('puts identity in the longest steady scene and the call to action in the last one', () => {
    const t = recommendTiming(scenes, 10, 30)!
    expect(t.identity.startFrame).toBeGreaterThanOrEqual(3 * 30); expect(t.identity.endFrame).toBeLessThanOrEqual(8 * 30)
    expect(t.closing.startFrame).toBeGreaterThanOrEqual(8 * 30); expect(t.closing.endFrame).toBe(300)
  })
  it('handles a single scene and no data', () => {
    const one = recommendTiming([{ start: 0, end: 10 }], 10, 30)!
    expect(one.identity.startFrame).toBeLessThan(one.closing.startFrame)
    expect(recommendTiming([], 10, 30)).toBeNull(); expect(recommendTiming(scenes, 0, 30)).toBeNull()
  })
})

import { focusCoverRect, hasFocus } from '../../preview/focusTrack'
describe('drawing the focus crop ourselves (the exporter ignores object-position)', () => {
  it('matches CSS cover geometry for the left, centre and right anchors', () => {
    expect(focusCoverRect(1920, 1080, 270, 480, { x: 0, y: 0.5 })).toMatchObject({ x: 0, y: 0, h: 480 })
    const c = focusCoverRect(1920, 1080, 270, 480, { x: 0.5, y: 0.5 })
    expect(c.w).toBeCloseTo(853.33, 1); expect(c.x).toBeCloseTo(-(853.33 - 270) / 2, 1)
    expect(focusCoverRect(1920, 1080, 270, 480, { x: 1, y: 0.5 }).x).toBeCloseTo(-(853.33 - 270), 1)
  })
  it('always covers the frame and clamps an out-of-range anchor', () => {
    for (const fx of [-3, 0.2, 0.9, 7]) { const r = focusCoverRect(1920, 1080, 270, 480, { x: fx, y: 0.5 }); expect(r.x).toBeLessThanOrEqual(0); expect(r.x + r.w).toBeGreaterThanOrEqual(270 - 1e-6) }
    const wide = focusCoverRect(1080, 1920, 1920, 1080, { x: 0.5, y: 0 })   // tall footage into a landscape frame: vertical anchor
    expect(wide.y).toBe(0); expect(wide.y + wide.h).toBeGreaterThanOrEqual(1080)
  })
  it('survives bad sizes, and knows when a focus exists', () => {
    expect(focusCoverRect(0, 0, 100, 100, { x: 0.5, y: 0.5 })).toEqual({ x: 0, y: 0, w: 100, h: 100 })
    expect(hasFocus({})).toBe(false); expect(hasFocus({ videoFocus: { x: 0.5, y: 0.5 } })).toBe(true); expect(hasFocus({ videoFocusTrack: [] })).toBe(false); expect(hasFocus({ videoFocusTrack: [{}] })).toBe(true)
  })
})
