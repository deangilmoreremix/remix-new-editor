/**
 * Shape layers: rectangles, circles, stars, arrows, lines, progress bars and counters drawn from @remotion/shapes and
 * @remotion/paths, saved with the project (`settings.shapes`) and drawn by the same composition in the preview and in the export.
 *
 * Pure data + geometry here (no React): the normalizer reads saved data defensively, `buildShapeGeometry` produces the SVG path,
 * `shapeTimeline` the frame-driven numbers (visibility, path-draw progress, counter value). Everything is a function of the
 * frame, so the Player and the browser export draw identical frames. Optional on the settings, so saved projects restore unchanged.
 */
import { makeArrow, makeCircle, makeEllipse, makeHeart, makePie, makePolygon, makeRect, makeStar, makeTriangle } from '@remotion/shapes'
import { evolvePath, getBoundingBox, getLength, getPointAtLength, getTangentAtLength, scalePath, translatePath } from '@remotion/paths'
import { normalizeKeyframes, type LayerKeyframe } from './keyframes'
import { normalizeMotionBlur, type MotionBlurSettings } from './motionBlur'
import type { PreviewAnimationId } from './types'

export const SHAPE_KINDS = ['rect', 'rounded-rect', 'circle', 'ellipse', 'triangle', 'polygon', 'star', 'arrow', 'line', 'divider', 'progress-bar', 'counter', 'heart', 'pie', 'callout', 'path', 'bar-chart', 'badge', 'line-chart', 'donut-chart'] as const
export type ShapeKind = (typeof SHAPE_KINDS)[number]

export const SHAPE_KIND_LABELS: Record<ShapeKind, string> = {
  rect: 'Rectangle',
  'rounded-rect': 'Rounded rectangle',
  circle: 'Circle',
  ellipse: 'Ellipse',
  triangle: 'Triangle',
  polygon: 'Polygon',
  star: 'Star',
  arrow: 'Arrow',
  line: 'Line',
  divider: 'Divider',
  'progress-bar': 'Progress bar',
  counter: 'Animated counter',
  heart: 'Heart',
  pie: 'Pie / ring',
  callout: 'Callout bubble',
  path: 'Drawn path',
  'bar-chart': 'Bar chart',
  badge: 'Badge',
  'line-chart': 'Line chart',
  'donut-chart': 'Donut chart',
}

/** Most shape layers a project may hold (keeps the saved settings and the export small). */
export const MAX_SHAPES = 24

const SHAPE_ANIMATIONS: PreviewAnimationId[] = ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'pop']

