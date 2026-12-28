/**
 * Pure helpers for the card kinds the masonry canvas path paints besides plain backgrounds and pictures (slice final33): borders, outer box-shadows,
 * `url()` backgrounds and CSS filters. `MasonryCardsCanvasExport.tsx` calls them with computed styles; each returns null (or a reason string) for
 * anything it cannot reproduce, and the card then keeps the DOM path, as before.
 */
import { splitTopLevel } from './shatterCanvas'
import { clipPathSupported } from './clipPathCanvas'

export interface LengthBox {
  top: number
  right: number
  bottom: number
  left: number
}

export interface BorderSpec {
  widths: LengthBox
  color: string
  /** set for a uniform dashed / dotted border (all four sides drawn, one width, one colour); absent = solid (slice final38) */
  dash?: 'dashed' | 'dotted'
}

/** Computed border of an element: every non-zero side solid and of one colour (a mixed one is not painted here); null = no border; 'unsupported' otherwise. */
export function parseBorder(cs: {
  borderTopWidth: string; borderRightWidth: string; borderBottomWidth: string; borderLeftWidth: string
  borderTopStyle: string; borderRightStyle: string; borderBottomStyle: string; borderLeftStyle: string
  borderTopColor: string; borderRightColor: string; borderBottomColor: string; borderLeftColor: string
  borderImageSource?: string
}): BorderSpec | null | 'unsupported' {
  const w = { top: parseFloat(cs.borderTopWidth) || 0, right: parseFloat(cs.borderRightWidth) || 0, bottom: parseFloat(cs.borderBottomWidth) || 0, left: parseFloat(cs.borderLeftWidth) || 0 }
  const styles = [cs.borderTopStyle, cs.borderRightStyle, cs.borderBottomStyle, cs.borderLeftStyle]
  const colors = [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor]
  const widths = [w.top, w.right, w.bottom, w.left]
  // a side only counts when it is drawn (non-zero width, a style that paints)
  const drawn = widths.map((v, i) => v > 0 && styles[i] !== 'none' && styles[i] !== 'hidden')
  if (!drawn.some(Boolean)) return null
  if (cs.borderImageSource && cs.borderImageSource !== 'none') return 'unsupported'
  const eff = { top: drawn[0] ? w.top : 0, right: drawn[1] ? w.right : 0, bottom: drawn[2] ? w.bottom : 0, left: drawn[3] ? w.left : 0 }
  let color: string | null = null
  let style: string | null = null
  for (let i = 0; i < 4; i++) {
    if (!drawn[i]) continue
    if (styles[i] !== 'solid' && styles[i] !== 'dashed' && styles[i] !== 'dotted') return 'unsupported'
    if (style === null) style = styles[i]
    else if (styles[i] !== style) return 'unsupported'
    if (color === null) color = colors[i]
    else if (colors[i] !== color) return 'unsupported'
  }
  if (color === null) return null
  if (style === 'dashed' || style === 'dotted') {
    // Blink strokes a dashed / dotted border as one pattern: only a box with the same width on all four sides is reproduced (`dashedBorderCanvas.ts`)
    if (!drawn.every(Boolean) || !(w.top === w.right && w.right === w.bottom && w.bottom === w.left)) return 'unsupported'
    return { widths: eff, color, dash: style }
  }
  return { widths: eff, color }
}

export interface BoxShadowSpec {
  inset: boolean
  x: number
  y: number
  blur: number
  spread: number
  color: string
}

/** A computed `box-shadow` list ("rgba(0, 0, 0, 0.5) 0px 8px 20px 2px, ..."); null when it cannot be parsed. `none` gives []. */
export function parseBoxShadows(value: string | null | undefined): BoxShadowSpec[] | null {
  if (!value || value === 'none') return []
  const out: BoxShadowSpec[] = []
  for (const part of splitTopLevel(value)) {
    const inset = /\binset\b/.test(part)
    const rest = part.replace(/\binset\b/, ' ')
    const color = /(rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8})/i.exec(rest)?.[1]
    const nums = (color ? rest.replace(color, ' ') : rest).match(/-?\d*\.?\d+(?:px)?(?=\s|$)/g)?.map((n) => parseFloat(n)) ?? []
    if (nums.length < 2 || nums.length > 4) return null
    out.push({ inset, x: nums[0], y: nums[1], blur: Math.max(0, nums[2] ?? 0), spread: nums[3] ?? 0, color: color ?? 'rgba(0, 0, 0, 1)' })
  }
  return out
}

/** CSS `blur-radius` B is a Gaussian of sigma B / 2, the same as a canvas `shadowBlur` S (sigma S / 2): the value passes through, scaled to device pixels. */
export function canvasShadowBlur(cssBlur: number, deviceScale: number): number {
  return Math.max(0, cssBlur) * deviceScale
}

/** The rectangle a shadow is cast from: the box grown by the spread, its radius grown with it (never below 0). */
export function shadowShape(box: { left: number; top: number; width: number; height: number }, radius: number, spread: number): { left: number; top: number; width: number; height: number; radius: number } {
  const w = Math.max(0, box.width + 2 * spread)
  const h = Math.max(0, box.height + 2 * spread)
  const r = radius > 0 ? Math.max(0, radius + spread) : 0
  return { left: box.left - spread, top: box.top - spread, width: w, height: h, radius: Math.min(r, w / 2, h / 2) }
}

