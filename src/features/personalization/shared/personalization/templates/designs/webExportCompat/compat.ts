/**
 * Web-renderer compatibility helpers (Phase 16 / 19).
 *
 * The MP4/PNG export draws every frame with `@remotion/web-renderer` (4.0.540), which re-implements CSS painting on a canvas instead of
 * letting the browser paint it. A few CSS features that the live preview (plain browser rendering) supports are NOT implemented there.
 * Each one was reproduced with a probe (`docs/remotion-upgrade/harness/fx-probes.tsx`, see BROWSER_RENDERER_COMPAT.md):
 *
 *  - the `perspective` PROPERTY on a parent is ignored (3D looks flat); the `perspective()` transform FUNCTION works;
 *  - `transform-style: preserve-3d` is ignored, so a face's `backface-visibility: hidden` is judged from its OWN transform only (the
 *    nested "card flip" shows the mirrored front face instead of the back face);
 *  - `radial-gradient(... at X% Y%)` (any centre other than the middle) and `conic-gradient` draw NOTHING, `repeating-linear-gradient`
 *    draws a wrong smooth gradient;
 *  - `mask-image: radial-gradient(...)` is ignored (the unmasked picture is drawn). `clip-path: path(evenodd, ...)` IS supported.
 *
 * Designs that depend on one of these keep their artistic design: the live preview is untouched, and ONLY while exporting
 * (`useRemotionEnvironment().isRendering`, i.e. inside the web renderer) an equivalent, renderer-friendly structure is drawn. The pure
 * helpers below build those equivalents so they can be unit tested without a browser.
 */
import { useRemotionEnvironment } from 'remotion'
import { parseLinearGradient } from './shatterCanvas'

let forced: boolean | null = null

/** Harness/test hook: force the export-compatible structure on (true), off (false) or follow the real environment (null). */
export function forceWebExportCompat(value: boolean | null): void {
  forced = value
}

/** True while a frame is being drawn by the web renderer (export), or when forced by a test or harness. */
export function useWebExportCompat(): boolean {
  const env = useRemotionEnvironment()
  return forced ?? Boolean(env.isRendering)
}

export interface Point {
  x: number
  y: number
}

/**
 * The `transform` prefix that reproduces a PARENT's `perspective: Ppx` (+ `perspective-origin`) on a child that has its own
 * `transform-origin`.
 *
 * Browser: the vanishing point is the parent's perspective-origin. A transform written on the child is applied about the child's
 * transform-origin `o`. With the vanishing point `p`, the equivalent child transform is `translate(p-o) perspective(P) translate(o-p)`
 * followed by the child's own transform. When `p == o` (both default to the box centre) the translates vanish.
 * Coordinates are in the child's own box (px, origin top-left).
 */
export function perspectiveTransform(options: { perspective: number; vanishingPoint?: Point; transformOrigin?: Point }): string {
  const { perspective, vanishingPoint, transformOrigin } = options
  const p = Math.max(1, perspective)
  const dx = vanishingPoint && transformOrigin ? vanishingPoint.x - transformOrigin.x : 0
  const dy = vanishingPoint && transformOrigin ? vanishingPoint.y - transformOrigin.y : 0
  const persp = `perspective(${trim(p)}px)`
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return persp
  return `translate(${trim(dx)}px, ${trim(dy)}px) ${persp} translate(${trim(-dx)}px, ${trim(-dy)}px)`
}

/** Column-major 4x4 matrix with DOMMatrix field order (m11, m12, m13, m14, m21, ...): `x' = m11 x + m21 y + m31 z + m41`, `w' = m14 x + m24 y + m34 z + m44`. */
type Mat4 = number[]
const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const mul = (a: Mat4, b: Mat4): Mat4 => {
  const out: Mat4 = new Array(16).fill(0)
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) out[col * 4 + row] += a[k * 4 + row] * b[col * 4 + k]
  return out
}
const translateM = (x: number, y: number): Mat4 => { const m = IDENTITY.slice(); m[12] = x; m[13] = y; return m }
const perspectiveM = (d: number): Mat4 => { const m = IDENTITY.slice(); m[11] = -1 / d; return m }
const rotateYM = (deg: number): Mat4 => {
  const r = (deg * Math.PI) / 180
  const m = IDENTITY.slice(); m[0] = Math.cos(r); m[2] = -Math.sin(r); m[8] = Math.sin(r); m[10] = Math.cos(r); return m
}
const rotateXM = (deg: number): Mat4 => {
  const r = (deg * Math.PI) / 180
  const m = IDENTITY.slice(); m[5] = Math.cos(r); m[6] = Math.sin(r); m[9] = -Math.sin(r); m[10] = Math.cos(r); return m
}

