import { describe, it, expect } from 'vitest'
import { mp4Plan, MP4_MAX_WIDTH } from './exportMp4'

describe('mp4Plan', () => {
  it('uses even sides and keeps the shape', () => {
    const p = mp4Plan({ width: 1280, height: 720 }, { width: 601 })
    expect(p.width % 2).toBe(0); expect(p.height % 2).toBe(0)
    expect(Math.abs(p.width / p.height - 16 / 9)).toBeLessThan(0.02)
  })
  it('caps the frames and keeps length equal to frames x frame time', () => {
    const p = mp4Plan({ width: 1280, height: 720 }, { seconds: 10, fps: 30 })
    expect(p.frames).toBe(60)
    expect(p.seconds).toBeCloseTo(p.frames * p.frameSeconds, 6)
    expect(p.fps).toBeCloseTo(1 / p.frameSeconds, 6)
  })
  it('clamps width and a tiny design', () => {
    expect(mp4Plan({ width: 4000, height: 2000 }, { width: 9999 }).width).toBeLessThanOrEqual(MP4_MAX_WIDTH)
    expect(mp4Plan({ width: 600, height: 338 }, { seconds: 0, fps: 1 }).frames).toBeGreaterThanOrEqual(2)
  })
})