export interface ShapeLayer {
  id: string
  kind: ShapeKind
  visible: boolean
  /** Centre of the shape as 0..1 fractions of the frame's width / height. */
  x: number
  y: number
  /** Size as a fraction of the frame's WIDTH (height too, so a square shape stays square in every aspect ratio). */
  width: number
  height: number
  /** Clockwise degrees about the centre, -180..180. */
  rotation: number
  opacity: number
  /** CSS colour, or `none`. For a counter this is the text colour; for a progress bar the bar colour. */
  fill: string
  /** CSS colour, or `none`. */
  stroke: string
  /** Stroke width in px of a 1080-pixel short side. */
  strokeWidth: number
  /** Rounded rectangle corner radius as a fraction of the shape's shorter side (0..0.5). */
  cornerRadius: number
  /** Polygon sides / star points (3..12). */
  points: number
  /** Star: inner radius as a fraction of the outer one (0.2..0.9). */
  innerRatio: number
  /** First frame the shape is visible (0 = from the start) and the last (absent = to the end). */
  startFrame: number
  endFrame?: number
  /** The same entrances the other layers use. */
  animation: PreviewAnimationId
  animationDelay: number
  /** Stroke draws itself (SVG path-draw): frames it takes, counted from start + delay. Absent/0 = drawn at once. */
  drawIn?: number
  /** Drawn above the text layers instead of behind them. */
  front?: boolean
  /** The customer locked it: it is never dragged, resized, rotated, aligned or auto-placed until unlocked. Optional so saved projects restore unchanged. */
  locked?: boolean
  /** Values the shape takes at chosen moments (move, size, fade, tilt); same model as the other layers. Optional. */
  keyframes?: LayerKeyframe[]
  /** Motion blur or a trail while the shape moves (keyframes). Optional; absent = none. */
  motionBlur?: MotionBlurSettings
  /** Progress bar: the track colour behind the bar, and the percentage it fills to (0..100). */
  trackColor?: string
  value?: number
  /** Counter: the numbers it counts between, decimals, prefix / suffix and font. */
  from?: number
  to?: number
  decimals?: number
  prefix?: string
  suffix?: string
  /** Counter text size as a fraction of the frame width, weight 100..900, and an optional font family. */
  fontSize?: number
  fontWeight?: number
  fontFamily?: string
  /** `path` kind: a preset curve (PATH_PRESETS id) or your own SVG path data (`pathData`, M/L/H/V/C/S/Q/T/A/Z commands). The path is fitted to width x height. */
  pathPreset?: PathPresetId
  pathData?: string
  /** `bar-chart`: the bars' heights as 0..100 (2..8 bars). `pie`: use `value` (0..100) for how much of the circle is filled. */
  values?: number[]
  /** The shape travels along an SVG path (motion along a path). Frame-driven and deterministic. Optional; absent = stays put. */
  motionPath?: ShapeMotionPath
  /** Charts: category labels under the bars / points / legend (max 8, each up to 18 characters), value labels on top, and a value axis (0 / 50 / 100). Label size is `fontSize` (fraction of the frame width). */
  labels?: string[]
  showValues?: boolean
  showAxis?: boolean
  /** Charts and badge: label colour (badge: the text colour). */
  textColor?: string
  /** Badge: the text, the form (pill, ribbon, seal). The text is fitted into the form by the shared text layout engine. */
  badgeText?: string
  badgeStyle?: BadgeStyle
  /** Charts: more data series drawn next to `values` (grouped bars / extra lines, max 3), the first series' name for the legend, the legend switch (default on with 2+ series) and an axis that fits the data. */
  series?: ChartSeries[]
  seriesName?: string
  showLegend?: boolean
  /** The value axis grows to the largest value with round ticks (it always does when a value is above 100; without this a chart whose values are all 0..100 keeps the fixed 0 / 50 / 100 axis). */
  autoScale?: boolean
  /** Mask: this shape clips the layer with this id (a video layer, a Lottie clip) instead of being drawn; the shape's own draw-in reveals the layer. */
  maskTarget?: string
}

/** `maskTarget` value that clips the main picture / footage (the background of the video) instead of an overlay layer. */
export const MASK_MAIN_TARGET = '__main__'
export const BADGE_STYLES = ['pill', 'ribbon', 'seal'] as const
export type BadgeStyle = (typeof BADGE_STYLES)[number]
export const CHART_KINDS: readonly ShapeKind[] = ['bar-chart', 'line-chart', 'donut-chart']
export const isChartKind = (k: ShapeKind): boolean => CHART_KINDS.includes(k)
export const MAX_CHART_VALUES = 24
/** A donut keeps its legend one slot per slice, so it stays at 8 slices. */
export const MAX_DONUT_VALUES = 8
export const MAX_EXTRA_SERIES = 3
export const MAX_CHART_VALUE = 1e9
/** One more data series of a bar / line chart: one number per category (padded or cut to the first series' count). */
export interface ChartSeries { name: string; values: number[]; color?: string }

export const PATH_PRESETS = {
  wave: { label: 'Wave', d: 'M 0 50 C 15 0, 35 0, 50 50 S 85 100, 100 50' },
  arc: { label: 'Arc', d: 'M 0 100 Q 50 -40 100 100' },
  's-curve': { label: 'S curve', d: 'M 0 0 C 70 0, 30 100, 100 100' },
  zigzag: { label: 'Zigzag', d: 'M 0 0 L 25 100 L 50 0 L 75 100 L 100 0' },
  loop: { label: 'Loop', d: 'M 50 0 C 77.6 0 100 22.4 100 50 C 100 77.6 77.6 100 50 100 C 22.4 100 0 77.6 0 50 C 0 22.4 22.4 0 50 0' },
  check: { label: 'Check mark', d: 'M 0 55 L 35 90 L 100 10' },
  'curve-arrow': { label: 'Curved arrow', d: 'M 0 90 C 20 -10, 80 -10, 95 60 M 80 45 L 95 60 L 108 40' },
} as const
export type PathPresetId = keyof typeof PATH_PRESETS
export const PATH_PRESET_IDS = Object.keys(PATH_PRESETS) as PathPresetId[]
const MOTION_PRESETS: PathPresetId[] = ['wave', 'arc', 's-curve', 'zigzag', 'loop']

