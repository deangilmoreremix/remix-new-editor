/**
 * Optional typography for a text layer: tracking, line spacing, letter case, text opacity, outline, shadow, gradient fill, a rounded
 * multi-line background box, a manual font size, a "fit text" switch and a nine-point anchor.
 *
 * Every field is optional and an absent field means exactly what the layer did before this existed, so saved projects draw identically.
 * Sizes are stored in em (fractions of the font size) so they scale with the text and with the frame shape; the inspector shows them in
 * friendlier units.
 *
 * Geometry-affecting fields (tracking, line spacing, case, manual size, fit, anchor, and the background's padding) are read by
 * `layerTextLayout`/`toBox` in `presets.ts`, so the selection box, collision checks and the drawn text all use one measured layout.
 * Drawing-only fields (opacity, outline, shadow, gradient) are turned into CSS by `typographyCss` and drawn by the composition and the
 * editor stage through the same function, so preview and export read the same style.
 */
import { createRoundedTextBox } from '@remotion/rounded-text-box'

export type TextCase = 'upper' | 'lower' | 'title'
export const TEXT_CASES: readonly TextCase[] = ['upper', 'lower', 'title']

/** Which point of the text block the layer's x/y refers to. Absent = the historical behavior (horizontally centered, top edge unless `verticalAlign`). */
export type TextAnchor =
  | 'top-left' | 'top-center' | 'top-right'
  | 'middle-left' | 'center' | 'middle-right'
  | 'bottom-left' | 'bottom-center' | 'bottom-right'
export const TEXT_ANCHORS: readonly TextAnchor[] = [
  'top-left', 'top-center', 'top-right',
  'middle-left', 'center', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right',
]

export interface TextOutline {
  color: string
  /** Visible outline thickness, em of the font size. */
  width: number
}
export interface TextShadow {
  color: string
  /** Offset toward the lower right, em of the font size. */
  distance: number
  /** Blur radius, em of the font size. */
  softness: number
}
export interface TextBackground {
  color: string
  /** 0..1 */
  opacity: number
  /** Space around the text, em of the font size (horizontal; vertical is 60% of it). */
  padding: number
  /** Corner radius, em of the font size. */
  radius: number
}
export interface TextGradient {
  from: string
  to: string
  /** CSS angle in degrees (90 = left to right). */
  angle: number
}

export interface LayerTypography {
  /** Extra tracking added to the role's own, em (0.05 = 5%). */
  letterSpacing?: number
  /** Line height as a multiple of the font size; replaces the role's own. */
  lineHeight?: number
  textCase?: TextCase
  /** Opacity of the text (and its outline/shadow) only, 0..1; the background and the layer's own opacity are separate. */
  textOpacity?: number
  outline?: TextOutline
  shadow?: TextShadow
  background?: TextBackground
  gradient?: TextGradient
  /** Manual font size in px for a 1080-px-tall frame (scaled to the real frame height); replaces the size set by the layer's scale. */
  fontSizePx?: number
  /** false = the text keeps its size even when it does not fit (no automatic shrinking). Absent/true = shrink to fit, as before. */
  fitText?: boolean
  anchor?: TextAnchor
  /** Own font weight (100..900 in steps of 100) for this layer; replaces the role's (and the brand's) weight. Absent = as before. */
  fontWeight?: number
  /** true = italic face. Absent = the role's / brand's own style. */
  italic?: boolean
  /** Extra space before every paragraph after the first (a paragraph = text between line breaks), em of the font size. Absent = none. */
  paragraphSpacing?: number
}

export const REFERENCE_FRAME_HEIGHT = 1080

/** True when the outline of this typography is drawn by an UNDERLAY copy of the text (gradient text). See `outlineUnderlayCss`. */
export function needsOutlineUnderlay(t: LayerTypography | undefined): boolean {
  return Boolean(t?.outline && t.gradient)
}

/** The opacity the text group is faded with, or undefined when the text is opaque. See `TextOpacityGroup`. */
export function textGroupOpacity(t: LayerTypography | undefined): number | undefined {
  return t?.textOpacity !== undefined && t.textOpacity < 1 ? t.textOpacity : undefined
}

/** The role's default soft shadow as a filter (blur radius halved: a filter takes a standard deviation), for text that cannot carry a text-shadow. */
const DEFAULT_DROP_SHADOW = 'drop-shadow(0px 2px 7px rgba(0,0,0,.55)) drop-shadow(0px 1px 1px rgba(0,0,0,.6))'

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const color = (v: unknown): string | undefined => (typeof v === 'string' && HEX.test(v.trim()) ? v.trim() : undefined)

