/**
 * Turns what the Free Editor (Photo Editor overlay) hands back into something the
 * personalization image editor can use as a new version: a data URL that is
 * small enough to Apply (the host rejects images over 10 MB), and whether it
 * has transparency.
 *
 * Kept free of React so it can be unit tested.
 */

export const APPLY_LIMIT_BYTES = 10 * 1024 * 1024
/** Stay clearly under the host's 10 MB limit (data URLs are encoded from the Blob, so the Blob size is what counts). */
export const TARGET_BYTES = 9 * 1024 * 1024

/** True when any pixel of an RGBA buffer is not fully opaque (every pixel is checked, not a sample). */
export function hasTransparentPixel(data: ArrayLike<number>): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
  return false
}

export type EncodedResult = { dataUrl: string; transparent: boolean; width: number; height: number; shrunk: boolean }

/** Browser pieces injected so the logic can be tested without a real canvas. */
export type EncodeDeps = {
  decode: (blob: Blob) => Promise<{ width: number; height: number }>
  hasAlpha: (blob: Blob) => Promise<boolean>
  /** Re-encode at a scale (1 = same size). Returns a Blob of `type`. */
  reencode: (blob: Blob, scale: number, type: string, quality: number) => Promise<Blob>
  toDataUrl: (blob: Blob) => Promise<string>
}

/** How much to scale each side so a picture of `bytes` fits `target` (area scales with the square). */
export function planShrinkScale(bytes: number, target = TARGET_BYTES, attempt = 0): number {
  if (bytes <= target) return 1
  const base = Math.sqrt(target / bytes) * 0.92
  return Math.max(0.1, base * Math.pow(0.85, attempt))
}

export async function encodeFreeEditorResult(blob: Blob, deps: EncodeDeps, { maxAttempts = 5 } = {}): Promise<EncodedResult> {
  const size0 = await deps.decode(blob)
  const transparent = blob.type === 'image/png' || blob.type === 'image/webp' ? await deps.hasAlpha(blob) : false

  let current = blob
  let width = size0.width
  let height = size0.height
  let shrunk = false

  // Opaque pictures: JPEG is far smaller than PNG and loses nothing visible at 0.92.
  if (!transparent && current.type !== 'image/jpeg' && current.size > TARGET_BYTES) {
    current = await deps.reencode(current, 1, 'image/jpeg', 0.92)
  }
  const outType = transparent ? 'image/png' : current.type || 'image/jpeg'
  for (let attempt = 0; current.size > TARGET_BYTES && attempt < maxAttempts; attempt += 1) {
    const scale = planShrinkScale(current.size, TARGET_BYTES, attempt)
    current = await deps.reencode(blob, scale, outType, 0.9)
    width = Math.max(1, Math.round(size0.width * scale))
    height = Math.max(1, Math.round(size0.height * scale))
    shrunk = true
  }
  if (current.size > APPLY_LIMIT_BYTES) {
    throw new Error('That image is over 10 MB even after shrinking it. Choose a smaller image or edit it to reduce its size.')
  }
  return { dataUrl: await deps.toDataUrl(current), transparent, width, height, shrunk }
}

/** The real browser implementation of {@link EncodeDeps}. */
export function browserEncodeDeps(): EncodeDeps {
  const toCanvas = async (blob: Blob, scale: number) => {
    const bmp = await createImageBitmap(blob)
    const w = Math.max(1, Math.round(bmp.width * scale))
    const h = Math.max(1, Math.round(bmp.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not process the image in this browser.')
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()
    return canvas
  }
  return {
    async decode(blob) {
      const bmp = await createImageBitmap(blob)
      const out = { width: bmp.width, height: bmp.height }
      bmp.close?.()
      return out
    },
    async hasAlpha(blob) {
      const canvas = await toCanvas(blob, 1)
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return false
      // Every pixel: a small erased area or a thin transparent border must not be mistaken for an opaque picture.
      const { width, height } = canvas
      return hasTransparentPixel(ctx.getImageData(0, 0, width, height).data)
    },
    async reencode(blob, scale, type, quality) {
      const canvas = await toCanvas(blob, scale)
      return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not save the edited image.'))), type, quality))
    },
    toDataUrl: (blob) => new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(reader.error || new Error('Unable to read image'))
      reader.readAsDataURL(blob)
    }),
  }
}