/** Motion along a path: the path (preset or custom) is stretched over `dx` x `dy` of the frame (fractions of its width / height), and the shape moves from the path's start to its end. */
export interface ShapeMotionPath {
  preset: PathPresetId | 'custom'
  /** Custom path data when preset is 'custom'. */
  d?: string
  /** Size of the path as fractions of the frame width / height (the shape starts at its own x/y = the path's first point). */
  dx: number
  dy: number
  /** Frames after the shape appears (start + entrance delay) before it starts moving, and how many frames the trip takes. */
  delay: number
  duration: number
  /** Turn the shape to face the direction of travel. */
  orient?: boolean
  /** Draw the path itself as a thin guide line. */
  showPath?: boolean
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const num = (v: unknown, fallback: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback)
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|rgba?\([0-9.,%\s/]+\)|hsla?\([0-9.,%\sdeg/]+\)|none|transparent|[a-z]{3,20})$/i
/** A colour the exporter can paint: hex, rgb(a), hsl(a), a plain name or none. Anything else (url(), var(), expressions) is refused. */
export const colorOr = (v: unknown, fallback: string): string => (typeof v === 'string' && SAFE_COLOR.test(v.trim()) ? v.trim() : fallback)
const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.trim() ? Array.from(v).filter((ch) => ch.charCodeAt(0) >= 32).join('').slice(0, max) : undefined)
const safeFont = (v: unknown): string | undefined => (typeof v === 'string' && /^[\w\s,'"-]{1,120}$/.test(v) ? v : undefined)

export function defaultShape(kind: ShapeKind, id: string, over: Partial<ShapeLayer> = {}): ShapeLayer {
  const base: ShapeLayer = {
    id, kind, visible: true, x: 0.5, y: 0.5, width: 0.2, height: 0.2, rotation: 0, opacity: 1,
    fill: '#ffffff', stroke: 'none', strokeWidth: 0, cornerRadius: 0.2, points: kind === 'star' ? 5 : 6, innerRatio: 0.45,
    startFrame: 0, animation: 'fade', animationDelay: 0,
  }
  switch (kind) {
    case 'rect': case 'rounded-rect': Object.assign(base, { width: 0.3, height: 0.12 }); break
    case 'ellipse': Object.assign(base, { width: 0.3, height: 0.16 }); break
    case 'arrow': Object.assign(base, { width: 0.22, height: 0.1 }); break
    case 'line': Object.assign(base, { width: 0.3, height: 0.0, fill: 'none', stroke: '#ffffff', strokeWidth: 6, drawIn: 24 }); break
    case 'divider': Object.assign(base, { width: 0.5, height: 0.0, fill: 'none', stroke: '#ffffff', strokeWidth: 3, drawIn: 20 }); break
    case 'progress-bar': Object.assign(base, { width: 0.5, height: 0.03, fill: '#22c55e', trackColor: 'rgba(255,255,255,0.25)', value: 80, drawIn: 45 }); break
    case 'counter': Object.assign(base, { width: 0.3, height: 0.12, fill: '#ffffff', from: 0, to: 100, decimals: 0, prefix: '', suffix: '', fontSize: 0.08, fontWeight: 800, drawIn: 45 }); break
    case 'heart': Object.assign(base, { width: 0.14, height: 0.13 }); break
    case 'pie': Object.assign(base, { width: 0.16, height: 0.16, value: 75, drawIn: 30 }); break
    case 'callout': Object.assign(base, { width: 0.3, height: 0.16, cornerRadius: 0.25 }); break
    case 'path': Object.assign(base, { width: 0.3, height: 0.12, fill: 'none', stroke: '#ffffff', strokeWidth: 6, drawIn: 40, pathPreset: 'wave' }); break
    case 'bar-chart': Object.assign(base, { width: 0.3, height: 0.18, values: [40, 65, 50, 90], drawIn: 40 }); break
    case 'line-chart': Object.assign(base, { width: 0.32, height: 0.18, values: [30, 55, 45, 80, 70], fill: 'none', stroke: '#22c55e', strokeWidth: 5, drawIn: 40 }); break
    case 'donut-chart': Object.assign(base, { width: 0.2, height: 0.2, values: [45, 30, 25], innerRatio: 0.6, drawIn: 40 }); break
    case 'badge': Object.assign(base, { width: 0.26, height: 0.07, fill: '#f59e0b', badgeText: 'NEW', badgeStyle: 'pill', textColor: '#111111', fontWeight: 800, drawIn: undefined }); break
    default: break
  }
  return { ...base, ...over }
}

/** Reads saved data; anything malformed is dropped or clamped rather than trusted. Returns undefined when nothing valid remains. */
export function normalizeShapes(raw: unknown): ShapeLayer[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: ShapeLayer[] = []
  const seen = new Set<string>()
  for (const r of raw.slice(0, MAX_SHAPES)) {
    if (!isRecord(r)) continue
    const kind = (SHAPE_KINDS as readonly string[]).includes(r.kind as string) ? (r.kind as ShapeKind) : null
    if (!kind || typeof r.id !== 'string' || !r.id || seen.has(r.id)) continue
    seen.add(r.id)
    const d = defaultShape(kind, r.id)
    const linear = kind === 'line' || kind === 'divider'
    const s: ShapeLayer = {
      ...d,
      visible: r.visible !== false,
      x: num(r.x, d.x, -0.5, 1.5),
      y: num(r.y, d.y, -0.5, 1.5),
      width: num(r.width, d.width, 0.005, 2),
      height: num(r.height, d.height, linear ? 0 : 0.005, 2),
      rotation: num(r.rotation, 0, -180, 180),
      opacity: num(r.opacity, 1, 0, 1),
      fill: colorOr(r.fill, d.fill),
      stroke: colorOr(r.stroke, d.stroke),
      strokeWidth: num(r.strokeWidth, d.strokeWidth, 0, 80),
      cornerRadius: num(r.cornerRadius, d.cornerRadius, 0, 0.5),
      points: Math.round(num(r.points, d.points, 3, 12)),
      innerRatio: num(r.innerRatio, d.innerRatio, 0.2, 0.9),
      startFrame: Math.round(num(r.startFrame, 0, 0, 360000)),
      animation: SHAPE_ANIMATIONS.includes(r.animation as PreviewAnimationId) ? (r.animation as PreviewAnimationId) : d.animation,
      animationDelay: Math.round(num(r.animationDelay, 0, 0, 3600)),
    }
    if (typeof r.endFrame === 'number' && Number.isFinite(r.endFrame)) s.endFrame = Math.max(s.startFrame, Math.round(clamp(r.endFrame, 0, 360000)))
    if (typeof r.drawIn === 'number' && Number.isFinite(r.drawIn) && r.drawIn > 0) s.drawIn = Math.round(clamp(r.drawIn, 1, 3600))
    else if (r.drawIn === undefined && d.drawIn) s.drawIn = d.drawIn
    else delete s.drawIn
    if (r.front === true) s.front = true
    if (r.locked === true) s.locked = true
    const kfs = normalizeKeyframes(r.keyframes)
    if (kfs) s.keyframes = kfs
    const mb = normalizeMotionBlur(r.motionBlur)
    if (mb) s.motionBlur = mb
    if (kind === 'progress-bar') {
      s.trackColor = colorOr(r.trackColor, d.trackColor ?? 'rgba(255,255,255,0.25)')
      s.value = num(r.value, d.value ?? 80, 0, 100)
    }
    if (kind === 'pie') s.value = num(r.value, d.value ?? 75, 0, 100)
    if (kind === 'path') {
      s.pathPreset = (PATH_PRESET_IDS as string[]).includes(r.pathPreset as string) ? (r.pathPreset as PathPresetId) : 'wave'
      const pd = safePathData(r.pathData)
      if (pd) s.pathData = pd
    }
    if (isChartKind(kind)) {
      const cap = kind === 'donut-chart' ? MAX_DONUT_VALUES : MAX_CHART_VALUES
      const vals = Array.isArray(r.values) ? r.values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).slice(0, cap).map((v) => clamp(v, 0, MAX_CHART_VALUE)) : []
      s.values = vals.length >= 2 ? vals : d.values
      const labels = Array.isArray(r.labels) ? r.labels.slice(0, cap).map((l) => text(l, 18) ?? '') : []
      if (labels.some(Boolean)) s.labels = labels
      if (kind !== 'donut-chart' && Array.isArray(r.series)) {
        const n = s.values!.length
        const extra: ChartSeries[] = []
        for (const sr of r.series) {
          if (extra.length >= MAX_EXTRA_SERIES) break
          if (!isRecord(sr) || !Array.isArray(sr.values)) continue
          const v = sr.values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).map((x) => clamp(x, 0, MAX_CHART_VALUE))
          if (!v.length) continue
          const item: ChartSeries = { name: text(sr.name, 18) ?? '', values: Array.from({ length: n }, (_, i) => v[i] ?? 0) }
          if (sr.color !== undefined) item.color = colorOr(sr.color, '#3b82f6')
          extra.push(item)
        }
        if (extra.length) s.series = extra
        const sn = text(r.seriesName, 18)
        if (sn) s.seriesName = sn
        if (r.showLegend === false) s.showLegend = false
      }
      if (r.autoScale === true && kind !== 'donut-chart') s.autoScale = true
      if (r.showValues === true) s.showValues = true
      if (r.showAxis === true && kind !== 'donut-chart') s.showAxis = true
      if (r.textColor !== undefined) s.textColor = colorOr(r.textColor, '#ffffff')
      s.fontSize = num(r.fontSize, 0.022, 0.008, 0.08)
      s.fontWeight = Math.round(num(r.fontWeight, 600, 100, 900) / 100) * 100
      const fam = safeFont(r.fontFamily)
      if (fam) s.fontFamily = fam
      if (s.suffix === undefined) { const sx = text(r.suffix, 6); if (sx) s.suffix = sx }
    }
    if (kind === 'badge') {
      s.badgeText = text(r.badgeText, 40) ?? d.badgeText
      s.badgeStyle = (BADGE_STYLES as readonly string[]).includes(r.badgeStyle as string) ? (r.badgeStyle as BadgeStyle) : 'pill'
      s.textColor = colorOr(r.textColor, d.textColor ?? '#111111')
      s.fontWeight = Math.round(num(r.fontWeight, 800, 100, 900) / 100) * 100
      const fam = safeFont(r.fontFamily)
      if (fam) s.fontFamily = fam
      delete s.drawIn
    }
    // A mask follows a real outline or its box; a text/bar/chart kind is clipped by its box. Only a plain id is kept.
    if (typeof r.maskTarget === 'string' && /^[\w.-]{1,80}$/.test(r.maskTarget) && r.maskTarget !== s.id) s.maskTarget = r.maskTarget
    const mp = normalizeMotionPath(r.motionPath)
    if (mp) s.motionPath = mp
    if (kind === 'counter') {
      s.from = num(r.from, d.from ?? 0, -1e9, 1e9)
      s.to = num(r.to, d.to ?? 100, -1e9, 1e9)
      s.decimals = Math.round(num(r.decimals, 0, 0, 4))
      s.prefix = text(r.prefix, 12) ?? ''
      s.suffix = text(r.suffix, 12) ?? ''
      s.fontSize = num(r.fontSize, d.fontSize ?? 0.08, 0.01, 0.5)
      s.fontWeight = Math.round(num(r.fontWeight, 800, 100, 900) / 100) * 100
      const fam = safeFont(r.fontFamily)
      if (fam) s.fontFamily = fam
    }
    out.push(s)
  }
  return out.length ? out : undefined
}

