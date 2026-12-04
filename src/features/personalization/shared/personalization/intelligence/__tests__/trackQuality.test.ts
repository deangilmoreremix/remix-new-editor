import { describe, expect, it } from 'vitest'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../preview/presets'
import { buildTrack, chooseSamples, type FrameCandidates } from '../subjectTrack'
import { avoidPlanForLayer, captionSubjectRect, mayAutoMove, trackOverlapIssues } from '../trackQuality'
import { captionAvoid, clearOf, coversSubject } from '../../guided/captionAvoid'
import { keyframeStateFor } from '../../preview/keyframes'
import { cleanStudioCaptions, withPositionY } from '../../captions/studioCaptions'

const settings = () => { const b = applyLayoutPreset(createDefaultPreviewSettings(), 'business-introduction'); return { ...b, aspectRatio: '16:9' as const, width: 1920, height: 1080, fps: 30, durationInFrames: 300 } }
const geo = (s: ReturnType<typeof settings>) => ({ width: s.width, height: s.height, fps: s.fps, durationInFrames: s.durationInFrames })
const src = { w: 1920, h: 1080 }
/** Subject (full height, 20% wide) at x-centre `cx(t)` for 10 s, sampled every 0.5 s. */
const trackFor = (cx: (t: number) => number) => {
  const frames: FrameCandidates[] = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.5 + 0.25, rects: [{ rect: { x: cx(i * 0.5) - 0.1, y: 0.1, w: 0.2, h: 0.85 }, score: 0.9 }] }))
  return buildTrack(chooseSamples(frames), 10, src, { smoothing: 0 })!
}

describe('time-aware overlay check', () => {
  // Subject enters from the right and walks left across the frame, from the chest to the knees (y 0.3-0.75): it crosses the
  // business-name and headline spots on the left late in the clip.
  const walker = () => {
    const frames: FrameCandidates[] = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.5 + 0.25, rects: [{ rect: { x: 0.95 - (i * 0.5 / 10) * 0.9 - 0.1, y: 0.3, w: 0.2, h: 0.45 }, score: 0.9 }] }))
    return buildTrack(chooseSamples(frames), 10, src, { smoothing: 0 })!
  }
  it('says WHEN an overlay sits on the subject, and not when it does not', () => {
    const s = settings()
    const name = s.layers.find((l) => l.kind === 'businessName')!
    const issues = trackOverlapIssues(walker(), s.layers, geo(s)).filter((i) => i.layerId === name.id)
    expect(issues.length).toBe(1)
    const i = issues[0]!
    expect(i.source).toBe('track'); expect(i.code).toBe('text-over-subject')
    expect(i.tStart!).toBeGreaterThan(6); expect(i.tEnd!).toBeGreaterThan(i.tStart!)
    expect(i.message).toMatch(/Business name covers the subject from \d+\.\d s to \d+\.\d s/)
  })
  it('reports nothing once the layer has keyframes that move it off the subject', () => {
    const s = settings()
    const name = s.layers.find((l) => l.kind === 'businessName')!
    const track = walker(), g = geo(s)
    const plan = avoidPlanForLayer(name, track, g)
    expect(plan.moved).toBe(true); expect(plan.unresolved).toEqual([])
    const fixed = s.layers.map((l) => (l.id === name.id ? { ...l, keyframes: plan.keyframes } : l))
    expect(trackOverlapIssues(track, fixed, g).filter((i) => i.layerId === name.id)).toEqual([])
    const mid = keyframeStateFor(plan.keyframes, 30 * 9)
    expect(Math.hypot(mid.dx, mid.dy)).toBeGreaterThan(0.03)
    expect(Math.hypot(keyframeStateFor(plan.keyframes, 0).dx, keyframeStateFor(plan.keyframes, 0).dy)).toBeLessThan(0.02) // at rest while the subject is far away
  })
  it('keeps reporting a crossing that cannot be avoided (a full-height subject walking through a left-hand layer)', () => {
    const s = settings()
    const frames: FrameCandidates[] = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.5 + 0.25, rects: [{ rect: { x: 0.05 + (i * 0.5 / 10) * 0.9 - 0.1, y: 0.02, w: 0.2, h: 0.96 }, score: 0.9 }] }))
    const track = buildTrack(chooseSamples(frames), 10, src, { smoothing: 0 })!
    const head = s.layers.find((l) => l.kind === 'headline')!
    const plan = avoidPlanForLayer(head, track, geo(s))
    const fixed = s.layers.map((l) => (l.id === head.id ? { ...l, keyframes: plan.keyframes } : l))
    // the check does not pretend: whatever could not be cleared is still listed, with when
    const left = trackOverlapIssues(track, fixed, geo(s)).filter((i) => i.layerId === head.id)
    expect(plan.unresolved.length > 0 || left.length > 0).toBe(true)
  })
  it('ignores hidden layers and a subject that is never near', () => {
    const s = settings()
    const track = trackFor(() => 0.95)
    expect(trackOverlapIssues(track, s.layers.map((l) => ({ ...l, visible: true, x: 0.05 })), geo(s)).length).toBe(0)
    expect(trackOverlapIssues(trackFor(() => 0.5), s.layers.map((l) => ({ ...l, visible: false })), geo(s))).toEqual([])
  })
  it('never lets the automatic fix touch locked, hand-placed or already keyframed layers', () => {
    const l = settings().layers[0]!
    expect(mayAutoMove(l)).toBe(true)
    expect(mayAutoMove({ ...l, locked: true })).toBe(false)
    expect(mayAutoMove({ ...l, placementSource: 'manual' })).toBe(false)
    expect(mayAutoMove({ ...l, keyframes: [{ frame: 0, dx: 0.1, easing: 'linear' }] })).toBe(false)
  })
})

