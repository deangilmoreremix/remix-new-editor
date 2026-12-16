import { describe, it, expect, vi } from 'vitest'
import { VideoFaceTracker, assessRange, summarize, smoothBoxes, iou, trackCached, memoryTrackCache, type FrameSource } from '../localAI/face/VideoFaceTracker'
import type { FaceDetector, Landmark } from '../localAI/face/FaceTrackingEngine'

/** A face-like landmark set inside a box. */
const face = (x: number, y: number, w: number, h: number): Landmark[] => {
  const lm: Landmark[] = Array.from({ length: 478 }, () => ({ x: x + w / 2, y: y + h / 2 }))
  const set = (i: number, fx: number, fy: number) => { lm[i] = { x: x + w * fx, y: y + h * fy } }
  set(234, 0, 0.5); set(454, 1, 0.5); set(1, 0.5, 0.55); set(10, 0.5, 0); set(152, 0.5, 1); set(61, 0.3, 0.75); set(291, 0.7, 0.75); set(13, 0.5, 0.72)
  return lm
}
/** Frame "image" is just the time; the detector decides what is visible at that time. */
const source = (duration: number): FrameSource & { requested: number[] } => {
  const requested: number[] = []
  return { duration, requested, async frameAt(t) { requested.push(t); return { t } as never } }
}
const detectorOf = (at: (t: number) => Landmark[][]): FaceDetector => ({ async detect(img) { return at((img as unknown as { t: number }).t) } })
const main = face(0.3, 0.2, 0.4, 0.5)

describe('VideoFaceTracker', () => {
  it('samples frames at the requested rate and follows one steady face', async () => {
    const src = source(2)
    const t = await new VideoFaceTracker(detectorOf(() => [main])).track(src, { fps: 5 })
    expect(src.requested).toEqual([0, 0.2, 0.4, 0.6000000000000001, 0.8, 1, 1.2, 1.4, 1.5999999999999999, 1.8, 2].map((x) => expect.closeTo(x, 5)))
    expect(t.frames).toHaveLength(11)
    expect(t.frames.every((f) => f.found && f.confidence > 0.95 && f.flags.length === 0)).toBe(true)
    expect(summarize(t)).toMatchObject({ coverage: 1, okShare: 1, jumps: 0, longestLostSec: 0 })
  })

  it('keeps following the same person when a second, larger face appears (continuity beats size)', async () => {
    const small = face(0.32, 0.22, 0.3, 0.4) // the person being followed, slowly moving
    const big = face(0.05, 0.05, 0.6, 0.8) // a bigger face walks in later
    const t = await new VideoFaceTracker(detectorOf((s) => (s < 1 ? [small] : [big, face(0.33, 0.22, 0.3, 0.4)]))).track(source(2), { fps: 2 })
    const after = t.frames.filter((f) => f.t >= 1)
    expect(after.every((f) => Math.abs(f.box!.w - 0.3) < 1e-6)).toBe(true) // still the small one
    expect(after.every((f) => f.flags.includes('multiple-faces') && !f.flags.includes('jump'))).toBe(true)
  })

  it('starts on the face the person points at, otherwise the largest', async () => {
    const a = face(0.05, 0.2, 0.25, 0.35), b = face(0.5, 0.2, 0.4, 0.5)
    const auto = await new VideoFaceTracker(detectorOf(() => [a, b])).track(source(1), { fps: 1 })
    expect(auto.frames[0].box!.w).toBeCloseTo(0.4)
    const picked = await new VideoFaceTracker(detectorOf(() => [a, b])).track(source(1), { fps: 1, pick: { x: 0.15, y: 0.35 } })
    expect(picked.frames[0].box!.w).toBeCloseTo(0.25)
  })

  it('marks lost frames, and finds the face again where it left', async () => {
    const t = await new VideoFaceTracker(detectorOf((s) => (s >= 1 && s < 2 ? [] : [main]))).track(source(3), { fps: 2 })
    expect(t.frames.filter((f) => !f.found).map((f) => f.t)).toEqual([1, 1.5])
    expect(t.frames.find((f) => !f.found)!.flags).toEqual(['lost'])
    expect(t.frames.at(-1)!.found).toBe(true)
    expect(summarize(t).longestLostSec).toBe(1)
  })

  it('flags a jump to a different place and lowers its confidence', async () => {
    const t = await new VideoFaceTracker(detectorOf((s) => (s < 1 ? [face(0.0, 0.2, 0.3, 0.4)] : [face(0.6, 0.2, 0.3, 0.4)]))).track(source(2), { fps: 1 })
    const j = t.frames.find((f) => f.flags.includes('jump'))!
    expect(j.t).toBe(1)
    expect(j.confidence).toBeLessThan(0.5)
  })

  it('flags small, edge and turned faces', async () => {
    const t = await new VideoFaceTracker(detectorOf(() => [face(0.0, 0.2, 0.4, 0.5)])).track(source(1), { fps: 1 })
    expect(t.frames[0].flags).toContain('edge')
    expect(t.frames[0].confidence).toBeLessThan(1)
  })

  it('stops when cancelled and reports progress', async () => {
    const c = new AbortController(); const p = vi.fn()
    await new VideoFaceTracker(detectorOf(() => [main])).track(source(1), { fps: 2, onProgress: p })
    expect(p).toHaveBeenLastCalledWith(3, 3)
    c.abort()
    await expect(new VideoFaceTracker(detectorOf(() => [main])).track(source(1), { signal: c.signal })).rejects.toThrow(/Cancelled/)
  })
})

