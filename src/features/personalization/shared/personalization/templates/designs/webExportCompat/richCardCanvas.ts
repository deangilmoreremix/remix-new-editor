/**
 * Pure helpers for the card kinds the masonry canvas path paints besides plain backgrounds and pictures (slice final33): borders, outer box-shadows,
 * `url()` backgrounds and CSS filters. `MasonryCardsCanvasExport.tsx` calls them with computed styles; each returns null (or a reason string) for
 * anything it cannot reproduce, and the card then keeps the DOM path, as before.
 */
import { splitTopLevel } from './shatterCanvas'

export interface LengthBox {
  top: number
  right: number
  bottom: number
  left: number
}

export interface BorderSpec {
  widths: LengthBox
  color: string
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
  for (let i = 0; i < 4; i++) {
    if (!drawn[i]) continue
    if (styles[i] !== 'solid') return 'unsupported'
    if (color === null) color = colors[i]
    else if (colors[i] !== color) return 'unsupported'
  }
  return color === null ? null : { widths: eff, color }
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

/** The fractions a computed `background-position` ("20% 80%") stands for; null for a px offset or anything unparsed. */
export function positionFractions(position: string): [number, number] | null {
  const t = (position || '').trim().split(/\s+/)
  if (t.length !== 2 || !t.every((v) => /^-?\d*\.?\d+%$/.test(v))) return null
  return [parseFloat(t[0]) / 100, parseFloat(t[1]) / 100]
}

/**
 * Slice final39: where a browser puts ONE background tile (no-repeat), measured against Chromium's own render of fractional boxes (standalone page,
 * `harness/q39-*.mjs`, 480x360 checker and a ramp picture). `tile` is the tile sized from the snapped positioning area (as `backgroundTile` computes it); the
 * result is the tile rounded to whole pixels and placed at `round(area.left + (area.width - tileW) * fraction)`, the free space taken from the UNSNAPPED area
 * (`fl`). `snap` rounds a coordinate in the space the box is snapped in. 0 differing pixels for `contain` whenever the snapped size is not larger than the
 * layout size; when a box edge rounds UP (e.g. 200.6 -> 201) Chromium's tile sits about half a pixel off this rule (638 of 20000 pixels; not reproduced).
 */
export function blinkSingleTile(tile: BgTile, frac: [number, number], fl: { left: number; top: number; width: number; height: number }, snap: (axis: 0 | 1, v: number) => number): { x: number; y: number; w: number; h: number } {
  const w = Math.round(tile.w)
  const h = Math.round(tile.h)
  return { x: snap(0, fl.left + (fl.width - w) * frac[0]), y: snap(1, fl.top + (fl.height - h) * frac[1]), w, h }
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

/** Canvas `globalCompositeOperation` for a CSS `mix-blend-mode` (the separable and non-separable modes share their names); null for `normal` / unknown. */
const BLEND_MODES = new Set(['multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'plus-lighter'])
export function canvasBlendOperation(mode: string | null | undefined): string | null {
  return mode && BLEND_MODES.has(mode) ? mode : null
}

export type ClipShape =
  | { kind: 'polygon'; points: Array<[number, number]>; evenodd: boolean }
  | { kind: 'inset'; left: number; top: number; width: number; height: number; radii: number[] }
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }

/** A CSS length / percentage in px along an axis of length `whole` (or `NaN`). */
function lenPx(token: string, whole: number): number {
  const t = token.trim()
  if (/^-?\d*\.?\d+(?:e-?\d+)?px$/i.test(t)) return parseFloat(t)
  if (/^-?\d*\.?\d+%$/.test(t)) return (whole * parseFloat(t)) / 100
  if (/^-?0$/.test(t)) return 0
  return NaN
}

/** `inset()` 1 to 4 offsets expanded to top / right / bottom / left. */
function expandSides(parts: string[]): [string, string, string, string] | null {
  if (parts.length === 1) return [parts[0], parts[0], parts[0], parts[0]]
  if (parts.length === 2) return [parts[0], parts[1], parts[0], parts[1]]
  if (parts.length === 3) return [parts[0], parts[1], parts[2], parts[1]]
  if (parts.length === 4) return [parts[0], parts[1], parts[2], parts[3]]
  return null
}

/**
 * A computed `clip-path` basic shape (`polygon`, `inset` with optional `round`, `circle`, `ellipse`) resolved against the border box (w x h css px).
 * An optional reference box keyword is accepted only when it is `border-box` (the default); everything else (`path()`, `url()`, `margin-box`, a shape
 * the parser does not know) returns null and the caller keeps the DOM path.
 */
export function parseClipPath(value: string | null | undefined, w: number, h: number): ClipShape | null {
  if (!value) return null
  let v = value.trim().replace(/\s+/g, ' ')
  if (v === 'none') return null
  v = v.replace(/\s+border-box$/, '').replace(/^border-box\s+/, '')
  const m = /^([a-z-]+)\((.*)\)$/i.exec(v)
  if (!m) return null
  const fn = m[1].toLowerCase()
  const body = m[2].trim()
  if (fn === 'polygon') {
    const parts = splitTopLevel(body)
    let evenodd = false
    if (/^(nonzero|evenodd)$/i.test(parts[0].trim())) { evenodd = parts[0].trim().toLowerCase() === 'evenodd'; parts.shift() }
    const points: Array<[number, number]> = []
    for (const p of parts) {
      const xy = p.trim().split(' ')
      if (xy.length !== 2) return null
      const x = lenPx(xy[0], w)
      const y = lenPx(xy[1], h)
      if (Number.isNaN(x) || Number.isNaN(y)) return null
      points.push([x, y])
    }
    return points.length >= 3 ? { kind: 'polygon', points, evenodd } : null
  }
  if (fn === 'inset') {
    const [offs, rad] = body.split(/\sround\s/)
    const sides = expandSides(offs.trim().split(' '))
    if (!sides) return null
    const t = lenPx(sides[0], h)
    const r = lenPx(sides[1], w)
    const b = lenPx(sides[2], h)
    const l = lenPx(sides[3], w)
    if ([t, r, b, l].some(Number.isNaN)) return null
    const width = w - l - r
    const height = h - t - b
    if (!(width > 0) || !(height > 0)) return null
    let radii = [0, 0, 0, 0]
    if (rad !== undefined) {
      if (rad.includes('/')) return null
      const rs = expandSides(rad.trim().split(' '))
      if (!rs) return null
      radii = [lenPx(rs[0], w), lenPx(rs[1], w), lenPx(rs[2], w), lenPx(rs[3], w)]
      if (radii.some(Number.isNaN)) return null
    }
    return { kind: 'inset', left: l, top: t, width, height, radii }
  }
  if (fn === 'circle' || fn === 'ellipse') {
    const [shape, at] = body.split(/(?:^|\s)at\s/)
    const toks = shape.trim() === '' ? [] : shape.trim().split(' ')
    const pos = (at ?? '50% 50%').trim().split(' ')
    if (pos.length !== 2) return null
    const kw = (t: string, whole: number): number => (t === 'center' ? whole / 2 : t === 'left' || t === 'top' ? 0 : t === 'right' || t === 'bottom' ? whole : lenPx(t, whole))
    const cx = kw(pos[0], w)
    const cy = kw(pos[1], h)
    if (Number.isNaN(cx) || Number.isNaN(cy)) return null
    const side = (c: number, whole: number, k: string): number | null => (k === 'closest-side' ? Math.min(c, whole - c) : k === 'farthest-side' ? Math.max(c, whole - c) : null)
    if (fn === 'circle') {
      if (toks.length > 1) return null
      const t = toks[0] ?? 'closest-side'
      let r: number | null = null
      if (t === 'closest-side') r = Math.min(cx, w - cx, cy, h - cy)
      else if (t === 'farthest-side') r = Math.max(cx, w - cx, cy, h - cy)
      else r = lenPx(t, Math.sqrt((w * w + h * h) / 2))
      if (r === null || !(r >= 0) || Number.isNaN(r)) return null
      return { kind: 'ellipse', cx, cy, rx: r, ry: r }
    }
    if (toks.length !== 0 && toks.length !== 2) return null
    const t0 = toks[0] ?? 'closest-side'
    const t1 = toks[1] ?? 'closest-side'
    const rx = side(cx, w, t0) ?? lenPx(t0, w)
    const ry = side(cy, h, t1) ?? lenPx(t1, h)
    if (!(rx >= 0) || !(ry >= 0)) return null
    return { kind: 'ellipse', cx, cy, rx, ry }
  }
  return null
}

/** Resolved background layers of a computed style (`background-image` and its companions are comma lists that cycle). */
export interface BgLayerSpec {
  image: string
  size: string
  position: string
  repeat: string
}

/** Splits the comma lists of an element's computed background into layers, topmost first; companions shorter than the image list cycle (CSS rule). */
export function backgroundLayers(cs: { backgroundImage: string; backgroundSize?: string; backgroundPosition?: string; backgroundRepeat?: string }): BgLayerSpec[] {
  const images = splitTopLevel(cs.backgroundImage || 'none').map((s) => s.trim()).filter((s) => s !== '')
  const list = (v: string | undefined, d: string): string[] => { const t = splitTopLevel(v || d).map((s) => s.trim()).filter((s) => s !== ''); return t.length ? t : [d] }
  const sizes = list(cs.backgroundSize, 'auto')
  const positions = list(cs.backgroundPosition, '0% 0%')
  const repeats = list(cs.backgroundRepeat, 'repeat')
  return images.map((image, i) => ({ image, size: sizes[i % sizes.length], position: positions[i % positions.length], repeat: repeats[i % repeats.length] })).filter((l) => l.image !== 'none')
}

/** Whether a gradient layer is the plain "fills the whole positioning area" kind the canvas path draws (no tile size / offset / repeat). */
export function plainGradientLayer(l: BgLayerSpec): boolean {
  return /^linear-gradient\(/i.test(l.image) && /^(auto|auto auto|100% 100%)$/.test(l.size.trim()) && /^(0% 0%|0px 0px|left top)$/.test(l.position.trim())
}

/** Inset shadow geometry: the clip is the padding box; the "hole" is the padding box moved by the offset and shrunk by the spread. */
export function insetShadowHole(pad: { left: number; top: number; width: number; height: number }, radius: number, spread: number): { left: number; top: number; width: number; height: number; radius: number } {
  const w = Math.max(0, pad.width - 2 * spread)
  const h = Math.max(0, pad.height - 2 * spread)
  const r = radius > 0 ? Math.max(0, radius - spread) : 0
  return { left: pad.left + spread, top: pad.top + spread, width: w, height: h, radius: Math.min(r, w / 2, h / 2) }
}

/** The first computed property of an element the rich canvas painter does not reproduce, or null when it paints everything the element uses. */
export function unpaintableRich(cs: {
  filter: string; transform: string; boxShadow: string; clipPath: string; backgroundImage: string; mixBlendMode: string; textDecorationLine: string
  backgroundClip?: string; backgroundOrigin?: string; backgroundRepeat?: string; backgroundSize?: string; backgroundPosition?: string
  borderTopWidth: string; borderRightWidth: string; borderBottomWidth: string; borderLeftWidth: string
  borderTopStyle: string; borderRightStyle: string; borderBottomStyle: string; borderLeftStyle: string
  borderTopColor: string; borderRightColor: string; borderBottomColor: string; borderLeftColor: string
  borderImageSource?: string
}, isCard: boolean, deviceScale = 1, box?: { width: number; height: number }): string | null {
  if (cs.transform && cs.transform !== 'none') return 'transform'
  // clip-path: a basic shape is painted as a mask (needs the element size to resolve percentages: the caller passes it through `box`)
  if (cs.clipPath && cs.clipPath !== 'none' && (!box || !parseClipPath(cs.clipPath, box.width, box.height))) return 'clip-path'
  if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') {
    // the card's own blend mode needs the scene behind it, which is not on this canvas: DOM path. A child blends with the card's own content.
    if (isCard) return `mix-blend-mode ${cs.mixBlendMode} on the card itself`
    if (!canvasBlendOperation(cs.mixBlendMode)) return `mix-blend-mode ${cs.mixBlendMode}`
  }
  if (cs.textDecorationLine && cs.textDecorationLine !== 'none') return 'text-decoration'
  const shadows = parseBoxShadows(cs.boxShadow)
  if (!shadows) return 'box-shadow (unparsed)'
  if (isCard && cs.clipPath && cs.clipPath !== 'none' && shadows.length) return 'clip-path with box-shadow on the card'
  if (cs.filter && cs.filter !== 'none') {
    if (canvasFilter(cs.filter, deviceScale) === null) return `filter ${cs.filter.slice(0, 30)}`
  }
  if (parseBorder(cs) === 'unsupported') return 'border (style / colour)'
  if (cs.backgroundImage && cs.backgroundImage !== 'none') {
    const layers = backgroundLayers(cs)
    if (layers.length === 0) return `background-image ${cs.backgroundImage.slice(0, 30)}`
    for (const l of layers) {
      if (parseBackgroundUrl(l.image)) continue
      if (!/^linear-gradient\(/i.test(l.image)) return `background-image ${l.image.slice(0, 30)}`
      if (!plainGradientLayer(l) && layers.length > 1) return `background layer ${l.image.slice(0, 20)} size ${l.size}`
    }
    // background-clip / -origin are lists too (one entry per layer); the painter reads the first entry for every layer, so every entry must agree
    const clips = (cs.backgroundClip ?? '').split(',').map((v) => v.trim()).filter(Boolean)
    if (clips.some((c) => c !== 'border-box' && c !== 'padding-box') || new Set(clips).size > 1) return `background-clip ${cs.backgroundClip}`
    const origins = (cs.backgroundOrigin ?? '').split(',').map((v) => v.trim()).filter(Boolean)
    if (origins.some((o) => o === 'content-box') || new Set(origins).size > 1) return `background-origin ${cs.backgroundOrigin}`
  }
  return null
}

/**
 * The first slice-final35 feature an element uses (inset box-shadow, clip-path, several background layers, mix-blend-mode, blur / drop-shadow on the card
 * itself), or null. Harness / test hook only: with `setMasonryFinal35Enabled(false)` such an element is reported as unsupported again, which gives the
 * earlier (final33) rule for before / after numbers in one build.
 */
export function final35Feature(cs: { boxShadow: string; clipPath: string; backgroundImage: string; mixBlendMode: string; filter: string }, isCard: boolean): string | null {
  if (parseBoxShadows(cs.boxShadow)?.some((s) => s.inset)) return 'box-shadow inset'
  if (cs.clipPath && cs.clipPath !== 'none') return 'clip-path'
  if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') return `mix-blend-mode ${cs.mixBlendMode}`
  if (backgroundLayers({ backgroundImage: cs.backgroundImage }).length > 1) return 'several background layers'
  if (isCard && filterBleeds(cs.filter)) return 'filter blur / drop-shadow on the card itself'
  return null
}
