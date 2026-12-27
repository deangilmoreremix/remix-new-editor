/**
 * Animated WebP muxer in plain TypeScript (no dependency, nothing uploaded). Each frame is a still WebP made by the browser's own
 * encoder (`canvas.toBlob('image/webp')`); this file only rewraps those frames in an animated RIFF container (VP8X + ANIM + ANMF...),
 * following the WebP container spec. Frames may be lossy (VP8, optionally with ALPH) or lossless (VP8L).
 */
export interface WebpFrame { bytes: Uint8Array; durationMs: number }

const u32 = (v: DataView, o: number) => v.getUint32(o, true)
const tag = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
const w24 = (b: Uint8Array, o: number, v: number) => { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; b[o + 2] = (v >> 16) & 255 }
const w32 = (b: Uint8Array, o: number, v: number) => { w24(b, o, v); b[o + 3] = (v >>> 24) & 255 }
const put4 = (b: Uint8Array, o: number, s: string) => { for (let i = 0; i < 4; i++) b[o + i] = s.charCodeAt(i) }

/** The image chunks (ALPH, VP8, VP8L) of a still WebP, whole with their headers, plus its pixel size. Throws on anything else. */
export function parseStillWebp(bytes: Uint8Array): { data: Uint8Array; width: number; height: number; hasAlpha: boolean } {
  if (bytes.length < 20 || tag(bytes, 0) !== 'RIFF' || tag(bytes, 8) !== 'WEBP') throw new Error('Not a WebP image.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const parts: Uint8Array[] = []
  let width = 0, height = 0, hasAlpha = false
  let o = 12
  while (o + 8 <= bytes.length) {
    const t = tag(bytes, o); const size = u32(view, o + 4); const padded = size + (size & 1)
    const body = o + 8
    if (t === 'VP8X') { width = 1 + (bytes[body + 4] | (bytes[body + 5] << 8) | (bytes[body + 6] << 16)); height = 1 + (bytes[body + 7] | (bytes[body + 8] << 8) | (bytes[body + 9] << 16)); hasAlpha = (bytes[body] & 0x10) !== 0 }
    else if (t === 'ALPH' || t === 'VP8 ' || t === 'VP8L') {
      parts.push(bytes.subarray(o, Math.min(bytes.length, o + 8 + padded)))
      if (t === 'ALPH') hasAlpha = true
      if (t === 'VP8 ' && !width) { width = (bytes[body + 6] | (bytes[body + 7] << 8)) & 0x3fff; height = (bytes[body + 8] | (bytes[body + 9] << 8)) & 0x3fff }
      if (t === 'VP8L' && !width) { const b = bytes[body + 1] | (bytes[body + 2] << 8) | (bytes[body + 3] << 16) | (bytes[body + 4] << 24); width = (b & 0x3fff) + 1; height = ((b >>> 14) & 0x3fff) + 1; hasAlpha = hasAlpha || ((b >>> 28) & 1) === 1 }
    }
    o += 8 + padded
  }
  if (!parts.length || !width || !height) throw new Error('The WebP frame has no image data.')
  const total = parts.reduce((n, p) => n + p.length, 0)
  const data = new Uint8Array(total); let at = 0
  for (const p of parts) { data.set(p, at); at += p.length }
  return { data, width, height, hasAlpha }
}

/** Builds an animated WebP (loops forever) from still WebP frames of equal size. */
export function buildAnimatedWebp(frames: WebpFrame[], loopCount = 0): Uint8Array {
  if (!frames.length) throw new Error('No frames to write.')
  const parsed = frames.map((f) => ({ ...parseStillWebp(f.bytes), ms: Math.max(1, Math.min(0xffffff, Math.round(f.durationMs))) }))
  const { width, height } = parsed[0]
  if (parsed.some((p) => p.width !== width || p.height !== height)) throw new Error('WebP frames differ in size.')
  const alpha = parsed.some((p) => p.hasAlpha)
  const anmfSize = parsed.map((p) => 8 + 16 + p.data.length)
  const riffPayload = 4 + (8 + 10) + (8 + 6) + anmfSize.reduce((a, b) => a + b, 0)
  const out = new Uint8Array(8 + riffPayload)
  put4(out, 0, 'RIFF'); w32(out, 4, riffPayload); put4(out, 8, 'WEBP')
  let o = 12
  put4(out, o, 'VP8X'); w32(out, o + 4, 10); out[o + 8] = 0x02 | (alpha ? 0x10 : 0); w24(out, o + 12, width - 1); w24(out, o + 15, height - 1); o += 18
  put4(out, o, 'ANIM'); w32(out, o + 4, 6); w32(out, o + 8, 0x00000000); out[o + 12] = loopCount & 255; out[o + 13] = (loopCount >> 8) & 255; o += 14
  parsed.forEach((p, i) => {
    put4(out, o, 'ANMF'); w32(out, o + 4, 16 + p.data.length)
    w24(out, o + 8, 0); w24(out, o + 11, 0); w24(out, o + 14, width - 1); w24(out, o + 17, height - 1); w24(out, o + 20, p.ms)
    out[o + 23] = 0x02 // do not blend with the previous frame; keep (no dispose): each frame is a full picture
    out.set(p.data, o + 24); o += anmfSize[i]
  })
  return out
}

/** Why the Animated WebP choice is off in a browser whose canvas cannot save WebP (Safari writes PNG instead). */
export const WEBP_UNSUPPORTED_MESSAGE = 'This browser cannot save WebP pictures, so Animated WebP is not available here (Safari and some older browsers). Choose Animated GIF or MP4.'

/**
 * Whether this browser's canvas can ENCODE WebP (the frames of an animated WebP are made that way). Browsers that cannot give a PNG data URL back when WebP is asked for,
 * so the answer is read from the type of what comes back. `makeCanvas` is replaceable for tests; without a DOM the answer is false.
 */
export function canvasEncodesWebp(makeCanvas: () => { width: number; height: number; toDataURL: (type?: string, quality?: number) => string } | null = () => (typeof document === 'undefined' ? null : document.createElement('canvas'))): boolean {
  try {
    const c = makeCanvas()
    if (!c) return false
    c.width = 2; c.height = 2
    return c.toDataURL('image/webp', 0.5).startsWith('data:image/webp')
  } catch { return false }
}