const PATH_CHARS = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$/
/** Custom SVG path data: only path commands and numbers, at most 2000 characters, and it must measure as a real path. */
export function safePathData(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const d = v.trim()
  if (!d || d.length > 2000 || !PATH_CHARS.test(d) || !/^[Mm]/.test(d)) return undefined
  try { const len = getLength(d); return Number.isFinite(len) && len > 0 ? d : undefined } catch { return undefined }
}

export function normalizeMotionPath(raw: unknown): ShapeMotionPath | undefined {
  if (!isRecord(raw)) return undefined
  const custom = raw.preset === 'custom' ? safePathData(raw.d) : undefined
  const preset: PathPresetId | 'custom' | null = custom ? 'custom' : (MOTION_PRESETS as string[]).includes(raw.preset as string) ? (raw.preset as PathPresetId) : (PATH_PRESET_IDS as string[]).includes(raw.preset as string) ? (raw.preset as PathPresetId) : null
  if (!preset) return undefined
  const m: ShapeMotionPath = { preset, dx: num(raw.dx, 0.3, -1.5, 1.5), dy: num(raw.dy, 0.1, -1.5, 1.5), delay: Math.round(num(raw.delay, 0, 0, 3600)), duration: Math.max(1, Math.round(num(raw.duration, 60, 1, 3600))) }
  if (custom) m.d = custom
  if (raw.orient === true) m.orient = true
  if (raw.showPath === true) m.showPath = true
  return m
}

