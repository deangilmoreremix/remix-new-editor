/**
 * CSS `clip-path` basic shapes and `path()` as canvas paths (slice final38). The masonry canvas path paints an element with a clip-path as a group on its
 * own bitmap and masks it with an anti-aliased `fill()` of the shape (a canvas `clip()` is not anti-aliased in every context). Computed values are read
 * from `getComputedStyle`: `polygon()`, `inset()` (with `round`), `circle()`, `ellipse()` and `path()`; the reference box is the border box. Anything else
 * (`url()`, geometry-box keywords, `calc()`, `shape()`) returns null and the card keeps the DOM path.
 */
import { splitTopLevel } from './shatterCanvas'

export interface ClipBox {
  left: number
  top: number
  width: number
  height: number
}

export type ShapeOp =
  | { op: 'M' | 'L'; x: number; y: number }
  | { op: 'Z' }
  | { op: 'roundRect'; x: number; y: number; w: number; h: number; radii: number[] }
  | { op: 'ellipse'; cx: number; cy: number; rx: number; ry: number }

export interface ClipShape {
  ops: ShapeOp[]
  evenodd: boolean
  /** an SVG path string in the box's own coordinates (`path()`); used instead of `ops` */
  svgPath?: string
}

/** A length or percentage of `whole` ("12px", "50%", "0"); NaN when it is anything else (calc, keywords). */
function len(token: string, whole: number): number {
  const t = token.trim()
  if (/^-?\d*\.?\d+px$/.test(t)) return parseFloat(t)
  if (/^-?\d*\.?\d+%$/.test(t)) return (whole * parseFloat(t)) / 100
  if (/^-?\d*\.?\d+$/.test(t) && parseFloat(t) === 0) return 0
  return NaN
}

const fn = (value: string): { name: string; args: string } | null => {
  const m = /^\s*([a-z-]+)\(([\s\S]*)\)\s*$/i.exec(value)
  return m ? { name: m[1].toLowerCase(), args: m[2] } : null
}

/** `at x y` position of a circle / ellipse ("50% 50%", "10px 20%", keywords left / center / right / top / bottom). */
function position(text: string, w: number, h: number): [number, number] | null {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return [w / 2, h / 2]
  const kx: Record<string, string> = { left: '0%', center: '50%', right: '100%' }
  const ky: Record<string, string> = { top: '0%', center: '50%', bottom: '100%' }
  let a = words[0]
  let b = words.length > 1 ? words[1] : 'center'
  if (words.length === 1 && (a === 'top' || a === 'bottom')) { b = a; a = 'center' }
  if ((a === 'top' || a === 'bottom') && words.length > 1) { const t = a; a = b; b = t }
  const x = len(kx[a] ?? a, w)
  const y = len(ky[b] ?? b, h)
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null
}

/** Radii of `round` in `inset()`: 1 to 4 lengths (top-left, top-right, bottom-right, bottom-left); circular corners only. */
function insetRadii(text: string, w: number, h: number): number[] | null {
  if (text.includes('/')) return null
  const t = text.trim().split(/\s+/).map((v) => len(v, Math.min(w, h)))
  if (t.length < 1 || t.length > 4 || t.some((v) => !Number.isFinite(v) || v < 0)) return null
  const [a, b = a, c = a, d = b] = t
  return [a, b, c, d]
}

