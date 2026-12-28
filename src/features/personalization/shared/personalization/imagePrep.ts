/**
 * Free, on-device photo preparation that sits next to the engines the modal already has: `cropToAspect` (imageFit.ts) for crops,
 * `normalizeImageDataUrl` (image-editor/normalizeImage.ts) for decoding odd formats, `verifyAlphaChannel` (alphaVerification.ts) for
 * transparency and `fingerprintBlob` for copies. This file only adds what was missing around them: reading a photo's size, shape and
 * quality for video, converting it to another format, and shrinking it to a file-size budget. Nothing is uploaded and nothing is paid.
 */
import { verifyAlphaChannel } from './alphaVerification'
import { loadImage } from './image-editor/normalizeImage'

export type QualityTier = 'low' | 'ok' | 'good' | 'high'
export type Shape = 'landscape' | 'portrait' | 'square'

export interface ImageReport {
  width: number
  height: number
  aspect: number
  shape: Shape
  tier: QualityTier
  megapixels: number
  bytes: number
  mime: string
  hasTransparency: boolean
}

/** The smaller side decides whether a photo holds up on a video frame: under 400px looks soft even on a phone, 1080px fills a full-HD frame. */
export const qualityTier = (width: number, height: number): QualityTier => {
  const side = Math.min(width, height)
  if (!(side > 0)) return 'low'
  if (side < 400) return 'low'
  if (side < 720) return 'ok'
  if (side < 1080) return 'good'
  return 'high'
}

export const shapeOf = (width: number, height: number): Shape => {
  const r = width / height
  if (Math.abs(r - 1) <= 0.05) return 'square'
  return r > 1 ? 'landscape' : 'portrait'
}

export const dataUrlMime = (dataUrl: string): string => dataUrl.slice(5, dataUrl.indexOf(';')).toLowerCase() || 'application/octet-stream'

/** The size of the file a data URL holds, without decoding it. */
export const dataUrlBytes = (dataUrl: string): number => {
  const comma = dataUrl.indexOf(',')
  if (comma < 0) return 0
  const body = dataUrl.slice(comma + 1)
  if (!/;base64$/i.test(dataUrl.slice(0, comma))) return decodeURIComponent(body).length
  const pad = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((body.length * 3) / 4) - pad)
}

/** Reads a photo once: its size, shape, quality for video, file size, format and whether it really has see-through pixels. */
export async function analyzeImage(dataUrl: string): Promise<ImageReport> {
  const img = await loadImage(dataUrl)
  const width = img.naturalWidth
  const height = img.naturalHeight
  const alpha = await verifyAlphaChannel(dataUrl)
  return {
    width,
    height,
    aspect: height > 0 ? width / height : 0,
    shape: shapeOf(width, height),
    tier: qualityTier(width, height),
    megapixels: (width * height) / 1_000_000,
    bytes: dataUrlBytes(dataUrl),
    mime: dataUrlMime(dataUrl),
    hasTransparency: alpha.hasTransparentPixels,
  }
}

/**
 * Re-encodes a photo as `type`. A photo with see-through pixels cannot stay see-through in JPEG, so it is flattened onto `flatten`
 * (white by default); the caller who wants to keep transparency picks PNG or WebP.
 */
export async function convertImage(dataUrl: string, type: 'image/png' | 'image/jpeg' | 'image/webp', opts: { quality?: number; flatten?: string; maxSide?: number } = {}): Promise<string> {
  const img = await loadImage(dataUrl)
  const w0 = img.naturalWidth || 1
  const h0 = img.naturalHeight || 1
  const scale = opts.maxSide ? Math.min(1, opts.maxSide / Math.max(w0, h0)) : 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w0 * scale))
  canvas.height = Math.max(1, Math.round(h0 * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot convert images.')
  if (type === 'image/jpeg') { ctx.fillStyle = opts.flatten ?? '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height) }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL(type, opts.quality)
}

/** The tries `compressImage` makes, best quality first: the same size at falling quality, then smaller sizes. Pure, so it can be tested. */
export function compressionSteps(longSide: number, maxSide: number): Array<{ side: number; quality: number }> {
  const start = Math.max(1, Math.min(longSide, maxSide))
  const steps: Array<{ side: number; quality: number }> = []
  for (const factor of [1, 0.85, 0.7, 0.55]) {
    const side = Math.max(64, Math.round(start * factor))
    for (const quality of factor === 1 ? [0.92, 0.82, 0.72, 0.6] : [0.8, 0.65]) steps.push({ side, quality })
  }
  return steps
}

export interface CompressResult { dataUrl: string; bytes: number; width: number; height: number; mime: string; withinBudget: boolean }

/**
 * Shrinks a photo toward `maxBytes` by trying `compressionSteps` until one fits, and returns the first that does (or the smallest
 * try, with `withinBudget: false`). A photo with see-through pixels keeps them: it is written as WebP, or PNG where WebP is unavailable.
 */
export async function compressImage(dataUrl: string, opts: { maxBytes: number; maxSide?: number }): Promise<CompressResult> {
  const img = await loadImage(dataUrl)
  const longSide = Math.max(img.naturalWidth, img.naturalHeight, 1)
  const alpha = (await verifyAlphaChannel(dataUrl)).hasTransparentPixels
  const steps = compressionSteps(longSide, opts.maxSide ?? longSide)
  let best: CompressResult | null = null
  for (const step of steps) {
    const type = alpha ? 'image/webp' : 'image/jpeg'
    let out = await convertImage(dataUrl, type, { quality: step.quality, maxSide: step.side })
    // A browser without WebP encoding falls back to PNG; PNG ignores quality, so only the smaller sizes help.
    let mime = dataUrlMime(out)
    if (alpha && mime !== 'image/webp') { out = await convertImage(dataUrl, 'image/png', { maxSide: step.side }); mime = 'image/png' }
    const bytes = dataUrlBytes(out)
    const scale = Math.min(1, step.side / longSide)
    const result: CompressResult = { dataUrl: out, bytes, width: Math.max(1, Math.round(img.naturalWidth * scale)), height: Math.max(1, Math.round(img.naturalHeight * scale)), mime, withinBudget: bytes <= opts.maxBytes }
    if (result.withinBudget) return result
    if (!best || bytes < best.bytes) best = result
  }
  return best as CompressResult
}