// ── geometry ─────────────────────────────────────────────────────────────────────────────────────────────────
export interface ShapeGeometry {
  /** SVG path in px, drawn at (0,0) of a box `width` x `height` px. Empty for counters and progress bars (drawn from boxes / text). */
  d: string
  /** Box size in px at the composition's size. */
  width: number
  height: number
  /** Total path length, for the path-draw. */
  length: number
  /** Stroke width in px at this composition. */
  strokePx: number
}

const px = (n: number) => Math.max(0.5, Math.round(n * 100) / 100)

/** Pixels per stroke unit: the stroke width is given for a 1080-pixel short side. */
export const strokeScale = (compW: number, compH: number) => Math.min(compW, compH) / 1080

/** The path data of a `path` shape, fitted to the box at the origin. */
function fitPathToBox(d: string, w: number, h: number): string {
  const bb = getBoundingBox(d)
  const moved = translatePath(d, -bb.x1, -bb.y1)
  return scalePath(moved, bb.width > 0 ? w / bb.width : 1, bb.height > 0 ? h / bb.height : 1)
}

/** Callout: a rounded bubble with a small tail at the bottom-left, inside the w x h box (the tail takes the lowest 22%). */
function calloutPath(w: number, h: number, cornerRadius: number): string {
  const bh = h * 0.78
  const r = Math.min(w, bh) * Math.min(0.5, Math.max(0, cornerRadius))
  const t0 = Math.min(w - r, r + w * 0.08), t1 = t0 + Math.min(w * 0.14, w - 2 * r)
  const f = (n: number) => Math.round(n * 100) / 100
  return `M ${f(r)} 0 H ${f(w - r)} Q ${f(w)} 0 ${f(w)} ${f(r)} V ${f(bh - r)} Q ${f(w)} ${f(bh)} ${f(w - r)} ${f(bh)} H ${f(t1)} L ${f(t0 - w * 0.02)} ${f(h)} L ${f(t0)} ${f(bh)} H ${f(r)} Q 0 ${f(bh)} 0 ${f(bh - r)} V ${f(r)} Q 0 0 ${f(r)} 0 Z`
}

