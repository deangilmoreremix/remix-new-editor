/**
 * Crop and resize a photo to a target aspect ratio, deterministically and on the device (no network).
 *
 * The renderer already fits photos into video slots with cover/contain, so previews and exports never stretch an
 * image. This module is for the cases that need a SAVED copy at an exact ratio (an input for an AI image tool, a
 * square profile image, a 9:16 story frame). The original is never changed: callers get a new data URL.
 *
 *  - `planCrop` is pure: given the source size, the target ratio and an optional focus point (0..1), it returns the
 *    largest crop rectangle of that ratio, kept inside the image, centred on the focus.
 *  - `cropToAspect` draws that rectangle onto a canvas at no more than `maxSide` pixels and returns PNG or JPEG.
 */
export interface CropRect { x: number; y: number; width: number; height: number }
export interface FitPlan { crop: CropRect; outWidth: number; outHeight: number; changed: boolean }

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

/** "16:9" or "1.78" or 1.78 -> a ratio (width / height), or null when it is not a usable ratio. */
export function parseAspect(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0.1 && value < 10 ? value : null
  if (!value) return null
  const m = /^\s*(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)\s*$/i.exec(value)
  if (m) { const r = Number(m[1]) / Number(m[2]); return Number.isFinite(r) && r > 0.1 && r < 10 ? r : null }
  const n = Number(value)
  return Number.isFinite(n) && n > 0.1 && n < 10 ? n : null
}

export function planCrop(srcWidth: number, srcHeight: number, targetAspect: number, opts: { focusX?: number; focusY?: number; maxSide?: number } = {}): FitPlan | null {
  if (!(srcWidth > 0) || !(srcHeight > 0) || !(targetAspect > 0) || !Number.isFinite(targetAspect)) return null
  const srcAspect = srcWidth / srcHeight
  let width = srcWidth
  let height = srcHeight
  if (srcAspect > targetAspect) width = srcHeight * targetAspect
  else if (srcAspect < targetAspect) height = srcWidth / targetAspect
  const fx = clamp(opts.focusX ?? 0.5, 0, 1)
  const fy = clamp(opts.focusY ?? 0.5, 0, 1)
  const x = clamp(fx * srcWidth - width / 2, 0, srcWidth - width)
  const y = clamp(fy * srcHeight - height / 2, 0, srcHeight - height)
  const maxSide = opts.maxSide && opts.maxSide > 0 ? opts.maxSide : Number.POSITIVE_INFINITY
  const scale = Math.min(1, maxSide / Math.max(width, height))
  const crop = { x: Math.round(x), y: Math.round(y), width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) }
  return {
    crop,
    outWidth: Math.max(1, Math.round(width * scale)),
    outHeight: Math.max(1, Math.round(height * scale)),
    changed: Math.abs(srcAspect - targetAspect) > 0.01 || scale < 1,
  }
}

/** Draws the planned crop. Returns the original data URL untouched when it already has the ratio and is small enough. */
export async function cropToAspect(
  dataUrl: string,
  aspect: string | number,
  opts: { focusX?: number; focusY?: number; maxSide?: number; type?: 'image/png' | 'image/jpeg'; quality?: number } = {},
): Promise<string> {
  const ratio = parseAspect(aspect)
  if (!ratio) throw new Error('That is not a usable aspect ratio.')
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('This image could not be read.'))
    el.src = dataUrl
  })
  const plan = planCrop(img.naturalWidth, img.naturalHeight, ratio, opts)
  if (!plan) throw new Error('This image has no size to crop.')
  if (!plan.changed) return dataUrl
  const canvas = document.createElement('canvas')
  canvas.width = plan.outWidth
  canvas.height = plan.outHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot crop images.')
  ctx.drawImage(img, plan.crop.x, plan.crop.y, plan.crop.width, plan.crop.height, 0, 0, plan.outWidth, plan.outHeight)
  return canvas.toDataURL(opts.type ?? 'image/png', opts.quality)
}