describe('captions and the followed subject', () => {
  const tok = (text: string, i: number) => ({ text: (i ? ' ' : '') + text, fromMs: 500 + i * 400, toMs: 500 + i * 400 + 400 })
  const studio = () => cleanStudioCaptions({ pages: [{ startMs: 500, durationMs: 1600, tokens: ['call', 'us', 'today', 'please'].map(tok) }], style: { fontSize: 6, position: 'bottom' } })!
  const base = () => ({ layers: [] as never, width: 1920, height: 1080, fps: 30, captions: { enabled: true, cues: [], style: {} as never, studio: studio() } })
  it('builds one subject rect from the moments captions are showing', () => {
    const r = captionSubjectRect(trackFor(() => 0.5), geo(settings()), [{ startMs: 1000, endMs: 3000 }])!
    expect(r.left).toBeCloseTo(0.4, 1); expect(r.right).toBeCloseTo(0.6, 1)
    expect(captionSubjectRect(trackFor(() => 0.5), geo(settings()), [{ startMs: 60000, endMs: 61000 }])).toBeNull()
  })
  it('knows when the captions sit on the subject and moves them to a clear height', () => {
    const upper = { left: 0.3, top: 0.05, right: 0.7, bottom: 0.4 }
    expect(coversSubject(captionAvoid(base(), undefined, upper)!)).toBe(false)
    const lower = { left: 0.1, top: 0.7, right: 0.9, bottom: 0.99 }
    const hit = captionAvoid(base(), undefined, lower)!
    expect(coversSubject(hit)).toBe(true)
    const moved = clearOf(hit)
    expect(moved.cleared).toBe(true)
    const after = captionAvoid({ ...base(), captions: { ...base().captions, studio: withPositionY(studio(), moved.positionY) } }, undefined, lower)!
    expect(coversSubject(after)).toBe(false)
  })
  it('behaves as before without a subject', () => {
    const a = captionAvoid(base(), undefined)!
    expect(a.subject).toBeNull(); expect(coversSubject(a)).toBe(false)
  })
})
