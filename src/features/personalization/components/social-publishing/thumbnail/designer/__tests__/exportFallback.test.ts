import { describe, it, expect } from 'vitest'
import { encodeWithinBytes, type Encoder } from '../exportImage'

const blobOf = (type: string, size = 100) => new Blob([new Uint8Array(size)], { type })

describe('exports in a browser that cannot encode every format', () => {
  it('keeps WebP when the browser really makes it', async () => {
    const enc: Encoder = async (type) => blobOf(type)
    const r = await encodeWithinBytes(enc, 'image/webp', null)
    expect(r?.type).toBe('image/webp')
    expect(r?.fellBackFrom).toBeUndefined()
  })
  it('never labels a PNG as WebP (Safari returns a PNG for a WebP request): it makes a JPEG and says so', async () => {
    const calls: string[] = []
    const safari: Encoder = async (type) => { calls.push(type); return blobOf(type === 'image/webp' ? 'image/png' : type) }
    const r = await encodeWithinBytes(safari, 'image/webp', null)
    expect(r?.type).toBe('image/jpeg')
    expect(r?.blob.type).toBe('image/jpeg')
    expect(r?.fellBackFrom).toBe('image/webp')
    expect(calls).toContain('image/webp')
  })
  it('still honours a size limit after falling back', async () => {
    const safari: Encoder = async (type, q = 1) => blobOf(type === 'image/webp' ? 'image/png' : type, Math.round(q * 1000))
    const r = await encodeWithinBytes(safari, 'image/webp', 500)
    expect(r?.type).toBe('image/jpeg')
    expect(r!.blob.size).toBeLessThanOrEqual(500)
  })
})