/** The one `url(...)` layer of a computed `background-image` (not a gradient, not several layers); null otherwise. */
export function parseBackgroundUrl(value: string | null | undefined): string | null {
  if (!value) return null
  // anchored on the whole value (quote-aware: a data: URL may hold parentheses and commas), so several layers do not match
  const m = /^\s*url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^"')\s][^)]*?))\s*\)\s*$/i.exec(value)
  const url = m ? (m[1] ?? m[2] ?? m[3] ?? '').replace(/\\(["'])/g, '$1') : null
  return url ? url : null
}

export interface BgTile {
  /** tile size, css px */
  w: number
  h: number
  /** position of the first tile relative to the positioning area's top-left */
  x: number
  y: number
  repeatX: boolean
  repeatY: boolean
}

const pair = (value: string, n: number): string[] | null => {
  const t = value.trim().split(/\s+/)
  return t.length === n ? t : null
}

/**
 * `background-size` / `-position` / `-repeat` (computed values) of one url layer on a positioning area (aw, ah) for an image (iw, ih).
 * Supports `cover`, `contain`, `auto`, `<px|%>` per axis; positions as `%` or `px`; repeat / no-repeat per axis. Returns null for `space` / `round`
 * and anything unparsed.
 */
export function backgroundTile(size: string, position: string, repeat: string, aw: number, ah: number, iw: number, ih: number): BgTile | null {
  if (!(iw > 0) || !(ih > 0) || !(aw > 0) || !(ah > 0)) return null
  let w: number
  let h: number
  const s = (size || 'auto').trim()
  if (s === 'cover') { const k = Math.max(aw / iw, ah / ih); w = iw * k; h = ih * k }
  else if (s === 'contain') { const k = Math.min(aw / iw, ah / ih); w = iw * k; h = ih * k }
  else {
    const t = s.split(/\s+/)
    const dim = (v: string, whole: number): number | null => (v === 'auto' ? null : /^-?\d*\.?\d+px$/.test(v) ? parseFloat(v) : /^-?\d*\.?\d+%$/.test(v) ? (whole * parseFloat(v)) / 100 : NaN)
    const dw = dim(t[0], aw)
    const dh = t.length > 1 ? dim(t[1], ah) : null
    if ((dw !== null && Number.isNaN(dw)) || (dh !== null && Number.isNaN(dh))) return null
    if (dw === null && dh === null) { w = iw; h = ih }
    else if (dw !== null && dh === null) { w = dw; h = (dw * ih) / iw }
    else if (dw === null && dh !== null) { h = dh; w = (dh * iw) / ih }
    else { w = dw as number; h = dh as number }
  }
  if (!(w > 0) || !(h > 0)) return null
  const pp = pair((position || '0% 0%').replace(/\s+/g, ' '), 2)
  if (!pp) return null
  const at = (v: string, free: number): number | null => (/^-?\d*\.?\d+%$/.test(v) ? (free * parseFloat(v)) / 100 : /^-?\d*\.?\d+px$/.test(v) ? parseFloat(v) : null)
  const x = at(pp[0], aw - w)
  const y = at(pp[1], ah - h)
  if (x === null || y === null) return null
  const r = (repeat || 'repeat').trim().split(/\s+/)
  const ax = (v: string): boolean | null => (v === 'repeat' ? true : v === 'no-repeat' ? false : null)
  const rx = ax(r[0])
  const ry = ax(r.length > 1 ? r[1] : r[0] === 'repeat-x' ? 'no-repeat' : r[0])
  if (r[0] === 'repeat-x') return { w, h, x, y, repeatX: true, repeatY: false }
  if (r[0] === 'repeat-y') return { w, h, x, y, repeatX: false, repeatY: true }
  if (rx === null || ry === null) return null
  return { w, h, x, y, repeatX: rx, repeatY: ry }
}

/** Tile origins along one axis that intersect [0, extent] (the positioning area), at most `limit` of them; null when too many. */
export function tileStarts(pos: number, tile: number, extent: number, repeat: boolean, limit = 400): number[] | null {
  if (!repeat) return [pos]
  const first = pos - Math.ceil(pos / tile) * tile
  const out: number[] = []
  for (let v = first; v < extent; v += tile) {
    out.push(v)
    if (out.length > limit) return null
  }
  return out
}

const FILTER_FUNCS = new Set(['blur', 'brightness', 'contrast', 'drop-shadow', 'grayscale', 'hue-rotate', 'invert', 'opacity', 'saturate', 'sepia'])

/**
 * A computed CSS `filter` as a canvas `ctx.filter` string with every length multiplied by `deviceScale` (a canvas filter works in device pixels of the
 * bitmap, a CSS filter in the element's own px, which the card scale and the stage scale then enlarge). null for `url()` filters and anything unknown.
 */
export function canvasFilter(value: string | null | undefined, deviceScale: number): string | null {
  if (!value || value === 'none') return 'none'
  const fns: string[] = []
  const re = /([a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/gi
  let rest = value
  for (let m = re.exec(value); m; m = re.exec(value)) {
    const name = m[1].toLowerCase()
    if (!FILTER_FUNCS.has(name)) return null
    rest = rest.replace(m[0], '')
    const scaleLen = (s: string) => s.replace(/(-?\d*\.?\d+)px/g, (_, n: string) => `${+(parseFloat(n) * deviceScale).toFixed(4)}px`)
    if (name === 'blur') fns.push(`blur(${scaleLen(m[2])})`)
    else if (name === 'drop-shadow') fns.push(`drop-shadow(${scaleLen(m[2])})`)
    else fns.push(`${name}(${m[2]})`)
  }
  if (rest.trim() !== '' || fns.length === 0) return null
  return fns.join(' ')
}

/** True when the filter changes pixels beyond the element's own painted area (blur, drop-shadow): such a filter on the CARD itself is cut by the mask. */
export function filterBleeds(value: string | null | undefined): boolean {
  return !!value && /(^|\s)(blur|drop-shadow)\(/i.test(value)
}

const BLEND_MODES = new Set(['multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'])

/** A CSS `mix-blend-mode` as the canvas `globalCompositeOperation` of the same name (the formulas are the W3C compositing ones in both); null for `normal` and anything else. */
export function blendOperation(mode: string | null | undefined): GlobalCompositeOperation | null {
  return mode && BLEND_MODES.has(mode) ? (mode as GlobalCompositeOperation) : null
}

/** The layers of a computed `background-image` when every one is a `linear-gradient(...)` (several layers, slice final38); null for anything else (url, radial, conic, repeating). */
export function gradientLayers(value: string | null | undefined): string[] | null {
  if (!value || value === 'none') return null
  const layers = splitTopLevel(value)
  return layers.length > 0 && layers.every((l) => /^linear-gradient\(/i.test(l)) ? layers : null
}

/** One entry of a comma list of a computed background property, cycled over the layers (CSS repeats a short list). */
export function layerValue(list: string | null | undefined, index: number, fallback: string): string {
  const parts = list ? splitTopLevel(list) : []
  return parts.length ? parts[index % parts.length] : fallback
}

/** True when one gradient layer is a single plain tile covering the positioning area (the earlier, whole-box fill applies). */
export function isPlainTile(tile: BgTile, aw: number, ah: number): boolean {
  return Math.abs(tile.w - aw) < 1e-6 && Math.abs(tile.h - ah) < 1e-6 && Math.abs(tile.x) < 1e-6 && Math.abs(tile.y) < 1e-6
}

/** The first computed property of an element the rich canvas painter does not reproduce, or null when it paints everything the element uses. */
export function unpaintableRich(cs: {
  filter: string; transform: string; boxShadow: string; clipPath: string; backgroundImage: string; mixBlendMode: string; textDecorationLine: string
  backgroundClip?: string; backgroundOrigin?: string; backgroundRepeat?: string
  borderTopWidth: string; borderRightWidth: string; borderBottomWidth: string; borderLeftWidth: string
  borderTopStyle: string; borderRightStyle: string; borderBottomStyle: string; borderLeftStyle: string
  borderTopColor: string; borderRightColor: string; borderBottomColor: string; borderLeftColor: string
  borderImageSource?: string
}, isCard: boolean, deviceScale = 1): string | null {
  if (cs.transform && cs.transform !== 'none') return 'transform'
  if (cs.clipPath && cs.clipPath !== 'none' && !clipPathSupported(cs.clipPath)) return 'clip-path'
  // a child blends with what the card has painted so far (the card is its own isolated group); the card's own blend needs the page beneath it
  if (cs.mixBlendMode && cs.mixBlendMode !== 'normal' && (isCard || !blendOperation(cs.mixBlendMode))) return `mix-blend-mode ${cs.mixBlendMode}`
  if (cs.textDecorationLine && cs.textDecorationLine !== 'none') return 'text-decoration'
  const shadows = parseBoxShadows(cs.boxShadow)
  if (!shadows) return 'box-shadow (unparsed)'
  if (shadows.some((s) => s.inset)) return 'box-shadow inset'
  if (cs.filter && cs.filter !== 'none') {
    if (canvasFilter(cs.filter, deviceScale) === null) return `filter ${cs.filter.slice(0, 30)}`
    if (isCard && filterBleeds(cs.filter)) return 'filter blur / drop-shadow on the card itself'
  }
  if (parseBorder(cs) === 'unsupported') return 'border (style / colour)'
  if (cs.backgroundImage && cs.backgroundImage !== 'none' && !gradientLayers(cs.backgroundImage)) {
    if (!parseBackgroundUrl(cs.backgroundImage)) return `background-image ${cs.backgroundImage.slice(0, 30)}`
    if (cs.backgroundClip && cs.backgroundClip !== 'border-box' && cs.backgroundClip !== 'padding-box') return `background-clip ${cs.backgroundClip}`
    if (cs.backgroundOrigin === 'content-box') return 'background-origin content-box'
  }
  return null
}