/**
 * Can the web renderer draw an element with this page-space matrix? It back-projects the four corners of the frame through the
 * matrix to find the part of the element that can be seen (`getPreTransformRect`). When the plane's horizon line crosses the frame
 * (a face turned far enough that part of the frame lies "beyond the horizon"), a corner back-projects behind the camera, the rectangle
 * is garbage, and the element is silently NOT drawn: the face disappears for a few frames in the export while the preview shows it.
 * (Reproduced: `perspective(900px) rotateY(a)` in a 640x360 frame draws up to 70 degrees and nothing from 72; probes t3d-95-noop,
 * t3d-75-noop in BROWSER_RENDERER_COMPAT.md.) A back-projected corner is usable only while its `w` is positive. Also mirrors the
 * renderer's own `isScaleTooBig` guard (a plane seen almost edge-on).
 */
export function webRendererCanDraw3d(matrix: Mat4, frame: { width: number; height: number }): boolean {
  const [m11, m12, , m14, m21, m22, , m24, , , , , m41, m42, , m44] = matrix
  for (const [xp, yp] of [[0, 0], [frame.width, 0], [frame.width, frame.height], [0, frame.height]] as const) {
    const A = m11 - xp * m14
    const B = m21 - xp * m24
    const C = xp * m44 - m41
    const D = m12 - yp * m14
    const E = m22 - yp * m24
    const F = yp * m44 - m42
    const det = A * E - B * D
    if (Math.abs(det) < 1e-10) return false
    const x = (C * E - B * F) / det
    const y = (A * F - C * D) / det
    if (!(m14 * x + m24 * y + m44 > 1e-6)) return false
  }
  // isScaleTooBig: basis vectors of the matrix at the page origin.
  const project = (x: number, y: number) => {
    const w = m14 * x + m24 * y + m44
    return { x: (m11 * x + m21 * y + m41) / w, y: (m12 * x + m22 * y + m42) / w }
  }
  const o = project(0, 0)
  const ux = project(1, 0)
  const uy = project(0, 1)
  const sx = 1 / Math.hypot(ux.x - o.x, ux.y - o.y)
  const sy = 1 / Math.hypot(uy.x - o.x, uy.y - o.y)
  return Number.isFinite(sx) && Number.isFinite(sy) && Math.max(sx, sy) <= 50
}

export interface RotatedFace {
  /** The CSS `transform` to write on the element. */
  transform: string
  /** True when the perspective was weakened (a farther `perspective()`) because the web renderer cannot draw this angle at the design's own. */
  flattened: boolean
  /** The perspective distance (px) actually written; 0 when the turn is drawn without perspective at all. */
  perspective: number
  /**
   * Only with `approximate`, on frames where the renderer cannot draw the design's own perspective (a face nearly edge-on): the face is
   * drawn as vertical strips, each a flat 2D copy of the face mapped to the exact projected position, width and height of that part of the
   * turned face (a piecewise-linear stand-in for the perspective). Write each strip with `transform-origin: 0 0`, its `transform` and its
   * `clip-path`; `transform` is then ignored.
   */
  strips?: Array<{ transform: string; clipPath: string }>
  /** With `strips`: the face is turned away from the viewer (a browser would cull it with `backface-visibility: hidden`); do not draw it. */
  hidden?: boolean
}

/**
 * `rotateY(angle)` of an element about `transformOrigin`, seen through the parent's `perspective`, written so the web renderer can draw
 * it: `translate(p-o) perspective(P) translate(o-p) rotateY(angle)` while the renderer can project it (see `webRendererCanDraw3d`).
 * On the frames where it cannot (a face turned far enough that the plane's horizon crosses the frame) the perspective distance is pushed
 * out just far enough for the renderer to draw it (found by bisection): the turn keeps its foreshortened width and a weaker keystone
 * instead of vanishing; at exactly edge-on it is drawn without perspective. `transformOrigin` and `vanishingPoint` are in frame
 * coordinates (px); the element's own box is assumed to start at the frame origin (it fills the stage).
 */
