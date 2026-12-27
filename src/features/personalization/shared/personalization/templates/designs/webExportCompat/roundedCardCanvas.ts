/**
 * Pure helpers for the export-only canvas path of scaling, rounded, clipped cards (`MasonryCardsCanvasExport.tsx`, slice final25).
 *
 * Two measured causes (docs/remotion-upgrade/slice-final23.md, final25):
 *  1. a browser snaps the box of a TRANSFORMED element in its local space (`left = round(left)`, `right = round(left + width)`, same for y)
 *     and resolves `transform-origin` against the snapped box; the web renderer uses the unsnapped box (0.27 px off along every card edge);
 *  2. the renderer draws `border-radius` and `overflow: hidden` with `ctx.clip()`, which is NOT anti-aliased in an OffscreenCanvas, so a card
 *     whose edge is not on a whole pixel gets a hard edge instead of the browser's partial row.
 * Here each card is drawn on one canvas: snapped box, scale about the snapped centre, content masked by an anti-aliased `fill()` of the rounded
 * rectangle (`destination-in`), composited 1:1 at whole pixels with the card's opacity.
 */

export interface LayoutBox {
  left: number
  top: number
  width: number
  height: number
}

/** Chromium's pixel snapping of a layout box (PixelSnappedIntRect): the origin is rounded and the size is `round(origin + size) - round(origin)`. */
export function snapBox(box: LayoutBox): LayoutBox {
  const left = Math.round(box.left)
  const top = Math.round(box.top)
  return { left, top, width: Math.round(box.left + box.width) - left, height: Math.round(box.top + box.height) - top }
}

export interface CardPlacement {
  /** Snapped box in the design canvas's space (css px). */
  box: LayoutBox
  /** Transform origin (centre of the snapped box). */
  cx: number
  cy: number
  scale: number
}

/** Where the card is painted: the snapped box scaled about its centre. */
export function cardPlacement(layout: LayoutBox, scale: number): CardPlacement {
  const box = snapBox(layout)
  return { box, cx: box.left + box.width / 2, cy: box.top + box.height / 2, scale }
}

/** The painted rectangle (after the scale) of a placement. */
export function paintedRect(p: CardPlacement): LayoutBox {
  const w = p.box.width * p.scale
  const h = p.box.height * p.scale
  return { left: p.cx - w / 2, top: p.cy - h / 2, width: w, height: h }
}

export interface PixelBounds {
  x: number
  y: number
  w: number
  h: number
}

/** Whole-pixel bounds of the painted card plus `margin`, clipped to the canvas; null when nothing is visible. */
export function layerBounds(p: CardPlacement, margin: number, canvas: { width: number; height: number }): PixelBounds | null {
  const r = paintedRect(p)
  const x0 = Math.max(0, Math.floor(r.left) - margin)
  const y0 = Math.max(0, Math.floor(r.top) - margin)
  const x1 = Math.min(canvas.width, Math.ceil(r.left + r.width) + margin)
  const y1 = Math.min(canvas.height, Math.ceil(r.top + r.height) + margin)
  if (x1 <= x0 || y1 <= y0) return null
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** First numeric radius of a computed `border-radius` ("14px", "999px", "10px 20px"); the largest value is used for a uniform rounded rectangle. */
export function parseRadius(value: string): number {
  const nums = (value || '').match(/-?\d*\.?\d+(?=px)/g)?.map(parseFloat) ?? []
  return nums.length ? Math.max(0, ...nums) : 0
}

/** A radius that cannot exceed half the shorter side (CSS scales an over-large radius down). */
export function clampRadius(radius: number, w: number, h: number): number {
  return Math.max(0, Math.min(radius, w / 2, h / 2))
}

export interface FitRect {
  /** source rectangle in image pixels */
  sx: number
  sy: number
  sw: number
  sh: number
  /** destination rectangle in the element's own box */
  dx: number
  dy: number
  dw: number
  dh: number
}

/** `object-fit` of an image of natural size (iw, ih) in a box (w, h), `object-position: 50% 50%`. */
export function objectFitRect(fit: string, iw: number, ih: number, w: number, h: number): FitRect | null {
  if (!(iw > 0) || !(ih > 0) || !(w > 0) || !(h > 0)) return null
  if (fit === 'fill' || fit === '') return { sx: 0, sy: 0, sw: iw, sh: ih, dx: 0, dy: 0, dw: w, dh: h }
  if (fit === 'cover') {
    const k = Math.max(w / iw, h / ih)
    const sw = w / k
    const sh = h / k
    return { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh, dx: 0, dy: 0, dw: w, dh: h }
  }
  if (fit === 'contain') {
    const k = Math.min(w / iw, h / ih)
    const dw = iw * k
    const dh = ih * k
    return { sx: 0, sy: 0, sw: iw, sh: ih, dx: (w - dw) / 2, dy: (h - dh) / 2, dw, dh }
  }
  return null
}

/** CSS properties the canvas painter does not reproduce: a card using one of them keeps the DOM path. */
export function paintableStyle(cs: { filter: string; transform: string; boxShadow: string; clipPath: string; backgroundImage: string; borderTopWidth: string; mixBlendMode: string; textDecorationLine: string }): boolean {
  if (cs.filter && cs.filter !== 'none') return false
  if (cs.transform && cs.transform !== 'none') return false
  if (cs.boxShadow && cs.boxShadow !== 'none') return false
  if (cs.clipPath && cs.clipPath !== 'none') return false
  if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') return false
  if (cs.textDecorationLine && cs.textDecorationLine !== 'none') return false
  if (parseFloat(cs.borderTopWidth) > 0) return false
  if (cs.backgroundImage && cs.backgroundImage !== 'none' && !/^linear-gradient\(/i.test(cs.backgroundImage)) return false
  return true
}
