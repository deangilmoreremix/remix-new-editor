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

let layoutUnitSnap = true
/** Harness/test hook (slice final50): false = the unquantised rounding of final37 (before). */
export function setLayoutUnitSnapEnabled(value: boolean): void {
  layoutUnitSnap = value
}
/**
 * A browser lays boxes out in 1/64 px units (LayoutUnit), so an edge that is exactly on a half pixel IS on a half pixel, and `round` takes it up. The rects read
 * back from the DOM and divided by the layer scale carry float noise (389.49997 for 389.5), which turned such a tie the wrong way (measured: one card of a
 * bordered 4:5 gallery had its picture one row short, 1135 -> 3496 differing px with the card-space rule).
 */
export function q64(v: number): number {
  return layoutUnitSnap ? Math.round(v * 64) / 64 : v
}

/** Chromium's pixel snapping of a layout box (PixelSnappedIntRect): the origin is rounded and the size is `round(origin + size) - round(origin)`. */
export function snapBox(box: LayoutBox): LayoutBox {
  const left = Math.round(q64(box.left))
  const top = Math.round(q64(box.top))
  return { left, top, width: Math.round(q64(box.left + box.width)) - left, height: Math.round(q64(box.top + box.height)) - top }
}

/**
 * Slice final37: the box a browser paints for a child of a card whose transform is not the identity. The card's origin (`card`, its layout origin in the
 * stage) is rounded; the child's offset from it and the offset plus size are rounded in the card's own space: `left = round(card.left) + round(rel)`,
 * `width = round(rel + width) - round(rel)`. (A child of an identity-transform card is snapped in the stage: `snapBox`.)
 */
export function snapChildInCard(child: LayoutBox, card: { left: number; top: number }): LayoutBox {
  const relLeft = q64(child.left - card.left)
  const relTop = q64(child.top - card.top)
  const rl = Math.round(relLeft)
  const rt = Math.round(relTop)
  return { left: Math.round(q64(card.left)) + rl, top: Math.round(q64(card.top)) + rt, width: Math.round(q64(relLeft + child.width)) - rl, height: Math.round(q64(relTop + child.height)) - rt }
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

export interface ObjectPosition {
  /** `%` of the free space or `px` offset, per axis */
  x: { value: number; unit: '%' | 'px' }
  y: { value: number; unit: '%' | 'px' }
}

/** A computed `object-position` ("50% 50%", "10px 20%", "0px 0px"); null when it uses anything else. */
export function parseObjectPosition(value: string | null | undefined): ObjectPosition | null {
  if (!value) return { x: { value: 50, unit: '%' }, y: { value: 50, unit: '%' } }
  const parts = value.trim().split(/\s+/)
  if (parts.length !== 2) return null
  const one = (v: string): { value: number; unit: '%' | 'px' } | null => {
    const m = /^(-?\d*\.?\d+)(%|px)$/.exec(v)
    return m ? { value: parseFloat(m[1]), unit: m[2] as '%' | 'px' } : null
  }
  const x = one(parts[0])
  const y = one(parts[1])
  return x && y ? { x, y } : null
}

const place = (free: number, p: { value: number; unit: '%' | 'px' }) => (p.unit === '%' ? (free * p.value) / 100 : p.value)

/**
 * `object-fit` of an image of natural size (iw, ih) in a box (w, h) with an `object-position` (default 50% 50%). `none` draws the natural size,
 * `scale-down` the smaller of `none` and `contain`; `cover` crops the source, the others place the destination rectangle.
 */
export function objectFitRect(fit: string, iw: number, ih: number, w: number, h: number, position: ObjectPosition = { x: { value: 50, unit: '%' }, y: { value: 50, unit: '%' } }): FitRect | null {
  if (!(iw > 0) || !(ih > 0) || !(w > 0) || !(h > 0)) return null
  if (fit === 'fill' || fit === '') return { sx: 0, sy: 0, sw: iw, sh: ih, dx: 0, dy: 0, dw: w, dh: h }
  if (fit === 'cover') {
    const k = Math.max(w / iw, h / ih)
    const sw = w / k
    const sh = h / k
    // `%` positions the crop window in the source; a `px` position on a cropped axis is not drawn here
    if (position.x.unit !== '%' || position.y.unit !== '%') return null
    return { sx: (iw - sw) * (position.x.value / 100), sy: (ih - sh) * (position.y.value / 100), sw, sh, dx: 0, dy: 0, dw: w, dh: h }
  }
  let k: number
  if (fit === 'contain') k = Math.min(w / iw, h / ih)
  else if (fit === 'none') k = 1
  else if (fit === 'scale-down') k = Math.min(1, w / iw, h / ih)
  else return null
  const dw = iw * k
  const dh = ih * k
  return { sx: 0, sy: 0, sw: iw, sh: ih, dx: place(w - dw, position.x), dy: place(h - dh, position.y), dw, dh }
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

/** The first property of `cs` the canvas painter does not reproduce (for the harness / diagnostics), or 'none'. */
export function unpaintableProp(cs: Parameters<typeof paintableStyle>[0]): string {
  if (cs.filter && cs.filter !== 'none') return `filter ${cs.filter.slice(0, 30)}`
  if (cs.transform && cs.transform !== 'none') return 'transform'
  if (cs.boxShadow && cs.boxShadow !== 'none') return 'box-shadow'
  if (cs.clipPath && cs.clipPath !== 'none') return 'clip-path'
  if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') return `mix-blend-mode ${cs.mixBlendMode}`
  if (cs.textDecorationLine && cs.textDecorationLine !== 'none') return 'text-decoration'
  if (parseFloat(cs.borderTopWidth) > 0) return 'border'
  if (cs.backgroundImage && cs.backgroundImage !== 'none' && !/^linear-gradient\(/i.test(cs.backgroundImage)) return `background-image ${cs.backgroundImage.slice(0, 30)}`
  return 'none'
}