export function rotateYForWebRenderer(options: {
  angle: number
  perspective: number
  frame: { width: number; height: number }
  transformOrigin: Point
  vanishingPoint?: Point
  /** Turn about the X axis instead (window blinds, flaps); the default is Y. */
  axis?: 'x' | 'y'
  /**
   * Y axis only. Where the renderer cannot draw the design's own perspective (a face nearly edge-on), draw the face's exact projected
   * silhouette as a flat 2D shape (`silhouette`) instead of weakening the perspective: the width, height, position and keystone of the
   * turned face then match the preview; only the picture inside is not keystoned (it is scaled flat, which is invisible in a sliver).
   */
  approximate?: boolean
}): RotatedFace {
  return rotateForWebRenderer({ ...options, axis: options.axis ?? 'y' })
}

function rotateForWebRenderer(options: {
  axis: 'x' | 'y'
  angle: number
  perspective: number
  frame: { width: number; height: number }
  transformOrigin: Point
  vanishingPoint?: Point
  approximate?: boolean
}): RotatedFace {
  const { angle, frame, transformOrigin } = options
  const design = Math.max(1, options.perspective)
  const v = options.vanishingPoint ?? transformOrigin
  const rot = `rotate${options.axis === 'x' ? 'X' : 'Y'}(${trim(angle)}deg)`
  const rotM = options.axis === 'x' ? rotateXM : rotateYM
  const dx = v.x - transformOrigin.x
  const dy = v.y - transformOrigin.y
  const drawable = (d: number): boolean => {
    const x = mul(mul(mul(translateM(dx, dy), perspectiveM(d)), translateM(-dx, -dy)), rotM(angle))
    return webRendererCanDraw3d(mul(mul(translateM(transformOrigin.x, transformOrigin.y), x), translateM(-transformOrigin.x, -transformOrigin.y)), frame)
  }
  const write = (d: number): string => `${perspectiveTransform({ perspective: d, vanishingPoint: v, transformOrigin })} ${rot}`
  if (drawable(design)) return { transform: write(design), flattened: false, perspective: design }
  if (options.approximate && options.axis === 'y') {
    const full = mul(mul(mul(translateM(transformOrigin.x, transformOrigin.y), mul(mul(translateM(dx, dy), perspectiveM(design)), translateM(-dx, -dy))), rotM(angle)), translateM(-transformOrigin.x, -transformOrigin.y))
    const sil = silhouetteOfFace(full, frame)
    if (sil) return { transform: 'none', flattened: true, perspective: design, strips: sil.strips, hidden: sil.hidden }
  }
  let lo = design
  let hi = design * 2
  const limit = design * 400
  while (!drawable(hi)) {
    lo = hi
    hi *= 2
    if (hi > limit) return { transform: rot, flattened: true, perspective: 0 }
  }
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (drawable(mid)) hi = mid
    else lo = mid
  }
  // 3 % past the bisection edge so rounding in the renderer's own maths cannot tip it back over.
  const d = Math.ceil(hi * 1.03)
  return { transform: write(d), flattened: true, perspective: d }
}

/**
 * The projection of a face (a `frame`-sized rectangle at the frame origin) through a page-space matrix as `count` vertical strips. Strip k
 * covers local x in [x_k, x_k+1]; it is a 2D affine copy of the face that maps that x range onto the projected (screen) x range of the
 * turned face and scales y to the projected height of the face at the strip centre, so width, height, position and keystone of the
 * silhouette are those of the real 3D turn (continuous between strips), and the picture is foreshortened strip by strip. Returns null when a
 * corner is behind the camera.
 */
