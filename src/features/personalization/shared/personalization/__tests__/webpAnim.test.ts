import { describe, expect, it } from 'vitest'
import { buildAnimatedWebp, canvasEncodesWebp, parseStillWebp, WEBP_UNSUPPORTED_MESSAGE } from '../webpAnim'

const ascii = (s: string) => Array.from(s).map((c) => c.charCodeAt(0))
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]
/** A minimal still lossy WebP: RIFF + one VP8 chunk with a key-frame header for width x height. */
function stillWebp(width: number, height: number, payload = 6): Uint8Array {
  const vp8 = [0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a, width & 255, (width >> 8) & 0x3f, height & 255, (height >> 8) & 0x3f, ...new Array(payload).fill(7)]
  const pad = vp8.length % 2
  const chunk = [...ascii('VP8 '), ...le32(vp8.length), ...vp8, ...(pad ? [0] : [])]
  return new Uint8Array([...ascii('RIFF'), ...le32(4 + chunk.length), ...ascii('WEBP'), ...chunk])
}

describe('animated WebP muxer', () => {
  it('reads size and image chunk of a still WebP', () => {
    const p = parseStillWebp(stillWebp(48, 27))
    expect([p.width, p.height, p.hasAlpha]).toEqual([48, 27, false])
    expect(() => parseStillWebp(new Uint8Array(30))).toThrow()
  })
  it('writes a valid RIFF with VP8X, ANIM and one ANMF per frame with the frame delay', () => {
    const out = buildAnimatedWebp([{ bytes: stillWebp(48, 27), durationMs: 80 }, { bytes: stillWebp(48, 27, 9), durationMs: 120 }])
    const dv = new DataView(out.buffer)
    const t = (o: number) => String.fromCharCode(...out.subarray(o, o + 4))
    expect(t(0)).toBe('RIFF'); expect(t(8)).toBe('WEBP'); expect(dv.getUint32(4, true)).toBe(out.length - 8)
    expect(t(12)).toBe('VP8X'); expect(out[20] & 0x02).toBe(0x02) // animation flag
    expect(out[24] | (out[25] << 8)).toBe(47); expect(out[27] | (out[28] << 8)).toBe(26)
    expect(t(30)).toBe('ANIM')
    expect(t(44)).toBe('ANMF')
    const first = 44; const size1 = dv.getUint32(first + 4, true)
    expect(out[first + 8 + 12] | (out[first + 8 + 13] << 8)).toBe(80)
    const second = first + 8 + size1
    expect(t(second)).toBe('ANMF'); expect(out[second + 8 + 12]).toBe(120)
    expect(second + 8 + dv.getUint32(second + 4, true)).toBe(out.length)
  })
  it('rejects empty input and mixed sizes', () => {
    expect(() => buildAnimatedWebp([])).toThrow()
    expect(() => buildAnimatedWebp([{ bytes: stillWebp(48, 27), durationMs: 80 }, { bytes: stillWebp(40, 27), durationMs: 80 }])).toThrow()
  })
})

describe('WebP encoding capability (final27)', () => {
  const canvas = (answer: string | (() => string)) => () => ({ width: 0, height: 0, toDataURL: () => (typeof answer === 'function' ? answer() : answer) })
  it('is true only when the canvas hands back a WebP data URL', () => {
    expect(canvasEncodesWebp(canvas('data:image/webp;base64,UklGRg=='))).toBe(true)
    expect(canvasEncodesWebp(canvas('data:image/png;base64,iVBOR'))).toBe(false) // Safari answers with a PNG
    expect(canvasEncodesWebp(canvas(() => { throw new Error('SecurityError') }))).toBe(false)
    expect(canvasEncodesWebp(() => null)).toBe(false) // no DOM
  })
  it('has a clear message that names the alternatives', () => {
    expect(WEBP_UNSUPPORTED_MESSAGE).toMatch(/Animated GIF or MP4/)
  })
})