/** Reads saved typography defensively: anything malformed is dropped, an empty result is `undefined` (so a layer without it serializes as before). */
export function normalizeTypography(raw: unknown): LayerTypography | undefined {
  if (!isRecord(raw)) return undefined
  const out: LayerTypography = {}
  const ls = num(raw.letterSpacing, -0.2, 1)
  if (ls !== undefined && ls !== 0) out.letterSpacing = ls
  const lh = num(raw.lineHeight, 0.6, 3)
  if (lh !== undefined) out.lineHeight = lh
  if (typeof raw.textCase === 'string' && (TEXT_CASES as readonly string[]).includes(raw.textCase)) out.textCase = raw.textCase as TextCase
  const op = num(raw.textOpacity, 0, 1)
  if (op !== undefined && op < 1) out.textOpacity = op
  if (isRecord(raw.outline)) {
    const c = color(raw.outline.color)
    const w = num(raw.outline.width, 0, 0.4)
    if (c && w !== undefined && w > 0) out.outline = { color: c, width: w }
  }
  if (isRecord(raw.shadow)) {
    const c = color(raw.shadow.color)
    const d = num(raw.shadow.distance, 0, 1)
    const s = num(raw.shadow.softness, 0, 1.5)
    if (c && d !== undefined && s !== undefined) out.shadow = { color: c, distance: d, softness: s }
  }
  if (isRecord(raw.background)) {
    const c = color(raw.background.color)
    const o = num(raw.background.opacity, 0, 1)
    const p = num(raw.background.padding, 0, 2)
    const r = num(raw.background.radius, 0, 2)
    if (c && o !== undefined && o > 0) out.background = { color: c, opacity: o, padding: p ?? 0.3, radius: r ?? 0.3 }
  }
  if (isRecord(raw.gradient)) {
    const a = color(raw.gradient.from)
    const b = color(raw.gradient.to)
    const ang = num(raw.gradient.angle, -360, 360)
    if (a && b) out.gradient = { from: a, to: b, angle: ang ?? 90 }
  }
  const fs = num(raw.fontSizePx, 8, 600)
  if (fs !== undefined) out.fontSizePx = Math.round(fs * 10) / 10
  if (raw.fitText === false) out.fitText = false
  const fw = num(raw.fontWeight, 100, 900)
  if (fw !== undefined) out.fontWeight = Math.min(900, Math.max(100, Math.round(fw / 100) * 100))
  if (raw.italic === true) out.italic = true
  const ps = num(raw.paragraphSpacing, 0, 2)
  if (ps !== undefined && ps > 0) out.paragraphSpacing = Math.round(ps * 1000) / 1000
  if (typeof raw.anchor === 'string' && (TEXT_ANCHORS as readonly string[]).includes(raw.anchor)) out.anchor = raw.anchor as TextAnchor
  return Object.keys(out).length ? out : undefined
}

/** True when nothing in it changes how the layer is drawn. */
export function isNeutralTypography(t: LayerTypography | undefined): boolean {
  return !t || Object.keys(t).length === 0
}

/** Merges a patch; a `null` field removes it. Returns undefined when nothing is left, so the layer serializes as an untouched one. */
export function patchTypography(current: LayerTypography | undefined, patch: { [K in keyof LayerTypography]?: LayerTypography[K] | null }): LayerTypography | undefined {
  const next: Record<string, unknown> = { ...(current ?? {}) }
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === undefined) delete next[k]
    else next[k] = v
  }
  return normalizeTypography(next)
}

