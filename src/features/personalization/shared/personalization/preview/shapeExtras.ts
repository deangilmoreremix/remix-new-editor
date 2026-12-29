/**
 * Phase 11 extras for shape layers, pure and frame-independent where possible:
 *  - labelled charts (bar, line, donut): category / value / axis labels measured and fitted by the shared text layout engine,
 *  - the badge (pill, ribbon, seal) with its text fitted into the form,
 *  - shape masks: the clip path a shape gives to a video / Lottie layer,
 *  - the area a moving shape sweeps over its time range (selection box, collision check).
 */
import { getLength, getPointAtLength, parsePath, reduceInstructions, serializeInstructions } from '@remotion/paths'
import { layoutText, type TextFont } from './textLayout'
import { fontStackById } from './presets'
import { keyframeStateFor } from './keyframes'
import { buildShapeGeometry, motionPathPx, motionPathState, shapeTimeline, MAX_CHART_VALUES, type ShapeLayer } from './shapes'

export const shapeFont = (s: Pick<ShapeLayer, 'fontFamily' | 'fontWeight'>, fallbackFont?: string): TextFont => ({
  family: fontStackById(s.fontFamily ?? fallbackFont),
  weight: s.fontWeight ?? 600,
  style: 'normal',
  letterSpacingEm: 0,
})

export interface FittedText {
  /** The text drawn (shortened with an ellipsis only when even the smallest size does not fit). */
  text: string
  fontPx: number
  widthPx: number
  heightPx: number
  shortened: boolean
}

/** Width of ONE unbroken line at `fontPx`, measured by the shared layout engine (real font measurement when the browser has it). */
const lineWidth = (text: string, fontPx: number, font: TextFont): number => layoutText({ text, maxWidthPx: 1e6, fontSizePx: fontPx, font, lineHeight: 1.15, autoFit: false }).widthPx

/** One line of text fitted into `maxWidthPx`: the font shrinks (down to `minRatio` of the size), then the text is cut with an ellipsis. */
export function fitOneLine(text: string, maxWidthPx: number, fontPx: number, font: TextFont, minRatio = 0.6): FittedText {
  const minPx = fontPx * minRatio
  const maxW = Math.max(1, maxWidthPx)
  let size = fontPx
  let w = lineWidth(text, size, font)
  for (let i = 0; i < 4 && w > maxW && size > minPx; i++) {
    size = Math.max(minPx, size * (maxW / w) * 0.99)
    w = lineWidth(text, size, font)
  }
  let out = text
  let shortened = false
  if (w > maxW + 0.01) {
    const chars = Array.from(text)
    for (let n = chars.length - 1; n >= 1; n--) {
      out = `${chars.slice(0, n).join('').trimEnd()}…`
      w = lineWidth(out, size, font)
      if (w <= maxW + 0.01) break
    }
    shortened = true
  }
  return { text: out, fontPx: size, widthPx: w, heightPx: size * 1.15, shortened }
}

// ── badge ───────────────────────────────────────────────────────────────────────────────────────────────
export interface BadgeLayout {
  /** Text area inside the badge, in the badge's own px (origin = the badge box's top-left). */
  area: { x: number; y: number; w: number; h: number }
  lines: string[]
  fontPx: number
  lineHeightPx: number
  overflow: boolean
}

/** Where the badge text goes and how big it is: the shared layout engine fits it into the area the form leaves free. */
export function badgeLayout(s: ShapeLayer, boxW: number, boxH: number, font: TextFont): BadgeLayout {
  const style = s.badgeStyle ?? 'pill'
  let area: BadgeLayout['area']
  let maxLines = 1
  if (style === 'seal') {
    const side = Math.min(boxW, boxH)
    const inner = side * 0.88 * 0.72
    area = { x: (boxW - inner) / 2, y: (boxH - inner) / 2, w: inner, h: inner }
    maxLines = 3
  } else if (style === 'ribbon') {
    const notch = Math.min(boxH * 0.4, boxW / 3)
    const padX = boxH * 0.3
    area = { x: padX, y: boxH * 0.12, w: Math.max(1, boxW - notch - padX * 1.5), h: boxH * 0.76 }
  } else {
    const padX = Math.min(boxH * 0.45, boxW / 4)
    area = { x: padX, y: boxH * 0.1, w: Math.max(1, boxW - padX * 2), h: boxH * 0.8 }
  }
  const text = s.badgeText ?? ''
  if (maxLines === 1) {
    const f = fitOneLine(text, area.w, area.h * 0.62, font, 0.35)
    return { area, lines: [f.text], fontPx: f.fontPx, lineHeightPx: f.fontPx * 1.1, overflow: f.shortened }
  }
  const start = area.h * 0.3
  const r = layoutText({ text, maxWidthPx: area.w, maxHeightPx: area.h, fontSizePx: Math.max(4, start), font, lineHeight: 1.1, maxLines, minFontSizePx: Math.max(3, start * 0.4) })
  return { area, lines: r.lines, fontPx: r.fontSizePx, lineHeightPx: r.lineHeightPx, overflow: r.overflow }
}

