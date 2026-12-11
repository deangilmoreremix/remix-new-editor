/**
 * Reads a photo's bytes once and returns its fingerprint (see imageSimilarity.ts): the SHA-256 of the file and a 9x8
 * difference hash, using only the browser (crypto.subtle, createImageBitmap, a tiny canvas). Nothing is uploaded.
 * Images the browser cannot decode (SVG, broken files) still get the exact-copy check from their bytes.
 */
import { differenceHash, grayFromRgba, HASH_HEIGHT, HASH_WIDTH, type Fingerprint } from './imageSimilarity'

const toHex = (buf: ArrayBuffer): string => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')

export async function fingerprintBlob(blob: Blob): Promise<Fingerprint> {
  const out: Fingerprint = {}
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) out.sha256 = toHex(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
  } catch { /* exact check unavailable for this photo */ }
  if (typeof createImageBitmap !== 'function') return out
  let bitmap: ImageBitmap | null = null
  try {
    bitmap = await createImageBitmap(blob)
    if (bitmap.height > 0) out.aspect = bitmap.width / bitmap.height
    const canvas: OffscreenCanvas | HTMLCanvasElement | null =
      typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(HASH_WIDTH, HASH_HEIGHT)
        : typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: HASH_WIDTH, height: HASH_HEIGHT }) : null
    const ctx = canvas?.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined
    if (!ctx) return out
    ctx.drawImage(bitmap, 0, 0, HASH_WIDTH, HASH_HEIGHT)
    const hash = differenceHash(grayFromRgba(ctx.getImageData(0, 0, HASH_WIDTH, HASH_HEIGHT).data))
    if (hash) out.dhash = hash
  } catch { /* cannot decode: keep the exact-copy result only */ } finally { bitmap?.close?.() }
  return out
}