/** Badge outline in the w x h box: a pill (fully rounded ends) or a ribbon (square left end, swallow-tail right end). */
export function badgePath(style: BadgeStyle, w: number, h: number): string {
  const f = (n: number) => Math.round(n * 100) / 100
  if (style === 'ribbon') { const n = Math.min(h * 0.4, w / 3); return `M 0 0 H ${f(w)} L ${f(w - n)} ${f(h / 2)} L ${f(w)} ${f(h)} H 0 Z` }
  const r = Math.min(w, h) / 2
  return `M ${f(r)} 0 H ${f(w - r)} A ${f(r)} ${f(r)} 0 0 1 ${f(w - r)} ${f(h)} H ${f(r)} A ${f(r)} ${f(r)} 0 0 1 ${f(r)} 0 Z`
}

/** `pieProgress` (0..1) scales the pie's filled share while it animates in; ignored by every other kind. */
export function buildShapeGeometry(s: ShapeLayer, compW: number, compH: number, pieProgress = 1): ShapeGeometry {
  const linear = s.kind === 'line' || s.kind === 'divider'
  let w = px(s.width * compW)
  let h = linear ? 0 : px(s.height * compW)
  if (s.kind === 'circle') w = h = Math.min(w, h)
  const strokePx = s.stroke !== 'none' ? s.strokeWidth * strokeScale(compW, compH) : 0
  let native: { path: string; width: number; height: number } | null = null
  switch (s.kind) {
    case 'rect': native = makeRect({ width: w, height: h }); break
    case 'rounded-rect': native = makeRect({ width: w, height: h, cornerRadius: Math.min(w, h) * s.cornerRadius }); break
    case 'circle': native = makeCircle({ radius: Math.min(w, h) / 2 }); break
    case 'ellipse': native = makeEllipse({ rx: w / 2, ry: h / 2 }); break
    case 'triangle': native = makeTriangle({ length: w, direction: 'up' }); break
    case 'polygon': native = makePolygon({ points: s.points, radius: Math.min(w, h) / 2 }); break
    case 'star': native = makeStar({ points: s.points, outerRadius: Math.min(w, h) / 2, innerRadius: (Math.min(w, h) / 2) * s.innerRatio }); break
    case 'arrow': native = makeArrow({ length: w, headWidth: h, headLength: Math.min(w * 0.4, h * 1.2), shaftWidth: h * 0.4, direction: 'right' }); break
    case 'heart': native = makeHeart({ height: Math.max(1, h) }); break
    case 'pie': {
      const pie = makePie({ radius: Math.min(w, h) / 2, progress: Math.max(0.0001, Math.min(1, ((s.value ?? 75) / 100) * pieProgress)) })
      const pw = Math.min(w, h)
      return { d: pie.path, width: pw, height: pw, length: getLength(pie.path), strokePx }
    }
    case 'callout': { const d = calloutPath(w, h, s.cornerRadius); return { d, width: w, height: h, length: getLength(d), strokePx } }
    case 'path': {
      const base = s.pathData ?? PATH_PRESETS[s.pathPreset ?? 'wave'].d
      const d = fitPathToBox(base, w, Math.max(1, h))
      return { d, width: w, height: Math.max(1, h), length: getLength(d), strokePx }
    }
    case 'bar-chart': case 'line-chart': case 'donut-chart': return { d: '', width: w, height: h, length: 0, strokePx }
    case 'badge': {
      const style = s.badgeStyle ?? 'pill'
      if (style === 'seal') {
        const side = Math.min(w, h)
        const star = makeStar({ points: 14, outerRadius: side / 2, innerRadius: (side / 2) * 0.88 })
        const d = scalePath(star.path, star.width > 0 ? side / star.width : 1, star.height > 0 ? side / star.height : 1)
        return { d, width: side, height: side, length: getLength(d), strokePx }
      }
      const d = badgePath(style, w, h)
      return { d, width: w, height: h, length: getLength(d), strokePx }
    }
    case 'line': case 'divider': return { d: `M 0 0 L ${w} 0`, width: w, height: 0, length: w, strokePx }
    default: return { d: '', width: w, height: h, length: 0, strokePx }
  }
  // Fit the native shape to the box exactly (so non-square sizes fill it), then measure.
  const d = scalePath(native.path, native.width > 0 ? w / native.width : 1, native.height > 0 ? h / native.height : 1)
  return { d, width: w, height: h, length: getLength(d), strokePx }
}