// ── charts ──────────────────────────────────────────────────────────────────────────────────────────────
export interface ChartLabel {
  text: string
  /** Centre x and y in the chart box's px. */
  cx: number
  cy: number
  fontPx: number
  widthPx: number
  /** The slice / bar colour a legend dot takes. */
  dot?: string
}
export interface ChartBar { x: number; w: number; v: number }
export interface ChartLayout {
  fontPx: number
  /** Plot area inside the box (px). */
  plot: { x: number; y: number; w: number; h: number }
  bars: ChartBar[]
  /** Line chart: points at full height. */
  points: { x: number; y: number; v: number }[]
  linePath: string
  categories: ChartLabel[]
  values: ChartLabel[]
  axis: ChartLabel[]
  grid: number[]
  /** Donut geometry. */
  donut?: { cx: number; cy: number; outer: number; inner: number }
}

export const CHART_PALETTE = ['#22c55e', '#3b82f6', '#ec4899', '#a855f7', '#06b6d4', '#ef4444', '#eab308', '#f97316']
export const chartColors = (fill: string, n: number): string[] => {
  const own = fill && fill !== 'none' ? fill : null
  // The first slice takes the shape's own fill; the others never repeat it.
  const rest = CHART_PALETTE.filter((c) => c.toLowerCase() !== own?.toLowerCase())
  return Array.from({ length: n }, (_, i) => (i === 0 && own ? own : rest[(own ? i - 1 : i) % rest.length]))
}

const fmtValue = (v: number, suffix: string) => `${Math.round(v * 10) / 10}${suffix}`

/** Lays out a chart's plot area and its labels. Every label is measured and fitted by `layoutText`, never wider than its slot. */
export function chartLayout(s: ShapeLayer, boxW: number, boxH: number, compW: number, font: TextFont): ChartLayout {
  const vals = (s.values ?? []).slice(0, MAX_CHART_VALUES)
  const n = Math.max(1, vals.length)
  const fontPx = Math.max(6, (s.fontSize ?? 0.022) * compW)
  const labels = s.labels ?? []
  const hasCats = labels.some(Boolean)
  const donut = s.kind === 'donut-chart'
  const bottom = hasCats ? fontPx * 1.7 : 0
  const top = s.showValues && !donut ? fontPx * 1.5 : 0
  const suffix = s.suffix ?? ''
  const tickTexts = s.showAxis && !donut ? ['0', '50', '100'].map((t) => fitOneLine(`${t}${suffix}`, boxW * 0.3, fontPx, font)) : []
  const gutter = tickTexts.length ? Math.max(...tickTexts.map((t) => t.widthPx)) + fontPx * 0.6 : 0
  const plot = { x: gutter, y: top, w: Math.max(1, boxW - gutter), h: Math.max(1, boxH - bottom - top) }
  const slotW = plot.w / n
  const out: ChartLayout = { fontPx, plot, bars: [], points: [], linePath: '', categories: [], values: [], axis: [], grid: [] }

  if (donut) {
    const side = Math.max(1, Math.min(boxW, boxH - bottom))
    const outer = side / 2
    const ratio = Math.min(0.9, Math.max(0.2, s.innerRatio ?? 0.6))
    out.donut = { cx: boxW / 2, cy: outer, outer, inner: outer * ratio }
    const total = vals.reduce((a, b) => a + b, 0) || 1
    const colors = chartColors(s.fill, n)
    let acc = 0
    vals.forEach((v, i) => {
      const share = v / total
      const mid = acc + share / 2
      acc += share
      if (s.showValues && share >= 0.07) {
        const thick = (outer - outer * ratio)
        const f = fitOneLine(`${Math.round(share * 100)}%`, thick * 1.1, fontPx, font)
        const ang = -Math.PI / 2 + mid * Math.PI * 2
        const rad = (outer + outer * ratio) / 2
        out.values.push({ text: f.text, cx: out.donut!.cx + Math.cos(ang) * rad, cy: out.donut!.cy + Math.sin(ang) * rad, fontPx: f.fontPx, widthPx: f.widthPx })
      }
      if (hasCats && labels[i]) {
        const dotRoom = fontPx * 0.9
        const f = fitOneLine(labels[i], slotW - dotRoom - fontPx * 0.2, fontPx, font)
        out.categories.push({ text: f.text, cx: i * slotW + slotW / 2 + dotRoom / 2, cy: side + bottom / 2, fontPx: f.fontPx, widthPx: f.widthPx, dot: colors[i] })
      }
    })
    return out
  }

  vals.forEach((v, i) => {
    const gap = slotW * 0.16
    out.bars.push({ x: plot.x + i * slotW + gap / 2, w: Math.max(1, slotW - gap), v })
    out.points.push({ x: plot.x + (i + 0.5) * slotW, y: plot.y + plot.h - (plot.h * v) / 100, v })
    if (hasCats && labels[i]) {
      const f = fitOneLine(labels[i], slotW * 0.96, fontPx, font)
      out.categories.push({ text: f.text, cx: plot.x + i * slotW + slotW / 2, cy: plot.y + plot.h + bottom / 2, fontPx: f.fontPx, widthPx: f.widthPx })
    }
    if (s.showValues) {
      const f = fitOneLine(fmtValue(v, suffix), slotW * 0.96, fontPx, font)
      out.values.push({ text: f.text, cx: plot.x + (i + 0.5) * slotW, cy: 0, fontPx: f.fontPx, widthPx: f.widthPx })
    }
  })
  if (s.kind === 'line-chart') out.linePath = out.points.map((p, i) => `${i ? 'L' : 'M'} ${Math.round(p.x * 100) / 100} ${Math.round(p.y * 100) / 100}`).join(' ')
  if (s.showAxis) {
    ;[0, 50, 100].forEach((t, i) => {
      const y = plot.y + plot.h - (plot.h * t) / 100
      out.grid.push(y)
      out.axis.push({ text: tickTexts[i].text, cx: gutter - fontPx * 0.3 - tickTexts[i].widthPx / 2, cy: y, fontPx: tickTexts[i].fontPx, widthPx: tickTexts[i].widthPx })
    })
  }
  return out
}