// ── Case ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Capitalizes the first letter of every word and leaves the rest alone (so "HVAC" and "iPhone" keep their own capitals). */
export function titleCase(text: string): string {
  return text.replace(/(^|[\s\-–—(\["“'])(\p{L})/gu, (_m, lead: string, ch: string) => lead + ch.toLocaleUpperCase())
}
export function applyTextCase(text: string, textCase: TextCase | undefined): string {
  if (!textCase || !text) return text
  if (textCase === 'upper') return text.toLocaleUpperCase()
  if (textCase === 'lower') return text.toLocaleLowerCase()
  return titleCase(text)
}

// ── Metrics the layout reads ─────────────────────────────────────────────────────────────────────────────────────────────────

/** The font size in px the layer is laid out at before fitting: the manual size (scaled to the frame) or the one its scale gives. */
export function layerFontPx(layer: { scale: number; typography?: LayerTypography }, frameHeight: number, scaleClamped: number): number {
  const manual = layer.typography?.fontSizePx
  if (manual !== undefined) return Math.max(1, Math.round((manual / REFERENCE_FRAME_HEIGHT) * frameHeight))
  return Math.round(scaleClamped * frameHeight)
}

export const effectiveLetterSpacingEm = (roleEm: number, t: LayerTypography | undefined): number => roleEm + (t?.letterSpacing ?? 0)
/** Space between paragraphs in px for this layer at a font size (0 when none is set). */
export const paragraphGapPx = (t: LayerTypography | undefined, fontSizePx: number): number => (t?.paragraphSpacing ? t.paragraphSpacing * fontSizePx : 0)
export const effectiveLineHeight = (roleLineHeight: number, t: LayerTypography | undefined): number => t?.lineHeight ?? roleLineHeight

/** Horizontal part of an anchor: where the layer's x sits on the text block. */
export function anchorH(anchor: TextAnchor | undefined): 'left' | 'center' | 'right' {
  if (!anchor) return 'center'
  return anchor.endsWith('left') ? 'left' : anchor.endsWith('right') ? 'right' : 'center'
}
/** Vertical part of an anchor, or undefined when the layer has none (then `verticalAlign` decides). */
export function anchorV(anchor: TextAnchor | undefined): 'top' | 'middle' | 'bottom' | undefined {
  if (!anchor) return undefined
  return anchor.startsWith('top') ? 'top' : anchor.startsWith('bottom') ? 'bottom' : 'middle'
}

/** Padding of the background in px for a font size (horizontal, vertical). */
export function backgroundPaddingPx(bg: TextBackground | undefined, fontSizePx: number): { x: number; y: number } {
  if (!bg) return { x: 0, y: 0 }
  const x = bg.padding * fontSizePx
  return { x, y: x * 0.6 }
}

/** Outline/shadow bleed outside the text box, px (used for the pixel-exact checks; the layout box stays the text's own). */
export function decorationBleedPx(t: LayerTypography | undefined, fontSizePx: number): { x: number; y: number } {
  if (!t) return { x: 0, y: 0 }
  const o = t.outline ? t.outline.width * fontSizePx : 0
  const sh = t.shadow ? t.shadow.distance * fontSizePx + t.shadow.softness * fontSizePx : 0
  return { x: Math.ceil(o + sh), y: Math.ceil(o + sh) }
}

// ── Drawing ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The CSS the typography adds on top of the role's own text style. `ink` (composition px) places a gradient on the glyph extent when the
 * text element is wider than its text.
 */
/**
 * `background-clip: text` only paints inside the element's own box, so a descender or diacritic that hangs below a tight line box (Arabic tails, "g", "y")
 * lost its gradient and showed the outline colour (measured: 696 red pixels beyond the glyphs in the mixed-direction gradient case). The box gets bottom
 * padding for the overflow, cancelled by an equal negative margin, so the text does not move.
 */
export const GRADIENT_OVERFLOW_EM = 0.35
export function gradientOverflowPx(fontSizePx: number): number { return Math.round(fontSizePx * GRADIENT_OVERFLOW_EM * 100) / 100 }
export function gradientOverflowCss(fontSizePx: number): Record<string, string> {
  const px = gradientOverflowPx(fontSizePx)
  return { paddingBottom: `${px}px`, marginBottom: `${-px}px` }
}

export function typographyCss(
  t: LayerTypography | undefined,
  fontSizePx: number,
  defaultShadow: string,
  ink?: { offsetLeftPx: number; widthPx: number; heightPx: number; scale?: number },
  /** The outline and the shadow are drawn by a true-stroke SVG copy under the text (`OutlineStrokeUnderlay`): the text itself carries neither. */
  strokeUnderlay?: boolean,
): Record<string, string | number> {
  const css: Record<string, string | number> = {}
  if (!t) return css
  if (strokeUnderlay && t.outline) {
    css.textShadow = 'none'
    if (t.gradient) {
      const g = t.gradient
      css.backgroundImage = `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`
      css.WebkitBackgroundClip = 'text'
      css.backgroundClip = 'text'
      css.WebkitTextFillColor = 'transparent'
      css.color = 'transparent'
      Object.assign(css, gradientOverflowCss(fontSizePx))
      if (ink) {
        const k = ink.scale ?? 1
        css.backgroundRepeat = 'no-repeat'
        css.backgroundSize = `${(ink.widthPx * k).toFixed(2)}px ${(ink.heightPx * k + gradientOverflowPx(fontSizePx)).toFixed(2)}px`
        css.backgroundPosition = `${(ink.offsetLeftPx * k).toFixed(2)}px 0px`
      }
    }
    return css
  }
  // The text's own opacity is NOT set here: the exporter fades each draw operation (text, every shadow of a ring) on its own, so a text with a
  // ring or a shadow came out far brighter than the preview. The caller wraps the text in `TextOpacityGroup` instead, which the exporter
  // composes as one group (verified in the real export, slice-typo2.md), so a translucent text has the same ring, shadow and gradient as an opaque one.
  const sh = t.shadow
  const offset = sh ? sh.distance * fontSizePx * 0.7071 : 0
  const hasCustom = Boolean(sh && !(sh.distance === 0 && sh.softness === 0))
  if (t.gradient) {
    // Text clipped to a gradient has a text-shadow painted over the gradient by the exporter: the shadow becomes a filter on the element
    // (drawn correctly by both). The outline of gradient text is drawn by an underlay copy of the text (`outlineUnderlayCss`).
    css.textShadow = 'none'
    const drop = sh ? (hasCustom ? `drop-shadow(${offset.toFixed(2)}px ${offset.toFixed(2)}px ${(sh.softness * fontSizePx).toFixed(2)}px ${sh.color})` : null) : defaultShadow === 'none' ? null : DEFAULT_DROP_SHADOW
    if (drop) css.filter = drop
  } else {
    // Shadows are layered: the outline ring first (on top), then the drop shadow, then (when there is none) the role's default.
    // An outline is a ring of hard shadows around every letter. (A text stroke would be the obvious choice, but the exporter draws
    // its joins as miters, which leave long spikes on letters like "e"; a ring is round and is drawn the same in preview and export.)
    const shadows: string[] = []
    if (t.outline) {
      const r = t.outline.width * fontSizePx
      const steps = r <= 2 ? 8 : r <= 6 ? 16 : 24
      for (let i = 0; i < steps; i += 1) {
        const a = (2 * Math.PI * i) / steps
        shadows.push(`${(r * Math.cos(a)).toFixed(2)}px ${(r * Math.sin(a)).toFixed(2)}px 0px ${t.outline.color}`)
      }
    }
    if (sh) {
      if (hasCustom) shadows.push(`${offset.toFixed(2)}px ${offset.toFixed(2)}px ${(sh.softness * fontSizePx).toFixed(2)}px ${sh.color}`)
    } else if (defaultShadow && defaultShadow !== 'none') shadows.push(defaultShadow)
    css.textShadow = shadows.length ? shadows.join(', ') : 'none'
  }
  if (t.gradient) {
    const g = t.gradient
    css.backgroundImage = `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`
    css.WebkitBackgroundClip = 'text'
    css.backgroundClip = 'text'
    css.WebkitTextFillColor = 'transparent'
    css.color = 'transparent'
    Object.assign(css, gradientOverflowCss(fontSizePx))
    if (ink) {
      const k = ink.scale ?? 1
      css.backgroundRepeat = 'no-repeat'
      css.backgroundSize = `${(ink.widthPx * k).toFixed(2)}px ${(ink.heightPx * k + gradientOverflowPx(fontSizePx)).toFixed(2)}px`
      css.backgroundPosition = `${(ink.offsetLeftPx * k).toFixed(2)}px 0px`
    }
  }
  return css
}

/**
 * Outline for opaque GRADIENT text. The exporter paints a text-shadow ring over `background-clip: text` gradients and cannot stroke text with
 * round joins, so the ring is drawn by a second copy of the text UNDER the gradient copy: this is that copy's style (merged over the main
 * text's style). The gradient copy is opaque, so it hides the ring's own glyph shape and only the ring around the letters shows. Verified
 * in the real export (docs/remotion-upgrade/slice-typo2.md). See-through text is faded as one group by `TextOpacityGroup`, which covers the underlay too.
 */
export function outlineUnderlayCss(t: LayerTypography, fontSizePx: number): Record<string, string | number> {
  const o = t.outline
  if (!o) return {}
  const r = o.width * fontSizePx
  const steps = r <= 2 ? 8 : r <= 6 ? 16 : 24
  const ring: string[] = []
  for (let i = 0; i < steps; i += 1) {
    const a = (2 * Math.PI * i) / steps
    ring.push(`${(r * Math.cos(a)).toFixed(2)}px ${(r * Math.sin(a)).toFixed(2)}px 0px ${o.color}`)
  }
  return {
    backgroundImage: 'none',
    WebkitBackgroundClip: 'border-box',
    backgroundClip: 'border-box',
    color: o.color,
    WebkitTextFillColor: o.color,
    textShadow: ring.join(', '),
    // The main copy's drop-shadow filter (gradient text takes its shadow as a filter) does not apply to the ring copy.
    filter: 'none',
    pointerEvents: 'none',
  }
}

/**
 * The drop shadow of outlined text drawn with a stroke underlay, as a CSS `filter` for the SVG copy (the shadow is then the shadow of the
 * outlined letters, under them). Undefined = none. Blur is the shadow's radius, halved for the filter's standard deviation.
 */
export function strokeUnderlayShadowFilter(t: LayerTypography, fontSizePx: number, defaultShadow: string): string | undefined {
  const sh = t.shadow
  if (sh) {
    if (sh.distance === 0 && sh.softness === 0) return undefined
    const offset = sh.distance * fontSizePx * 0.7071
    return `drop-shadow(${offset.toFixed(2)}px ${offset.toFixed(2)}px ${(sh.softness * fontSizePx * 0.5).toFixed(2)}px ${sh.color})`
  }
  return defaultShadow === 'none' ? undefined : DEFAULT_DROP_SHADOW
}

export interface TextBackgroundShape {
  /** Where the shape sits, composition px, relative to the layer's frame. */
  leftPx: number
  topPx: number
  widthPx: number
  heightPx: number
  /** SVG path in the shape's own coordinates (0,0 = its top-left). */
  d: string
  fill: string
  opacity: number
}

/**
 * The background box behind a text block, one rounded rectangle per line joined into one outline by `@remotion/rounded-text-box`
 * (the "TikTok caption" shape). Pure geometry from the SAME measured lines the text is drawn from, so it always hugs the drawn text.
 *
 * `lineWidthsPx` are the measured widths of the drawn lines; `inkLeftPx`/`inkWidthPx` the extent of the widest line in the frame; `align`
 * the physical alignment lines are drawn with. A justified block (natural wrapping) gets one box over its whole width.
 */
export function textBackgroundShape(input: {
  background: TextBackground
  lineWidthsPx: number[]
  lineHeightPx: number
  fontSizePx: number
  blockTopPx: number
  inkLeftPx: number
  inkWidthPx: number
  align: 'left' | 'center' | 'right' | 'justify'
  /** Gap in px added before each line (paragraph spacing); the gap is covered by the box of the line above it. */
  gapBeforePx?: number[]
}): TextBackgroundShape | null {
  const { background: bg, lineHeightPx, fontSizePx } = input
  const pad = backgroundPaddingPx(bg, fontSizePx)
  // Justified rows all span the block: one full-width measurement per row (the box used to be one row high).
  const widths = input.align === 'justify' ? (input.lineWidthsPx.length ? input.lineWidthsPx : [0]).map(() => input.inkWidthPx) : input.lineWidthsPx.map((w) => Math.max(0, w))
  if (!widths.length || lineHeightPx <= 0) return null
  const gaps = input.gapBeforePx ?? []
  const measurements = widths.map((w, i) => ({
    width: w,
    height: lineHeightPx + (i === 0 ? pad.y : 0) + (i === widths.length - 1 ? pad.y : 0) + (gaps[i + 1] ?? 0),
  }))
  const align = input.align === 'justify' ? 'left' : input.align
  const box = createRoundedTextBox({ textMeasurements: measurements, textAlign: align, horizontalPadding: pad.x, borderRadius: bg.radius * fontSizePx })
  // The library's x runs from 0 (the widest line's rectangle) to the widest line + both paddings; the ink extent IS the widest line.
  return {
    leftPx: input.inkLeftPx - pad.x,
    topPx: input.blockTopPx - pad.y,
    widthPx: box.boundingBox.width,
    heightPx: box.boundingBox.height,
    d: box.d,
    fill: bg.color,
    opacity: bg.opacity,
  }
}