/** The shape of a computed `clip-path` value on a border box, or null (`none` and anything not reproduced). */
export function parseClipPath(value: string | null | undefined, box: ClipBox): ClipShape | null {
  if (!value || value === 'none') return null
  const f = fn(value)
  if (!f) return null
  const { width: w, height: h } = box
  const X = (v: number) => box.left + v
  const Y = (v: number) => box.top + v
  if (f.name === 'polygon') {
    const parts = splitTopLevel(f.args)
    let evenodd = false
    if (parts.length && /^(nonzero|evenodd)$/i.test(parts[0].trim())) { evenodd = parts[0].trim().toLowerCase() === 'evenodd'; parts.shift() }
    if (parts.length < 3) return null
    const ops: ShapeOp[] = []
    for (let i = 0; i < parts.length; i++) {
      const xy = parts[i].trim().split(/\s+/)
      if (xy.length !== 2) return null
      const x = len(xy[0], w)
      const y = len(xy[1], h)
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null
      ops.push({ op: i === 0 ? 'M' : 'L', x: X(x), y: Y(y) })
    }
    ops.push({ op: 'Z' })
    return { ops, evenodd }
  }
  if (f.name === 'inset') {
    const [sides, round] = f.args.split(/\bround\b/)
    const t = sides.trim().split(/\s+/).filter(Boolean)
    if (t.length < 1 || t.length > 4) return null
    const [top0, right0 = top0, bottom0 = top0, left0 = right0] = t
    const top = len(top0, h)
    const right = len(right0, w)
    const bottom = len(bottom0, h)
    const left = len(left0, w)
    if (![top, right, bottom, left].every(Number.isFinite)) return null
    const iw = w - left - right
    const ih = h - top - bottom
    if (!(iw > 0) || !(ih > 0)) return { ops: [], evenodd: false }
    const radii = round !== undefined ? insetRadii(round, iw, ih) : [0, 0, 0, 0]
    if (!radii) return null
    return { ops: [{ op: 'roundRect', x: X(left), y: Y(top), w: iw, h: ih, radii }], evenodd: false }
  }
  if (f.name === 'circle' || f.name === 'ellipse') {
    const [shape, at] = f.args.split(/\bat\b/)
    const pos = position(at ?? '', w, h)
    if (!pos) return null
    const [cx, cy] = pos
    const tokens = shape.trim().split(/\s+/).filter(Boolean)
    const near = (a: number, b: number) => Math.min(a, b)
    const far = (a: number, b: number) => Math.max(a, b)
    const radius = (token: string | undefined, axis: 'x' | 'y' | 'r'): number => {
      const whole = axis === 'x' ? w : axis === 'y' ? h : Math.sqrt((w * w + h * h) / 2)
      const c = axis === 'y' ? cy : cx
      const size = axis === 'y' ? h : w
      if (token === undefined || token === 'closest-side') return axis === 'r' ? near(near(cx, w - cx), near(cy, h - cy)) : near(c, size - c)
      if (token === 'farthest-side') return axis === 'r' ? far(far(cx, w - cx), far(cy, h - cy)) : far(c, size - c)
      return len(token, whole)
    }
    let rx: number
    let ry: number
    if (f.name === 'circle') {
      if (tokens.length > 1) return null
      rx = ry = radius(tokens[0] ?? 'closest-side', 'r')
    } else {
      if (tokens.length === 1 || tokens.length > 2) return null
      rx = radius(tokens[0], 'x')
      ry = radius(tokens[1], 'y')
    }
    if (!Number.isFinite(rx) || !Number.isFinite(ry) || rx < 0 || ry < 0) return null
    return { ops: [{ op: 'ellipse', cx: X(cx), cy: Y(cy), rx, ry }], evenodd: false }
  }
  if (f.name === 'path') {
    const m = /^\s*(?:(nonzero|evenodd)\s*,\s*)?(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')\s*$/i.exec(f.args)
    const d = m ? (m[2] ?? m[3]) : null
    if (!d) return null
    return { ops: [], evenodd: m![1]?.toLowerCase() === 'evenodd', svgPath: d }
  }
  return null
}

/** The shape as a `Path2D` (the same for every kind, including `path()`). */
export function shapePath2D(shape: ClipShape, box: ClipBox): Path2D {
  const p = new Path2D()
  if (shape.svgPath !== undefined) {
    p.addPath(new Path2D(shape.svgPath), new DOMMatrix().translate(box.left, box.top))
    return p
  }
  for (const o of shape.ops) {
    if (o.op === 'M') p.moveTo(o.x, o.y)
    else if (o.op === 'L') p.lineTo(o.x, o.y)
    else if (o.op === 'Z') p.closePath()
    else if (o.op === 'roundRect') p.roundRect(o.x, o.y, o.w, o.h, o.radii)
    else p.ellipse(o.cx, o.cy, o.rx, o.ry, 0, 0, Math.PI * 2)
  }
  return p
}

/** True when `parseClipPath` can reproduce the value (box-independent: probed on a unit box). */
export function clipPathSupported(value: string | null | undefined): boolean {
  if (!value || value === 'none') return true
  return parseClipPath(value, { left: 0, top: 0, width: 100, height: 100 }) !== null
}