/** Where a value label sits: just above the bar / point that is `grown` (0..1) of the way up. */
export const valueLabelY = (plot: ChartLayout['plot'], v: number, grown: number, fontPx: number): number => plot.y + plot.h - ((plot.h * v) / 100) * grown - fontPx * 0.75

/** A donut slice (an annular sector) for the fraction range [a, b] of the full circle, starting at 12 o'clock. */
export function donutSegmentPath(cx: number, cy: number, outer: number, inner: number, a: number, b: number): string {
  const span = Math.min(0.99999, Math.max(0, b - a))
  if (span <= 0) return ''
  const f = (n: number) => Math.round(n * 100) / 100
  const a0 = -Math.PI / 2 + a * Math.PI * 2
  const a1 = a0 + span * Math.PI * 2
  const large = span > 0.5 ? 1 : 0
  const p = (r: number, ang: number) => `${f(cx + Math.cos(ang) * r)} ${f(cy + Math.sin(ang) * r)}`
  return `M ${p(outer, a0)} A ${f(outer)} ${f(outer)} 0 ${large} 1 ${p(outer, a1)} L ${p(inner, a1)} A ${f(inner)} ${f(inner)} 0 ${large} 0 ${p(inner, a0)} Z`
}

// ── masks ───────────────────────────────────────────────────────────────────────────────────────────────
const rectPath = (w: number, h: number) => `M 0 0 H ${w} V ${h} H 0 Z`

/** Maps every point of an SVG path through `fn`. Arcs and quadratics become cubics (`reduceInstructions`), so the result is plain M / L / C / Z. */
export function mapPathPoints(d: string, fn: (x: number, y: number) => [number, number]): string {
  const ins = reduceInstructions(parsePath(d)).map((i) => {
    const o = { ...i } as Record<string, unknown>
    for (const [kx, ky] of [['x', 'y'], ['cp1x', 'cp1y'], ['cp2x', 'cp2y']] as const) {
      if (typeof o[kx] === 'number' && typeof o[ky] === 'number') { const [nx, ny] = fn(o[kx] as number, o[ky] as number); o[kx] = nx; o[ky] = ny }
    }
    return o
  })
  return serializeInstructions(ins as unknown as Parameters<typeof serializeInstructions>[0])
}