// ── frame-driven numbers ─────────────────────────────────────────────────────────────────────────────────────
export interface ShapeTimeline {
  visible: boolean
  /** 0..1 how much of the stroke is drawn (1 when the shape has no path-draw). */
  draw: number
  strokeDasharray?: string
  strokeDashoffset?: number
  /** 0..1 for progress-bar fill / counter progress (eased). */
  progress: number
  /** The counter's current number (before formatting). */
  counter: number
}

const clamp01 = (v: number) => clamp(Number.isFinite(v) ? v : 0, 0, 1)
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3)

/** Everything that depends on the frame. `frame` is the main video's own frame (intro excluded), like every other layer. */
export function shapeTimeline(s: ShapeLayer, frame: number, geometry?: ShapeGeometry): ShapeTimeline {
  const visible = s.visible && frame >= s.startFrame && (s.endFrame === undefined || frame <= s.endFrame)
  const t0 = s.startFrame + s.animationDelay
  const span = s.drawIn && s.drawIn > 0 ? s.drawIn : 0
  const raw = span ? (frame - t0) / span : 1
  const p = span ? clamp01(raw) : 1
  const eased = easeOutCubic(p)
  let strokeDasharray: string | undefined
  let strokeDashoffset: number | undefined
  if (span && geometry && geometry.d && (s.kind !== 'progress-bar' && s.kind !== 'counter' && !isChartKind(s.kind) && s.kind !== 'badge')) {
    const e = evolvePath(eased, geometry.d)
    strokeDasharray = e.strokeDasharray
    strokeDashoffset = e.strokeDashoffset
  }
  const from = s.from ?? 0
  const to = s.to ?? 100
  return { visible, draw: eased, strokeDasharray, strokeDashoffset, progress: eased, counter: from + (to - from) * eased }
}

