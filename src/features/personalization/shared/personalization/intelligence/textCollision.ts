/**
 * B9: overlays that cover text that is already IN a picture (a menu, a sign, a price board). Uses the text positions OCR found
 * and the layer geometry the composition uses. Pure. OCR can misread or miss text, so this is a "check", not a guarantee.
 */
import type { PreviewLayer } from '../preview/types'
import type { QualityIssue } from '../preview/placement/types'
import { layerBoxMetrics } from '../guided/overlayGeometry'
import type { OcrEntry, } from './ocrStore'
import type { Rect } from './subjectTrack'

export type Fit = 'cover' | 'contain'
const IMAGE_KINDS: ReadonlySet<string> = new Set(['logo', 'productImage', 'serviceImage'])
const COVERING_KINDS: ReadonlySet<string> = new Set(['businessName', 'headline', 'tagline', 'offer', 'cta', 'logo', 'productImage', 'serviceImage'])
const NAME: Record<string, string> = { businessName: 'Business name', headline: 'Headline', tagline: 'Tagline', offer: 'Offer', cta: 'Call to action', logo: 'Logo', productImage: 'Product image', serviceImage: 'Service image' }
/** Share of a text line that must be hidden before it counts (a few pixels of overlap is not covering it). */
export const COVER_RATIO = 0.25

/** Where the picture's pixels land inside its (square) layer box, as the composition draws it. All in box fractions 0..1. */
export function imageContentRect(imgW: number, imgH: number, fit: Fit): Rect {
  if (!(imgW > 0 && imgH > 0)) return { x: 0, y: 0, w: 1, h: 1 }
  const ar = imgW / imgH
  if (fit === 'contain') return ar >= 1 ? { x: 0, y: (1 - 1 / ar) / 2, w: 1, h: 1 / ar } : { x: (1 - ar) / 2, y: 0, w: ar, h: 1 }
  // cover: the picture is scaled to fill the box, so the part that overflows is cropped away (rect > 1 on the long side)
  return ar >= 1 ? { x: (1 - ar) / 2, y: 0, w: ar, h: 1 } : { x: 0, y: (1 - 1 / ar) / 2, w: 1, h: 1 / ar }
}

/** The OCR text lines of one picture, mapped into composition fractions given where that picture's layer box is. */
export function textRegionsInComposition(entry: OcrEntry, layerBox: Rect, fit: Fit): { text: string; rect: Rect }[] {
  const c = imageContentRect(entry.size.w, entry.size.h, fit)
  const out: { text: string; rect: Rect }[] = []
  for (const l of entry.lines) {
    if (!l.box) continue
    const r = { x: layerBox.x + (c.x + l.box.x * c.w) * layerBox.w, y: layerBox.y + (c.y + l.box.y * c.h) * layerBox.h, w: l.box.w * c.w * layerBox.w, h: l.box.h * c.h * layerBox.h }
    // Cropped away by a cover fit: nothing of it is visible, so nothing to protect.
    const vis = { x: Math.max(r.x, layerBox.x), y: Math.max(r.y, layerBox.y), x2: Math.min(r.x + r.w, layerBox.x + layerBox.w), y2: Math.min(r.y + r.h, layerBox.y + layerBox.h) }
    if (vis.x2 - vis.x < r.w * 0.5 || vis.y2 - vis.y < r.h * 0.5) continue
    out.push({ text: l.text, rect: { x: vis.x, y: vis.y, w: vis.x2 - vis.x, h: vis.y2 - vis.y } })
  }
  return out
}

const inter = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
const timesOverlap = (a: PreviewLayer, b: PreviewLayer, total: number) => Math.max(a.startFrame, b.startFrame) < Math.min(a.endFrame ?? total, b.endFrame ?? total)

export interface CollisionGeo { width: number; height: number; durationInFrames: number }
type Source = { entries: ReadonlyMap<string, OcrEntry>; fitOf?: (l: PreviewLayer) => Fit }

