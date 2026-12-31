import { describe, it, expect, vi, beforeEach } from 'vitest'

// A browser without WebGL (or with a blocked model) makes every face check throw. The panel must SAY so instead of showing picks as if faces were checked.
const detect = vi.fn()
vi.mock('@ohb/shared/personalization/intelligence/faceZones', () => ({ nativeFaceDetectorAvailable: () => true, detectFaceBoxes: (...a: unknown[]) => detect(...a) }))

import { extractBest, type FrameSource } from '../personalized/videoFrames'

const fakeSource = (): FrameSource => {
  const canvas = { width: 4, height: 4, toDataURL: () => 'data:image/jpeg;base64,AA' } as unknown as HTMLCanvasElement
  const ctx = { getImageData: () => ({ data: new Uint8ClampedArray(4 * 4 * 4).fill(120), width: 4, height: 4 }) } as unknown as CanvasRenderingContext2D
  return { duration: 12, width: 640, height: 360, capture: async () => '', dispose: () => {}, seekDraw: async () => ({ ctx, canvas }) } as unknown as FrameSource
}

describe('face checks that cannot run are reported, not hidden', () => {
  beforeEach(() => { detect.mockReset() })

  it('says face checks are unavailable when every check throws, and still returns frames', async () => {
    detect.mockRejectedValue(new Error('no WebGL'))
    const r = await extractBest(fakeSource(), { count: 6 })
    expect(r.note).toMatch(/Face checks are not available/)
    expect(r.thumbs && Object.keys(r.thumbs).length).toBe(6)
  })

  it('says nothing when the face checks worked', async () => {
    detect.mockResolvedValue([])
    const r = await extractBest(fakeSource(), { count: 6 })
    expect(r.note).toBeNull()
  })

  it('says nothing when only some checks threw (the others still ran)', async () => {
    detect.mockRejectedValueOnce(new Error('one-off')).mockResolvedValue([])
    const r = await extractBest(fakeSource(), { count: 6 })
    expect(r.note).toBeNull()
  })
})