export function silhouetteOfFace(matrix: Mat4, frame: { width: number; height: number }, count = 48): { strips: Array<{ transform: string; clipPath: string }>; hidden: boolean } | null {
  const [m11, m12, , m14, m21, m22, , m24, , , , , m41, m42, , m44] = matrix
  const project = (x: number, y: number): { x: number; y: number; w: number } => {
    const w = m14 * x + m24 * y + m44
    return { x: (m11 * x + m21 * y + m41) / w, y: (m12 * x + m22 * y + m42) / w, w }
  }
  const { width: W, height: H } = frame
  const corners = [project(0, 0), project(0, H), project(W, 0), project(W, H)]
  if (corners.some((p) => !(p.w > 1e-6) || !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null
  const hidden = !(project(W, H / 2).x > project(0, H / 2).x)
  const strips: Array<{ transform: string; clipPath: string }> = []
  for (let k = 0; k < count; k++) {
    const x0 = (W * k) / count
    const x1 = (W * (k + 1)) / count
    const xc = (x0 + x1) / 2
    const p0 = project(x0, H / 2)
    const p1 = project(x1, H / 2)
    const top = project(xc, 0)
    const bottom = project(xc, H)
    const mid = project(xc, H / 2)
    const a = (p1.x - p0.x) / (x1 - x0)
    if (!(Math.abs(a) > 1e-9)) continue
    const d = Math.max(1e-3, (bottom.y - top.y) / H)
    const e = p0.x - a * x0
    const f = mid.y - (d * H) / 2
    // 0.6 screen px of overlap on each side hides the seam between neighbouring strips.
    const pad = 0.6 / Math.abs(a)
    const lx0 = trim(x0 - (k === 0 ? 0 : pad))
    const lx1 = trim(x1 + (k === count - 1 ? 0 : pad))
    strips.push({ transform: `matrix(${sig(a)}, 0, 0, ${sig(d)}, ${trim(e)}, ${trim(f)})`, clipPath: `polygon(${lx0}px 0px, ${lx1}px 0px, ${lx1}px ${trim(H)}px, ${lx0}px ${trim(H)}px)` })
  }
  return { strips, hidden }
}

export interface RadialStop {
  /** Any CSS colour. */
  color: string
  /** Position along the radius, 0..1 (1 = the gradient's radius). */
  at: number
}

export interface OffCenterRadial {
  /** Absolute box (px, relative to the gradient's container) that, when drawn, is centred on the gradient centre. */
  left: number
  top: number
  width: number
  height: number
  /** `radial-gradient(...)` for that box: centred, default size, so the web renderer supports it. */
  background: string
  /** The CSS radii (px) the original gradient had (equal for a circle). */
  radiusX: number
  radiusY: number
}

/**
 * A `radial-gradient(circle|ellipse at cx cy, stops...)` (default size `farthest-corner`) over a `width x height` container, as a
 * centred gradient inside a larger box. The renderer only draws a radial gradient centred in its element, so the gradient is moved by
 * moving the element: a box of twice the gradient radius centred on (cx, cy), with the stops rescaled by 1/sqrt(2) because the
 * renderer measures the radius to the corner of that box (`radius * sqrt(2)`).
 */
export function offCenterRadial(options: { shape?: 'circle' | 'ellipse'; width: number; height: number; cx: number; cy: number; stops: RadialStop[] }): OffCenterRadial {
  const { width, height, cx, cy, stops } = options
  const shape = options.shape ?? 'circle'
  const farX = Math.max(cx, width - cx)
  const farY = Math.max(cy, height - cy)
  // farthest-corner: a circle reaches the farthest corner; an ellipse keeps the farthest-side ratio and is scaled to pass through it.
  const radiusX = shape === 'circle' ? Math.hypot(farX, farY) : farX * Math.SQRT2
  const radiusY = shape === 'circle' ? radiusX : farY * Math.SQRT2
  const k = 1 / Math.SQRT2
  const list = stops.map((s) => `${s.color} ${trim(Math.max(0, Math.min(1, s.at)) * k * 100)}%`).join(', ')
  return { left: cx - radiusX, top: cy - radiusY, width: radiusX * 2, height: radiusY * 2, background: `radial-gradient(${shape}, ${list})`, radiusX, radiusY }
}

/**
 * A `radial-gradient(RXpx RYpx at cx cy, stops...)` with EXPLICIT radii (an ellipse, or a circle when equal) as a centred gradient in a box.
 * Same trick as `offCenterRadial` (box of twice the radii centred on the gradient centre, stops rescaled by 1/sqrt(2)); use it for
 * `radial-gradient(120% 120% at 50% 0%, ...)` and `circle 120px at ...`, which the renderer does not draw.
 */
export function sizedRadial(options: { radiusX: number; radiusY: number; cx: number; cy: number; stops: RadialStop[] }): OffCenterRadial {
  const { radiusX, radiusY, cx, cy, stops } = options
  const k = 1 / Math.SQRT2
  const list = stops.map((s) => `${s.color} ${trim(Math.max(0, Math.min(1, s.at)) * k * 100)}%`).join(', ')
  const shape = Math.abs(radiusX - radiusY) < 1e-6 ? 'circle' : 'ellipse'
  return { left: cx - radiusX, top: cy - radiusY, width: radiusX * 2, height: radiusY * 2, background: `radial-gradient(${shape}, ${list})`, radiusX, radiusY }
}

/**
 * `radial-gradient(ellipse RX RY at cx cy, stops...)` where RX, RY, cx, cy are FRACTIONS of the container (0.78 = 78%), as a centred gradient in
 * a moved box written in percentages, so it needs no pixel size. Put the returned box inside an `overflow: hidden` container.
 */
export function sizedRadialPercent(options: { rx: number; ry: number; cx: number; cy: number; stops: RadialStop[] }): { left: string; top: string; width: string; height: string; background: string } {
  const { rx, ry, cx, cy, stops } = options
  const k = 1 / Math.SQRT2
  const list = stops.map((s) => `${s.color} ${trim(Math.max(0, Math.min(1, s.at)) * k * 100)}%`).join(', ')
  return { left: `${trim((cx - rx) * 100)}%`, top: `${trim((cy - ry) * 100)}%`, width: `${trim(rx * 200)}%`, height: `${trim(ry * 200)}%`, background: `radial-gradient(ellipse, ${list})` }
}

/**
 * Evenly spaced hard stripes (what `repeating-linear-gradient(0deg|90deg, ...)` draws), as an inline SVG of rects with explicit pixel size.
 * The renderer draws a `repeating-linear-gradient` as one smooth wrong gradient. `direction` "up" starts at the bottom edge like `0deg`,
 * "right" starts at the left edge like `90deg`. `stripe` and `period` are in px; `colors` (one per stripe within a period) default to one.
 */
export function stripeRects(options: { width: number; height: number; direction: 'up' | 'right'; period: number; stripes: Array<{ offset: number; size: number; color: string }> }): Array<{ x: number; y: number; width: number; height: number; fill: string }> {
  const { width, height, direction, period, stripes } = options
  const out: Array<{ x: number; y: number; width: number; height: number; fill: string }> = []
  const length = direction === 'up' ? height : width
  for (let start = 0; start < length; start += period) {
    for (const st of stripes) {
      const a = start + st.offset
      if (a >= length) continue
      const size = Math.min(st.size, length - a)
      out.push(direction === 'up' ? { x: 0, y: height - a - size, width, height: size, fill: st.color } : { x: a, y: 0, width: size, height, fill: st.color })
    }
  }
  return out
}

/** `#rrggbb` mixed towards `#rrggbb` by `t` (0..1); anything that is not a six-digit hex is returned unchanged. */
export function mixTowardsHex(from: string, to: string, t: number): string {
  const parse = (v: string): [number, number, number] | null => {
    const m = /^#([0-9a-f]{6})$/i.exec(v.trim())
    return m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)] : null
  }
  const a = parse(from)
  const b = parse(to)
  if (!a || !b) return from
  const k = Math.max(0, Math.min(1, t))
  return `#${a.map((c, i) => Math.round(c + (b[i] - c) * k).toString(16).padStart(2, '0')).join('')}`
}