const boxOf = (l: PreviewLayer, g: CollisionGeo): Rect => { const m = layerBoxMetrics(l, g.width, g.height, l.text); return { x: (m.inkLeftPx ?? m.leftPx) / g.width, y: m.topPx / g.height, w: (m.inkWidthPx ?? m.widthPx) / g.width, h: m.heightPx / g.height } }

/** Other overlays that hide text inside a picture: which overlay, which picture, which words. */
export function textCollisionIssues(layers: PreviewLayer[], src: Source, g: CollisionGeo): (QualityIssue & { regions: Rect[] })[] {
  const issues: (QualityIssue & { regions: Rect[] })[] = []
  const visible = layers.filter((l) => l.visible)
  for (const img of visible) {
    if (!IMAGE_KINDS.has(img.kind) || !img.imageUrl) continue
    const entry = src.entries.get(img.imageUrl)
    if (!entry || !entry.lines.length) continue
    const regions = textRegionsInComposition(entry, boxOf(img, g), src.fitOf?.(img) ?? 'contain')
    if (!regions.length) continue
    for (const over of visible) {
      if (over.id === img.id || !COVERING_KINDS.has(over.kind) || !timesOverlap(img, over, g.durationInFrames)) continue
      const ob = boxOf(over, g)
      const hit = regions.filter((r) => inter(ob, r.rect) / Math.max(1e-9, r.rect.w * r.rect.h) > COVER_RATIO)
      if (!hit.length) continue
      const words = hit.map((h) => `“${h.text.length > 24 ? `${h.text.slice(0, 22)}…` : h.text}”`).slice(0, 2).join(', ')
      issues.push({
        code: 'overlay-collision', severity: 'adjust', layerId: over.id, tStart: Math.max(img.startFrame, over.startFrame) / 30, fixable: false, source: 'ocr', regions: hit.map((h) => h.rect),
        message: `${NAME[over.kind] ?? over.kind} covers text in the ${(NAME[img.kind] ?? img.kind).toLowerCase()} (${words}). Move it, or put a solid backing behind it so both stay readable.`,
      })
    }
  }
  return issues
}

/** The static move that takes an overlay clear of the given text regions (smallest shift that stays in the safe area), or null. */
export function clearTextShift(box: Rect, regions: Rect[], margin = 0.012, safe = 0.02): { dx: number; dy: number } | null {
  let cur = { dx: 0, dy: 0 }
  for (let pass = 0; pass < regions.length + 1; pass++) {
    const moved = { x: box.x + cur.dx, y: box.y + cur.dy, w: box.w, h: box.h }
    const bad = regions.find((r) => inter(moved, { x: r.x - margin, y: r.y - margin, w: r.w + 2 * margin, h: r.h + 2 * margin }) > 0)
    if (!bad) return cur.dx === 0 && cur.dy === 0 ? null : cur
    const b = { x: bad.x - margin, y: bad.y - margin, w: bad.w + 2 * margin, h: bad.h + 2 * margin }
    const options = [
      { dx: b.x - (moved.x + moved.w), dy: 0 }, { dx: b.x + b.w - moved.x, dy: 0 }, { dx: 0, dy: b.y - (moved.y + moved.h) }, { dx: 0, dy: b.y + b.h - moved.y },
    ].filter((o) => moved.x + o.dx >= Math.min(safe, moved.x) - 1e-6 && moved.x + moved.w + o.dx <= Math.max(1 - safe, moved.x + moved.w) + 1e-6 && moved.y + o.dy >= Math.min(safe, moved.y) - 1e-6 && moved.y + moved.h + o.dy <= Math.max(1 - safe, moved.y + moved.h) + 1e-6)
    if (!options.length) return null
    const best = options.sort((a, c) => Math.hypot(a.dx, a.dy) - Math.hypot(c.dx, c.dy))[0]!
    cur = { dx: cur.dx + best.dx, dy: cur.dy + best.dy }
  }
  return null
}