/** The counter's text: rounded to `decimals`, with grouping, prefix and suffix. */
export function formatCounter(s: Pick<ShapeLayer, 'decimals' | 'prefix' | 'suffix'>, value: number): string {
  const d = s.decimals ?? 0
  const rounded = Number(value.toFixed(d))
  const body = rounded.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
  return `${s.prefix ?? ''}${body}${s.suffix ?? ''}`
}

/** A unique id for a new shape layer. */
export function nextShapeId(existing: readonly Pick<ShapeLayer, 'id'>[], kind: ShapeKind): string {
  const used = new Set(existing.map((s) => s.id))
  for (let i = 1; i < 1000; i++) {
    const id = `shape-${kind}-${i}`
    if (!used.has(id)) return id
  }
  return `shape-${kind}-${Date.now()}`
}

/** Entrance for the shape's own animation, shaped like a PreviewLayer so `entranceFor` can run it. */
export function shapeAsEntranceLayer(s: ShapeLayer) {
  return { id: s.id, startFrame: s.startFrame, animationDelay: s.animationDelay, animation: s.animation } as import('./types').PreviewLayer
}

// ── motion along a path ──────────────────────────────────────────────────────────────────────────────────────
export interface MotionPathState {
  /** Offset from the shape's own position, in composition px. */
  x: number
  y: number
  /** Degrees to add to the rotation when `orient` is on (0 otherwise). */
  rotation: number
  /** 0..1 how far along the path (eased). */
  progress: number
}

const NO_MOTION: MotionPathState = { x: 0, y: 0, rotation: 0, progress: 0 }
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)

/** The path of a shape's motion in composition px, starting at the path's first point (so offsets are relative to it). */
export function motionPathPx(m: ShapeMotionPath, compW: number, compH: number): string {
  const base = m.preset === 'custom' ? (m.d ?? PATH_PRESETS.arc.d) : PATH_PRESETS[m.preset].d
  const bb = getBoundingBox(base)
  const sx = bb.width > 0 ? (m.dx * compW) / bb.width : 1
  const sy = bb.height > 0 ? (m.dy * compH) / bb.height : 1
  return scalePath(base, sx, sy)
}

/** Where along its path the shape is at `frame` (the main video's frame). Pure and deterministic: the Player and the export agree. */
export function motionPathState(s: Pick<ShapeLayer, 'startFrame' | 'animationDelay' | 'motionPath'>, frame: number, compW: number, compH: number): MotionPathState {
  const m = s.motionPath
  if (!m) return NO_MOTION
  const d = motionPathPx(m, compW, compH)
  const len = getLength(d)
  if (!(len > 0)) return NO_MOTION
  const raw = (frame - (s.startFrame + s.animationDelay + m.delay)) / m.duration
  const p = easeInOut(clamp01(raw))
  const at = getPointAtLength(d, p * len)
  const from = getPointAtLength(d, 0)
  let rotation = 0
  if (m.orient) {
    const tan = getTangentAtLength(d, p * len)
    if (tan) rotation = (Math.atan2(tan.y, tan.x) * 180) / Math.PI
  }
  return { x: at.x - from.x, y: at.y - from.y, rotation, progress: p }
}
