/**
 * Browser image optimiser: re-encodes through a canvas to the size / format / quality the report recommends.
 * A canvas re-encode drops every metadata block (EXIF, GPS, XMP) and bakes in the EXIF rotation, which is what we
 * want before publishing. The result reports MEASURED bytes (not the report's estimate) and a before/after sheet.
 */
import { MIME, type ImageReport, type Recommendation } from './imageReport'

export interface OptimizePlan { width: number; height: number; format: 'jpeg' | 'webp' | 'png'; quality: number; /** Fill colour under transparency when the target has no alpha. */ background?: string }

export interface OptimizeResult {
  blob: Blob
  width: number
  height: number
  format: OptimizePlan['format']
  bytesBefore: number
  bytesAfter: number
  /** Measured: positive when the new file is smaller. */
  savedPct: number
  /** True when the re-encode came out larger and the original should be kept. */
  largerThanOriginal: boolean
  metadataStripped: true
}

export function planFromRecommendation(rec: Recommendation, overrides: Partial<OptimizePlan> = {}): OptimizePlan {
  return { width: rec.targetWidth, height: rec.targetHeight, format: rec.targetFormat, quality: rec.quality, ...overrides }
}

export function planFromReport(report: ImageReport, overrides: Partial<OptimizePlan> = {}): OptimizePlan {
  return planFromRecommendation(report.recommendation, overrides)
}

export function clampPlan(p: OptimizePlan): OptimizePlan {
  return { ...p, width: Math.max(1, Math.round(p.width)), height: Math.max(1, Math.round(p.height)), quality: Math.min(1, Math.max(0.3, p.quality)) }
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas
const makeCanvas = (w: number, h: number): AnyCanvas => typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h })
const canvasToBlob = (c: AnyCanvas, type: string, quality: number): Promise<Blob> =>
  'convertToBlob' in c
    ? c.convertToBlob({ type, quality })
    : new Promise((res, rej) => (c as HTMLCanvasElement).toBlob((b) => (b ? res(b) : rej(new Error('Could not encode the image'))), type, quality))

/** Decodes with EXIF orientation applied (the browser default), so the canvas pixels are upright. */
export async function decodeUpright(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob, { imageOrientation: 'from-image' })
}

export async function optimizeImage(file: Blob, rawPlan: OptimizePlan): Promise<OptimizeResult> {
  const plan = clampPlan(rawPlan)
  const bmp = await decodeUpright(file)
  try {
    const canvas = makeCanvas(plan.width, plan.height)
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
    if (plan.format === 'jpeg') { ctx.fillStyle = plan.background ?? '#ffffff'; ctx.fillRect(0, 0, plan.width, plan.height) }
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bmp, 0, 0, plan.width, plan.height)
    const blob = await canvasToBlob(canvas, MIME[plan.format], plan.quality)
    // A browser that cannot encode webp silently returns png: report what we actually got.
    const got = (Object.keys(MIME) as (keyof typeof MIME)[]).find((k) => MIME[k] === blob.type)
    const format = (got === 'jpeg' || got === 'webp' || got === 'png' ? got : plan.format)
    const before = file.size, after = blob.size
    return { blob, width: plan.width, height: plan.height, format, bytesBefore: before, bytesAfter: after, savedPct: Math.round((1 - after / Math.max(1, before)) * 1000) / 10, largerThanOriginal: after >= before, metadataStripped: true }
  } finally {
    bmp.close?.()
  }
}

const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`)

/** Side-by-side PNG of the original and the optimised copy with measured sizes (labelled as measured). */
export async function renderBeforeAfterSheet(before: Blob, after: Blob, result: Pick<OptimizeResult, 'bytesBefore' | 'bytesAfter' | 'savedPct' | 'width' | 'height' | 'format'>, accent = '#22d3ee'): Promise<Blob> {
  const [a, b] = await Promise.all([decodeUpright(before), decodeUpright(after)])
  try {
    const cell = 640, pad = 32, head = 76, foot = 70
    const fit = (img: ImageBitmap) => { const k = Math.min(cell / img.width, cell / img.height); return { w: Math.round(img.width * k), h: Math.round(img.height * k) } }
    const fa = fit(a), fb = fit(b)
    const H = head + Math.max(fa.h, fb.h) + foot
    const W = pad * 3 + cell * 2
    const c = makeCanvas(W, H)
    const g = c.getContext('2d') as CanvasRenderingContext2D
    g.fillStyle = '#0b0f14'; g.fillRect(0, 0, W, H)
    g.font = '600 26px system-ui, sans-serif'; g.textBaseline = 'alphabetic'
    g.fillStyle = '#9ca3af'; g.fillText('BEFORE', pad, 48)
    g.fillStyle = accent; g.fillText('AFTER', pad * 2 + cell, 48)
    g.drawImage(a, pad + (cell - fa.w) / 2, head, fa.w, fa.h)
    g.drawImage(b, pad * 2 + cell + (cell - fb.w) / 2, head, fb.w, fb.h)
    g.font = '22px system-ui, sans-serif'
    g.fillStyle = '#e5e7eb'
    g.fillText(`${a.width} x ${a.height}px, ${kb(result.bytesBefore)}`, pad, H - 30)
    g.fillText(`${result.width} x ${result.height}px ${result.format.toUpperCase()}, ${kb(result.bytesAfter)}`, pad * 2 + cell, H - 30)
    g.fillStyle = '#9ca3af'; g.font = '16px system-ui, sans-serif'
    g.fillText(`Measured: ${result.savedPct >= 0 ? result.savedPct + '% smaller' : Math.abs(result.savedPct) + '% larger'}. Location and camera metadata removed from the after copy.`, pad, H - 8)
    return canvasToBlob(c, 'image/png', 1)
  } finally {
    a.close?.(); b.close?.()
  }
}

/** JSON-able before/after record for the report export (facts measured, recommendation labelled estimate). */
export function beforeAfterRecord(report: ImageReport, result: OptimizeResult) {
  return {
    file: report.facts.name,
    before: { format: report.facts.format, width: report.displayWidth, height: report.displayHeight, bytes: result.bytesBefore, exif: report.facts.exif },
    after: { format: result.format, width: result.width, height: result.height, bytes: result.bytesAfter, metadataStripped: true },
    measured: { savedPct: result.savedPct, largerThanOriginal: result.largerThanOriginal },
    estimated: { bytes: report.recommendation.estimatedBytes, savedPct: report.recommendation.estimatedSavingsPct },
    notes: report.notes,
  }
}
