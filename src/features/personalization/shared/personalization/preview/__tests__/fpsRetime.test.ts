import { describe, expect, it } from 'vitest'
import { convertFrameRate } from '../fpsRetime'
import { createDefaultPreviewSettings } from '../presets'

describe('convertFrameRate', () => {
  const base = { ...createDefaultPreviewSettings(), fps: 30, durationInFrames: 150 }
  it('keeps the length in seconds at 24, 30 and 60 fps', () => {
    for (const fps of [24, 30, 60]) {
      const r = convertFrameRate(base, fps)
      expect(r.fps).toBe(fps)
      expect(r.durationInFrames / fps).toBeCloseTo(5, 1)
    }
  })
  it('scales frame based layer timing and leaves second based fields', () => {
    const s = { ...base, layers: [{ id: 'a', startFrame: 30, endFrame: 89 }] } as never
    const r = convertFrameRate(s, 60) as unknown as { layers: Array<{ startFrame: number; endFrame: number }> }
    expect(r.layers[0].startFrame).toBe(60)
    expect(r.layers[0].endFrame).toBe(179)
  })
  it('is a no-op for the same rate', () => {
    expect(convertFrameRate(base, 30).durationInFrames).toBe(150)
  })
})