describe('assessRange (is it safe to process this part?)', () => {
  const track = async (at: (t: number) => Landmark[][]) => new VideoFaceTracker(detectorOf(at)).track(source(10), { fps: 2 })
  it('accepts a steady face', async () => {
    expect((assessRange(await track(() => [main]), 2, 6)).ok).toBe(true)
  })
  it('refuses a part where the face was lost for a stretch, naming it', async () => {
    const v = assessRange(await track((s) => (s >= 3 && s < 4.5 ? [] : [main])), 2, 6)
    expect(v.ok).toBe(false)
    expect(v.reasons.join(' ')).toMatch(/lost for 1\.5 s/)
  })
  it('refuses a part with a jump, but only if the jump is inside it', async () => {
    const clean = await track((s) => (s < 5 ? [main] : [face(0.62, 0.3, 0.3, 0.4)]))
    expect(assessRange(clean, 0, 4).ok).toBe(true)
    expect(assessRange(clean, 4, 8).reasons.join(' ')).toMatch(/jumped/)
  })
  it('says so when nothing was tracked there', async () => {
    expect(assessRange(await track(() => [main]), 50, 60).reasons[0]).toMatch(/No frames/)
  })
})

describe('helpers', () => {
  it('computes overlap', () => {
    expect(iou({ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 })).toBe(1)
    expect(iou({ x: 0, y: 0, w: 1, h: 1 }, { x: 2, y: 2, w: 1, h: 1 })).toBe(0)
    expect(iou({ x: 0, y: 0, w: 2, h: 1 }, { x: 1, y: 0, w: 2, h: 1 })).toBeCloseTo(1 / 3)
  })
  it('smooths box jitter without moving landmarks', async () => {
    const t = await new VideoFaceTracker(detectorOf((s) => [face(0.3 + (s % 2) * 0.02, 0.2, 0.4, 0.5)])).track(source(3), { fps: 1 })
    const s = smoothBoxes(t, 0.5)
    const spread = (x: typeof t) => Math.max(...x.frames.map((f) => f.box!.x)) - Math.min(...x.frames.map((f) => f.box!.x))
    expect(spread(s)).toBeLessThan(spread(t))
    expect(s.frames[2].landmarks).toBe(t.frames[2].landmarks)
  })
  it('analyses a video once and reuses the result', async () => {
    const cache = memoryTrackCache(); const src = source(2)
    const tracker = new VideoFaceTracker(detectorOf(() => [main]))
    const a = await trackCached(tracker, src, 'video-1', cache, { fps: 2 })
    const n = src.requested.length
    const b = await trackCached(tracker, src, 'video-1', cache, { fps: 2 })
    expect(a.fromCache).toBe(false); expect(b.fromCache).toBe(true)
    expect(src.requested.length).toBe(n) // no new frames were read
    expect((await trackCached(tracker, src, 'video-1', cache, { fps: 4 })).fromCache).toBe(false) // another rate is another analysis
  })
})