/** The clip outline of a mask shape at `frame`, in composition px (null while the mask is not active). The shape's own draw-in is the reveal: it grows from its centre. */
export function maskPathAt(s: ShapeLayer, frame: number, compW: number, compH: number): string | null {
  if (!s.maskTarget) return null
  const g = buildShapeGeometry(s, compW, compH)
  const t = shapeTimeline(s, frame, g)
  if (!t.visible) return null
  const reveal = s.drawIn ? Math.max(0.0001, t.progress) : 1
  const mo = motionPathState(s, frame, compW, compH)
  const w = g.width
  const h = g.height || 1
  const base = g.d || rectPath(w, h)
  const rot = ((s.rotation + mo.rotation) * Math.PI) / 180
  const cos = Math.cos(rot), sin = Math.sin(rot)
  const cx = s.x * compW
  const cy = s.y * compH
  // Keyframes ride on top exactly as ShapesLayer applies them to a drawn shape: tilt, then scale, then move, all about the box centre
  // (the pivot stays on the shape's own position while it travels a motion path).
  const kf = keyframeStateFor(s.keyframes, frame)
  const kr = (kf.rotation * Math.PI) / 180
  const kcos = Math.cos(kr), ksin = Math.sin(kr)
  return mapPathPoints(base, (x, y) => {
    const dx = (x - w / 2) * reveal, dy = (y - h / 2) * reveal
    const px = dx * cos - dy * sin + mo.x, py = dx * sin + dy * cos + mo.y
    const qx = (px * kcos - py * ksin) * kf.scale, qy = (px * ksin + py * kcos) * kf.scale
    return [Math.round((cx + qx + kf.dx * compW) * 100) / 100, Math.round((cy + qy + kf.dy * compH) * 100) / 100]
  })
}

/** CSS `clip-path` for the layer `targetId` from every active mask shape that names it (several masks are united), or undefined. */
export function maskClipPathFor(shapes: readonly ShapeLayer[] | undefined, targetId: string, frame: number, compW: number, compH: number): string | undefined {
  if (!shapes) return undefined
  const parts: string[] = []
  for (const s of shapes) { if (s.maskTarget !== targetId) continue; const d = maskPathAt(s, frame, compW, compH); if (d) parts.push(d) }
  return parts.length ? `path('${parts.join(' ')}')` : undefined
}

export const isMaskShape = (s: Pick<ShapeLayer, 'maskTarget'>): boolean => !!s.maskTarget

// ── the area a moving shape covers over its time range ─────────────────────────────────────────────────────
export interface SweepBox { left: number; top: number; right: number; bottom: number }

/**
 * The box (composition px, rotated extent included) a shape covers from its first to its last moment on the path: the union of its
 * box at every sampled offset along the motion path. Null when the shape does not move (then its base box is the whole answer).
 */
export function shapeSweepBox(s: ShapeLayer, boxW: number, boxH: number, compW: number, compH: number, samples = 48): SweepBox | null {
  const m = s.motionPath
  if (!m) return null
  const d = motionPathPx(m, compW, compH)
  const len = getLength(d)
  if (!(len > 0)) return null
  const from = getPointAtLength(d, 0)
  let box: SweepBox | null = null
  const cx = s.x * compW, cy = s.y * compH
  for (let i = 0; i <= samples; i++) {
    const p = getPointAtLength(d, (len * i) / samples)
    // The orientation (if on) turns the shape along the path, so the extent is taken at that angle.
    let rot = s.rotation
    if (m.orient) {
      const eps = Math.max(0.5, len / (samples * 4))
      const a = getPointAtLength(d, Math.max(0, (len * i) / samples - eps)), b = getPointAtLength(d, Math.min(len, (len * i) / samples + eps))
      rot += (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
    }
    const r = (rot * Math.PI) / 180
    const ew = Math.abs(boxW * Math.cos(r)) + Math.abs(boxH * Math.sin(r))
    const eh = Math.abs(boxW * Math.sin(r)) + Math.abs(boxH * Math.cos(r))
    const x = cx + (p.x - from.x), y = cy + (p.y - from.y)
    const b: SweepBox = { left: x - ew / 2, top: y - eh / 2, right: x + ew / 2, bottom: y + eh / 2 }
    box = box ? { left: Math.min(box.left, b.left), top: Math.min(box.top, b.top), right: Math.max(box.right, b.right), bottom: Math.max(box.bottom, b.bottom) } : b
  }
  return box
}