/** Same colour at alpha 0 (a `transparent` stop interpolates through black in a canvas gradient, a premultiplied browser one does not). */
export function fadeToSelf(rgbTriplet: string, alpha: number): string {
  return `rgba(${rgbTriplet}, ${trim(Math.max(0, Math.min(1, alpha)))})`
}

/**
 * `clip-path` that keeps everything EXCEPT a circular hole (a punched iris): the outer rectangle plus the circle, filled with the
 * even-odd rule. The renderer does not draw `mask-image: radial-gradient`, but it does draw `clip-path: path(evenodd, ...)`.
 * Coordinates are in the clipped element's own box.
 */
export function irisHoleClipPath(options: { width: number; height: number; cx: number; cy: number; radius: number }): string | undefined {
  const { width, height, cx, cy, radius } = options
  if (!(radius > 0)) return undefined
  const r = trim(radius)
  const outer = `M0 0H${trim(width)}V${trim(height)}H0Z`
  const hole = `M${trim(cx - radius)} ${trim(cy)}a${r} ${r} 0 1 0 ${trim(radius * 2)} 0a${r} ${r} 0 1 0 ${trim(-radius * 2)} 0Z`
  return `path(evenodd, "${outer}${hole}")`
}

/**
 * Export-only style of a "colour everywhere except a circle" layer (`radial-gradient(circle Rpx at 50% 50%, transparent, colour)`).
 * The renderer draws nothing for a sized radial gradient, so the layer is a solid fill with the circle punched out by a clip-path hole.
 * `radius` in px; a radius of 0 or less is a plain full fill.
 */
