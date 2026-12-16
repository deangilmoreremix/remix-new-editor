import { describe, expect, it, vi } from 'vitest'
import { planShrinkScale, encodeFreeEditorResult, hasTransparentPixel, APPLY_LIMIT_BYTES, TARGET_BYTES, type EncodeDeps } from '../image-editor/freeEditorResult'

describe('encodeFreeEditorResult', () => {
  const mk = (over: Partial<EncodeDeps> = {}): EncodeDeps => ({
    decode: async () => ({ width: 4000, height: 3000 }),
    hasAlpha: async () => false,
    reencode: async (_b, _s, type) => new Blob([new Uint8Array(1000)], { type }),
    toDataUrl: async () => 'data:image/jpeg;base64,AAAA',
    ...over,
  })
  const blob = (bytes: number, type: string) => new Blob([new Uint8Array(bytes)], { type })

  it('planShrinkScale is 1 when it already fits and shrinks the sides by about the square root otherwise', () => {
    expect(planShrinkScale(1000)).toBe(1)
    const s = planShrinkScale(TARGET_BYTES * 4)
    expect(s).toBeGreaterThan(0.3); expect(s).toBeLessThan(0.5)
    expect(planShrinkScale(TARGET_BYTES * 4, TARGET_BYTES, 2)).toBeLessThan(s)
  })

  it('a small result is used as it is (not shrunk)', async () => {
    const reencode = vi.fn(async (_b: Blob, _s: number, type: string) => blob(100, type))
    const r = await encodeFreeEditorResult(blob(5000, 'image/png'), mk({ reencode }))
    expect(reencode).not.toHaveBeenCalled(); expect(r.shrunk).toBe(false); expect(r.transparent).toBe(false); expect(r.width).toBe(4000)
  })

  it('a huge opaque PNG becomes a JPEG first', async () => {
    const calls: string[] = []
    const r = await encodeFreeEditorResult(blob(TARGET_BYTES + 5, 'image/png'), mk({ reencode: async (_b, _s, type) => { calls.push(type); return blob(1000, type) } }))
    expect(calls[0]).toBe('image/jpeg'); expect(r.transparent).toBe(false)
  })

  it('a huge transparent PNG stays PNG and is shrunk until it fits', async () => {
    const sizes = [TARGET_BYTES * 3, TARGET_BYTES * 1.5, TARGET_BYTES * 0.8]; let i = 0; const types: string[] = []
    const r = await encodeFreeEditorResult(blob(TARGET_BYTES * 3, 'image/png'), mk({ hasAlpha: async () => true, reencode: async (_b, _s, type) => { types.push(type); return blob(sizes[Math.min(++i, 2)], type) } }))
    expect(r.transparent).toBe(true); expect(r.shrunk).toBe(true); expect(types.every((t) => t === 'image/png')).toBe(true); expect(r.width).toBeLessThan(4000)
  })

  it('gives up with a clear message when it cannot get under the limit', async () => {
    await expect(encodeFreeEditorResult(blob(APPLY_LIMIT_BYTES * 3, 'image/png'), mk({ hasAlpha: async () => true, reencode: async (_b, _s, type) => blob(APPLY_LIMIT_BYTES + 10, type) }), { maxAttempts: 2 })).rejects.toThrow(/over 10 MB/)
  })
})

describe('hasTransparentPixel', () => {
  it('finds a single see-through pixel anywhere, not just on a sampled grid', () => {
    const w = 300; const h = 300
    const data = new Uint8ClampedArray(w * h * 4).fill(255)
    expect(hasTransparentPixel(data)).toBe(false)
    data[(173 * w + 211) * 4 + 3] = 0 // one erased pixel, off any coarse sampling grid
    expect(hasTransparentPixel(data)).toBe(true)
  })

  it('treats partial transparency as transparent', () => {
    expect(hasTransparentPixel(new Uint8ClampedArray([10, 20, 30, 254]))).toBe(true)
    expect(hasTransparentPixel(new Uint8ClampedArray([]))).toBe(false)
  })
})
