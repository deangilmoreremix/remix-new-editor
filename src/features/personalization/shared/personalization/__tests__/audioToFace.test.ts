import { describe, it, expect, vi } from 'vitest'
import { AUDIO2FACE, ARKIT_NAMES, AudioToFaceEngine, blendshapeIndex, toModelRate, weightsAtTime, weightAt, type WindowRunner } from '../localAI/face/AudioToFaceEngine'

const { windowSamples: W, windowFrames: F, channels: C } = AUDIO2FACE
/** Fake model: every frame's jawOpen weight is the window number divided by 10 (so seams and window order are visible). */
const fake = (): WindowRunner & { calls: Float32Array[] } => {
  const calls: Float32Array[] = []
  return { calls, async run(win) {
    const n = calls.push(win)
    const out = new Float32Array(F * C)
    for (let f = 0; f < F; f++) out[f * C + blendshapeIndex('jawOpen')] = n / 10
    return out
  } }
}

describe('AudioToFaceEngine', () => {
  it('has the 52 ARKit names and knows where jawOpen is', () => {
    expect(ARKIT_NAMES).toHaveLength(52)
    expect(new Set(ARKIT_NAMES).size).toBe(52)
    expect(blendshapeIndex('jawOpen')).toBe(24) // alphabetical order, confirmed on the real model
    expect([...ARKIT_NAMES]).toEqual([...ARKIT_NAMES].sort())
  })

  it('resamples to 16 kHz', () => {
    expect(toModelRate(new Float32Array(48000), 48000)).toHaveLength(16000)
    const same = new Float32Array(10); expect(toModelRate(same, 16000)).toBe(same)
  })

  it('runs one 2 s window per 32000 samples, zero-padding the last, and returns exactly the frames of the audio', async () => {
    const r = fake(); const e = new AudioToFaceEngine(r)
    const a = await e.animate(new Float32Array(16000 * 5).fill(0.1), 16000) // 5 s -> 3 windows, 150 frames
    expect(r.calls).toHaveLength(3)
    expect(r.calls.every((c) => c.length === W)).toBe(true)
    expect(r.calls[2].slice(0, 16000).every((v) => v === Math.fround(0.1))).toBe(true) // 1 s of real audio in the last window...
    expect(r.calls[2].slice(16000).every((v) => v === 0)).toBe(true) // ...then padding
    expect(a.frames).toBe(150)
    expect(a.weights).toHaveLength(150 * C)
    expect(a.fps).toBe(30)
  })

  it('clamps weights to [0,1] and smooths the seam between windows', async () => {
    const runner: WindowRunner = { async run() { const o = new Float32Array(F * C); o.fill(2); return o } }
    const a = await new AudioToFaceEngine(runner).animate(new Float32Array(32000 * 2), 16000)
    expect(Math.max(...a.weights)).toBe(1)
    const r = fake()
    const b = await new AudioToFaceEngine(r).animate(new Float32Array(32000 * 2), 16000) // window 1 = 0.1, window 2 = 0.2
    expect(weightAt(b, 58, 'jawOpen')).toBeCloseTo(0.1, 5)
    expect(weightAt(b, 59, 'jawOpen')).toBeGreaterThan(0.1) // blended towards the next window at the seam
    expect(weightAt(b, 59, 'jawOpen')).toBeLessThan(0.2)
    expect(weightAt(b, 60, 'jawOpen')).toBeGreaterThan(0.1)
    expect(weightAt(b, 60, 'jawOpen')).toBeLessThan(0.2)
    expect(weightAt(b, 100, 'jawOpen')).toBeCloseTo(0.2, 5)
  })

  it('interpolates weights at any time for rendering at the video frame rate', async () => {
    const e = new AudioToFaceEngine({ async run() { const o = new Float32Array(F * C); for (let f = 0; f < F; f++) o[f * C + blendshapeIndex('jawOpen')] = f / 60; return o } })
    const a = await e.animate(new Float32Array(32000), 16000)
    expect(weightsAtTime(a, 0.5)[blendshapeIndex('jawOpen')]).toBeCloseTo(15 / 60, 5) // frame 15
    expect(weightsAtTime(a, 0.5 + 1 / 60)[blendshapeIndex('jawOpen')]).toBeCloseTo(15.5 / 60, 5) // halfway to frame 16
    expect(weightsAtTime(a, 99)[blendshapeIndex('jawOpen')]).toBeCloseTo(a.weights[(a.frames - 1) * C + blendshapeIndex('jawOpen')], 5) // past the end holds the last frame
  })

  it('stops when cancelled and rejects a malformed model output', async () => {
    const c = new AbortController(); c.abort()
    await expect(new AudioToFaceEngine(fake()).animate(new Float32Array(32000), 16000, { signal: c.signal })).rejects.toThrow(/Cancelled/)
    await expect(new AudioToFaceEngine({ async run() { return new Float32Array(10) } }).animate(new Float32Array(100), 16000)).rejects.toThrow(/expected/)
  })

  it('reports progress per window', async () => {
    const p = vi.fn()
    await new AudioToFaceEngine(fake()).animate(new Float32Array(32000 * 3), 16000, { onProgress: p })
    expect(p.mock.calls).toEqual([[1, 3], [2, 3], [3, 3]])
  })
})