export function outsideCircleStyle(options: { width: number; height: number; radius: number; color: string }): { background: string; clipPath: string | undefined; display?: 'none' } {
  const { width, height, radius, color } = options
  // the hole already covers the whole frame (corner distance): nothing is left to paint
  if (radius >= Math.hypot(width / 2, height / 2)) return { background: color, clipPath: undefined, display: 'none' }
  return { background: color, clipPath: irisHoleClipPath({ width, height, cx: width / 2, cy: height / 2, radius }) }
}

/** 6 significant digits (a strip of a face turned almost edge-on has an x scale of about 0.002, which three decimals would round away). */
function sig(n: number): string {
  return String(Number(n.toPrecision(6)))
}

function trim(n: number): string {
  return String(Math.round(n * 1000) / 1000)
}

type Rgba = [number, number, number, number]

/** `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()` / `rgba()` -> [r, g, b, a] (a 0..1); null for anything else (names, hsl, var, calc). */
export function parseCssColor(value: string): Rgba | null {
  const v = value.trim()
  const hex = /^#([0-9a-f]{3,8})$/i.exec(v)
  if (hex) {
    let h = hex[1]
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('')
    if (h.length !== 6 && h.length !== 8) return null
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1]
  }
  const fn = /^rgba?\(([^)]*)\)$/i.exec(v)
  if (!fn) return null
  const n = fn[1].split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith('%') ? (parseFloat(x) / 100) : parseFloat(x)))
  if (n.length < 3 || n.some((x) => Number.isNaN(x))) return null
  return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1]
}

/**
 * A CSS gradient interpolates PREMULTIPLIED colours: `linear-gradient(135deg, #22c55e, #ffffff22)` fades the green out and the white barely shows. A canvas
 * gradient (the web renderer) interpolates the straight RGBA, so the same stops give a green that turns white (probe: the social-reel avatar is washed out
 * in the export). This returns the same gradient with extra stops sampled in premultiplied space (`steps` per segment), which a straight interpolation
 * then reproduces closely. Gradients with only opaque stops, or that are not a plain `linear-gradient(<n>deg, ...)`, are returned unchanged.
 */
let premultipliedOn = true

/** Harness/test hook: switch the premultiplied expansion off to compare before / after in the same build. */
export function setPremultipliedGradientEnabled(value: boolean): void {
  premultipliedOn = value
}

export function premultipliedGradient(css: string, steps = 8): string {
  if (!premultipliedOn) return css
  const g = parseLinearGradient(css)
  if (!g) return css
  const colors = g.stops.map((s) => parseCssColor(s.color))
  if (colors.some((c) => c === null) || colors.every((c) => (c as Rgba)[3] >= 1)) return css
  const cols = colors as Rgba[]
  const out: Array<{ at: number; c: Rgba }> = []
  for (let i = 0; i < g.stops.length - 1; i++) {
    const a = cols[i]
    const b = cols[i + 1]
    const p0 = g.stops[i].position
    const p1 = g.stops[i + 1].position
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      const alpha = a[3] + (b[3] - a[3]) * t
      const ch = (j: number) => (alpha > 0 ? (a[j] * a[3] + (b[j] * b[3] - a[j] * a[3]) * t) / alpha : a[j] + (b[j] - a[j]) * t)
      out.push({ at: p0 + (p1 - p0) * t, c: [ch(0), ch(1), ch(2), alpha] })
    }
  }
  out.push({ at: g.stops[g.stops.length - 1].position, c: cols[cols.length - 1] })
  const fmt = (c: Rgba) => `rgba(${c.slice(0, 3).map((x) => Math.round(Math.max(0, Math.min(255, x)))).join(', ')}, ${+c[3].toFixed(4)})`
  return `linear-gradient(${g.angleDeg}deg, ${out.map((o) => `${fmt(o.c)} ${+(o.at * 100).toFixed(3)}%`).join(', ')})`
}
