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
import { buildShapeGeometry, motionPathPx, motionPathState, shapeTimeline, MAX_CHART_VALUES, MAX_DONUT_VALUES, MAX_EXTRA_SERIES, type ShapeLayer } from './shapes'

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
  /** Value labels: the value as a share of the axis maximum (0..1), the series and the category it belongs to. */
  ratio?: number
  series?: number
  cat?: number
}
export interface ChartBar { x: number; w: number; v: number; series: number; cat: number }
export interface ChartLine { color: string; points: { x: number; y: number; v: number }[]; path: string }
export interface ChartScale { max: number; ticks: number[] }
export interface ChartLayout {
  fontPx: number
  /** Plot area inside the box (px). */
  plot: { x: number; y: number; w: number; h: number }
  bars: ChartBar[]
  /** Line chart: points at full height (first series; every series is in `lines`). */
  points: { x: number; y: number; v: number }[]
  linePath: string
  lines: ChartLine[]
  /** One colour per series, in order. */
  seriesColors: string[]
  categories: ChartLabel[]
  values: ChartLabel[]
  axis: ChartLabel[]
  grid: number[]
  /** The axis the bars / points are drawn against. */
  scale: ChartScale
  /** Series legend (2+ series), wrapped into rows inside the box. */
  legend: ChartLabel[]
  /** Every n-th category label is drawn (1 = all). More than 8 categories whose names do not fit are thinned. */
  categoryStep: number
  /** Value labels are drawn for every n-th category (1 = all); `valuesHidden` when grouped bars are too narrow for any number. */
  valueStep: number
  valuesHidden: boolean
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

const trimNum = (v: number) => String(Math.round(v * 100) / 100)
/** A number as a chart label: one decimal up to 9999, then 12k / 1.5M so it stays short. */
export function formatChartNumber(v: number): string {
  const a = Math.abs(v)
  if (a >= 1e6) return `${trimNum(v / 1e6)}M`
  if (a >= 1e4) return `${trimNum(v / 1e3)}k`
  return String(Math.round(v * 10) / 10)
}
const fmtValue = (v: number, suffix: string) => `${formatChartNumber(v)}${suffix}`

/** The chart's data series as plain arrays: the first is `values`, the others come from `series` (padded / cut to the same length). */
export function chartSeriesList(s: Pick<ShapeLayer, 'kind' | 'values' | 'series' | 'seriesName'>): { name: string; values: number[]; color?: string }[] {
  const vals = s.values ?? []
  const first = { name: s.seriesName ?? 'Series 1', values: vals }
  if (s.kind === 'donut-chart' || !s.series?.length) return [first]
  return [first, ...s.series.slice(0, MAX_EXTRA_SERIES).map((x, i) => ({ name: x.name || `Series ${i + 2}`, color: x.color, values: Array.from({ length: vals.length }, (_, j) => x.values[j] ?? 0) }))]
}

/** A round axis step (1, 2 or 5 times a power of ten) for about 4 intervals up to `max`. */
export function niceScale(max: number): ChartScale {
  const m = Number.isFinite(max) && max > 0 ? max : 1
  const raw = m / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const norm = raw / mag
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag
  const count = Math.max(1, Math.ceil(m / step - 1e-9))
  const ticks = Array.from({ length: count + 1 }, (_, i) => Number((i * step).toPrecision(12)))
  return { max: ticks[ticks.length - 1], ticks }
}

/** The axis for a chart: the fixed 0 / 50 / 100 when every value fits it (what saved charts always had), else a nice scale for the data. */
export function chartScale(s: Pick<ShapeLayer, 'autoScale'>, all: readonly number[]): ChartScale {
  const top = all.length ? Math.max(...all) : 0
  if (!s.autoScale && top <= 100) return { max: 100, ticks: [0, 50, 100] }
  return niceScale(top)
}

/** Greedy rows of legend entries (dot + name) centred inside `maxW`. Each name is fitted by the layout engine. */
function legendRows(names: string[], colors: string[], maxW: number, fontPx: number, font: TextFont): { items: ChartLabel[]; rows: number } {
  const dot = fontPx * 0.9, gap = fontPx * 1.1
  const fitted = names.map((n) => fitOneLine(n, Math.max(fontPx * 2, maxW - dot), fontPx, font, 0.7))
  const rows: { i: number; w: number }[][] = [[]]
  let used = 0
  fitted.forEach((f, i) => {
    const w = dot + f.widthPx
    if (rows[rows.length - 1].length && used + gap + w > maxW) { rows.push([]); used = 0 }
    used += (rows[rows.length - 1].length ? gap : 0) + w
    rows[rows.length - 1].push({ i, w })
  })
  const items: ChartLabel[] = []
  rows.forEach((row, ri) => {
    const total = row.reduce((a, r) => a + r.w, 0) + gap * (row.length - 1)
    let x = (maxW - total) / 2
    for (const r of row) {
      const f = fitted[r.i]
      // `cx` is the text centre; the dot sits one dot-room to its left.
      items.push({ text: f.text, cx: x + dot + f.widthPx / 2, cy: ri * fontPx * 1.5 + fontPx * 0.75, fontPx: f.fontPx, widthPx: f.widthPx, dot: colors[r.i], series: r.i })
      x += r.w + gap
    }
  })
  return { items, rows: rows.length }
}

/** Lays out a chart's plot area and its labels. Every label is measured and fitted by `layoutText`, never wider than its slot. */
export function chartLayout(s: ShapeLayer, boxW: number, boxH: number, compW: number, font: TextFont): ChartLayout {
  const donut = s.kind === 'donut-chart'
  const list = chartSeriesList(s)
  const S = list.length
  const vals = (s.values ?? []).slice(0, donut ? MAX_DONUT_VALUES : MAX_CHART_VALUES)
  const n = Math.max(1, vals.length)
  const fontPx = Math.max(6, (s.fontSize ?? 0.022) * compW)
  const labels = s.labels ?? []
  const hasCats = labels.some(Boolean)
  const suffix = s.suffix ?? ''
  const scale = donut ? { max: 100, ticks: [0, 50, 100] } : chartScale(s, list.flatMap((x) => x.values))
  const firstColor = s.kind === 'line-chart' ? (s.stroke !== 'none' ? s.stroke : s.fill) : s.fill
  const base = chartColors(firstColor, S)
  const seriesColors = list.map((x, i) => (i === 0 ? firstColor : x.color && x.color !== 'none' ? x.color : base[i]))
  const out: ChartLayout = { fontPx, plot: { x: 0, y: 0, w: 1, h: 1 }, bars: [], points: [], linePath: '', lines: [], seriesColors, categories: [], values: [], axis: [], grid: [], scale, legend: [], categoryStep: 1, valueStep: 1, valuesHidden: false }

  const bottom = hasCats ? fontPx * 1.7 : 0
  const legendOn = !donut && S > 1 && s.showLegend !== false
  let legendH = 0
  if (legendOn) {
    const lg = legendRows(list.map((x) => x.name), seriesColors, boxW, fontPx, font)
    out.legend = lg.items
    legendH = lg.rows * fontPx * 1.5 + fontPx * 0.3
  }
  // The top axis label is centred on the top grid line: keep half a line of room so it is not cut at the box edge.
  const top = legendH + (s.showValues && !donut ? fontPx * 1.5 : s.showAxis && !donut ? fontPx * 0.7 : 0)
  const tickTexts = s.showAxis && !donut ? scale.ticks.map((t) => fitOneLine(`${formatChartNumber(t)}${suffix}`, boxW * 0.3, fontPx, font)) : []
  const gutter = tickTexts.length ? Math.max(...tickTexts.map((t) => t.widthPx)) + fontPx * 0.6 : 0
  const plot = { x: gutter, y: top, w: Math.max(1, boxW - gutter), h: Math.max(1, boxH - bottom - top) }
  out.plot = plot
  const slotW = plot.w / n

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

  const gap = slotW * 0.16
  const barW = Math.max(1, (slotW - gap) / S)
  list.forEach((ser, si) => {
    const pts: ChartLine['points'] = []
    for (let i = 0; i < n; i++) {
      const v = ser.values[i] ?? 0
      out.bars.push({ x: plot.x + i * slotW + gap / 2 + si * barW, w: barW, v, series: si, cat: i })
      pts.push({ x: plot.x + (i + 0.5) * slotW, y: plot.y + plot.h - (plot.h * v) / scale.max, v })
    }
    const path = pts.map((p, i) => `${i ? 'L' : 'M'} ${Math.round(p.x * 100) / 100} ${Math.round(p.y * 100) / 100}`).join(' ')
    out.lines.push({ color: seriesColors[si], points: pts, path })
  })
  out.points = out.lines[0].points
  if (s.kind === 'line-chart') out.linePath = out.lines[0].path

  // Category labels: up to 8 categories every name is fitted into its slot (shrunk, then an ellipsis). With more, names that would have to
  // shrink below 60 % are thinned instead: every k-th is drawn, each with k slots of room, so none overlaps another.
  if (hasCats) {
    const nat = labels.slice(0, n).map((l) => (l ? lineWidth(l, fontPx, font) : 0))
    const widest = Math.max(0, ...nat)
    const avail = slotW * 0.96
    const k = n > 8 && widest * 0.6 > avail ? Math.min(n, Math.ceil(widest / avail)) : 1
    out.categoryStep = k
    for (let i = 0; i < n; i += k) {
      if (!labels[i]) continue
      const room = avail * k + (k - 1) * (slotW - avail)
      const f = fitOneLine(labels[i], room, fontPx, font)
      const cx = Math.min(Math.max(plot.x + i * slotW + slotW / 2, f.widthPx / 2), boxW - f.widthPx / 2)
      out.categories.push({ text: f.text, cx, cy: plot.y + plot.h + bottom / 2, fontPx: f.fontPx, widthPx: f.widthPx, cat: i })
    }
  }
  if (s.showValues) {
    // One group of S bars shares a slot, so a number may use at most its own bar's width. Numbers that do not fit even shrunk are thinned (one series) or left out (grouped bars).
    const avail = S > 1 ? barW * 0.98 : slotW * 0.96
    const texts = list.map((ser) => Array.from({ length: n }, (_, i) => fmtValue(ser.values[i] ?? 0, suffix)))
    const widest = Math.max(...texts.flat().map((t) => lineWidth(t, fontPx, font)))
    const squeezed = widest * 0.6 > avail
    if (squeezed && S > 1) out.valuesHidden = true
    else {
      const k = squeezed && n > 8 ? Math.min(n, Math.ceil(widest / avail)) : 1
      out.valueStep = k
      list.forEach((ser, si) => {
        for (let i = 0; i < n; i += k) {
          const f = fitOneLine(texts[si][i], avail * k, fontPx, font)
          const cx = S > 1 ? plot.x + i * slotW + gap / 2 + (si + 0.5) * barW : plot.x + (i + 0.5) * slotW
          out.values.push({ text: f.text, cx, cy: 0, fontPx: f.fontPx, widthPx: f.widthPx, ratio: (ser.values[i] ?? 0) / scale.max, series: si, cat: i })
        }
      })
    }
  }
  if (s.showAxis) {
    scale.ticks.forEach((t, i) => {
      const y = plot.y + plot.h - (plot.h * t) / scale.max
      out.grid.push(y)
      out.axis.push({ text: tickTexts[i].text, cx: gutter - fontPx * 0.3 - tickTexts[i].widthPx / 2, cy: y, fontPx: tickTexts[i].fontPx, widthPx: tickTexts[i].widthPx })
    })
  }
  return out
}

/** Where a value label sits: just above the bar / point that is `grown` (0..1) of the way up. `max` is the axis maximum (100 for the classic axis). */
export const valueLabelY = (plot: ChartLayout['plot'], v: number, grown: number, fontPx: number, max = 100): number => plot.y + plot.h - ((plot.h * v) / max) * grown - fontPx * 0.75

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
  // Keyframes that move, scale or tilt the shape (with or without a motion path) are swept frame by frame, the way the layer draws them.
  if (s.keyframes?.some((k) => k.dx !== undefined || k.dy !== undefined || k.scale !== undefined || k.rotation !== undefined)) return keyframeSweepBox(s, boxW, boxH, compW, compH, samples)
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

/** The union box over the shape's life when keyframes (move / size / tilt) act on it, on top of any motion path: sampled per frame with the same maths as `maskPathAt` / `ShapesLayer`. */
function keyframeSweepBox(s: ShapeLayer, boxW: number, boxH: number, compW: number, compH: number, samples: number): SweepBox {
  const kfs = s.keyframes ?? []
  const lastKf = Math.max(...kfs.map((k) => k.frame))
  const m = s.motionPath
  const motionEnd = m ? s.startFrame + s.animationDelay + m.delay + m.duration : 0
  const lo = s.startFrame
  let hi = Math.max(lastKf, motionEnd, lo)
  if (s.endFrame !== undefined && s.endFrame >= lo) hi = Math.min(hi, s.endFrame)
  const frames = new Set<number>()
  for (let i = 0; i <= samples; i++) frames.add(Math.round(lo + ((hi - lo) * i) / samples))
  for (const k of kfs) if (k.frame >= lo && k.frame <= hi) frames.add(k.frame)
  const cx = s.x * compW, cy = s.y * compH
  let box: SweepBox | null = null
  for (const f of frames) {
    const mo = motionPathState(s, f, compW, compH)
    const kf = keyframeStateFor(kfs, f)
    const kr = (kf.rotation * Math.PI) / 180
    const x = cx + (mo.x * Math.cos(kr) - mo.y * Math.sin(kr)) * kf.scale + kf.dx * compW
    const y = cy + (mo.x * Math.sin(kr) + mo.y * Math.cos(kr)) * kf.scale + kf.dy * compH
    const r = ((s.rotation + mo.rotation + kf.rotation) * Math.PI) / 180
    const bw = boxW * kf.scale, bh = boxH * kf.scale
    const ew = Math.abs(bw * Math.cos(r)) + Math.abs(bh * Math.sin(r))
    const eh = Math.abs(bw * Math.sin(r)) + Math.abs(bh * Math.cos(r))
    const b: SweepBox = { left: x - ew / 2, top: y - eh / 2, right: x + ew / 2, bottom: y + eh / 2 }
    box = box ? { left: Math.min(box.left, b.left), top: Math.min(box.top, b.top), right: Math.max(box.right, b.right), bottom: Math.max(box.bottom, b.bottom) } : b
  }
  return box as SweepBox
}
