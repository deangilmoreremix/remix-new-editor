import { describe, expect, it } from 'vitest'
import { createDefaultPreviewSettings, rescaleForFps } from '../preview/presets'


describe('rescaleForFps', () => {
  const base = createDefaultPreviewSettings()
  const mk = (fps: number) => ({
    ...base,
    fps,
    durationInFrames: fps * 18,
    layers: [{ ...base.layers[0], startFrame: fps * 5, endFrame: fps * 12, animationDelay: Math.round(fps / 2), keyframes: [{ frame: fps * 6, easing: 'ease' as const }] }],
  })
  it('keeps layer times, delays, keyframes and the length in seconds when the rate changes', () => {
    const prev = mk(30)
    const out = rescaleForFps(prev, { ...prev, fps: 24 })
    expect(out.fps).toBe(24)
    expect(out.layers[0].startFrame / 24).toBeCloseTo(5, 1)
    expect((out.layers[0].endFrame ?? 0) / 24).toBeCloseTo(12, 1)
    expect(out.layers[0].animationDelay).toBe(12)
    expect((out.layers[0].keyframes?.[0].frame ?? 0) / 24).toBeCloseTo(6, 1)
    expect(out.durationInFrames).toBe(24 * 18)
  })
  it('does nothing when the rate is unchanged and respects a length the caller sets', () => {
    const prev = mk(30)
    expect(rescaleForFps(prev, { ...prev })).toEqual(prev)
    expect(rescaleForFps(prev, { ...prev, fps: 24, durationInFrames: 100 }).durationInFrames).toBe(100)
  })
})
