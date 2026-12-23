/**
 * A true stroke around text: an SVG copy of the text lines UNDER the real text, stroked with round joins (`stroke-linejoin: round`).
 *
 * Why SVG and not `-webkit-text-stroke`: the live browser draws HTML text-stroke with small miter spikes and the web renderer (export) draws them as long
 * spikes on letters such as "W", "k", "y", "N" (measured in docs/remotion-upgrade/evidence/ui3/stroke). SVG text with `stroke-linejoin: round` is drawn
 * identically by the browser and by the export. Why under the text: the opaque glyph (solid or gradient) covers the inner half of the stroke, so only
 * the outer ring `outline.width` em wide shows, and the gradient/solid fill is never touched by the stroke. The drop shadow also lives on this copy (a
 * `filter` on the SVG), so it is the shadow of the outlined letters.
 *
 * Three drawing modes, one stroke:
 *  - `lines` (strokeUnderlayEligible): the measured layout's own rows, one SVG `<text>` per row. Static text, left-to-right OR right-to-left.
 *  - `units` (strokeUnitEligible): text that animates per word / character / line (entrance, stagger) or is justified. Every unit is drawn by the
 *    real text AND by the underlay as the same inline-block span, so layout, entrance (opacity, lift, blur) and justification are identical; the
 *    underlay's span additionally holds a small SVG with that unit's stroke (`UnitStroke`), so the stroke moves and fades with its word.
 *  - the CTA pill label (`StrokedCtaLabel`): the pill's rows, centred, stroked under the label.
 * Text with BOTH directions (Latin inside Arabic): its words are plain inline spans (never atomic boxes: a per-word inline-block would reorder the runs).
 * Static / entrance / stagger rows use ONE `<text>` per row with tspans (opacity, and a `dy` for a lift). JUSTIFIED mixed text is stroked per word: the
 * stroke copy has the same plain inline spans, each holding an absolutely positioned SVG with that word (`UnitStroke inline`, in the word's own direction),
 * so the browser justifies and orders the copy exactly like the real text. Blur and sideways travel are not drawn on mixed units (fade and lift only).
 */
import React from 'react'
import { isRtlText, remotionMeasurer, textLayoutEpoch } from './textLayout'
import { strokeUnderlayShadowFilter, type LayerTypography } from './textTypography'

interface EligibleInput { typography: LayerTypography | undefined; lines: readonly string[] | null | undefined; align: string; rtl: boolean; mixed: boolean; wordMode: boolean; unitMode: boolean }

/**
 * Static rows (not justified, no per-character / per-line stagger), left-to-right, right-to-left or MIXED, one SVG text per row. A row with both directions
 * stays ONE `<text>`, so the SVG text engine runs the same Unicode bidi ordering the browser runs for the real text. Word entrance is covered for mixed
 * text only (its words are plain inline spans that fade, so the SVG fades the same words with per-word tspans, see `rowWords`).
 */
export function strokeUnderlayEligible(o: EligibleInput): boolean {
  return Boolean(o.typography?.outline && o.lines && o.lines.length > 0 && o.align !== 'justify' && (!o.unitMode || o.mixed) && (!o.wordMode || o.mixed))
}

/** Text drawn as per-word / per-character / per-line units (entrance, stagger) or justified: the stroke is drawn per unit (`UnitStroke`). */
export function strokeUnitEligible(o: EligibleInput): boolean {
  if (!o.typography?.outline) return false
  // Text with both directions: only JUSTIFIED text needs the per-word stroke (static and staggered mixed text use the row `<text>`); its words stay plain
  // inline spans (see `UnitStroke inline`), so the browser justifies and orders the stroke copy exactly like the real text.
  if (o.mixed) return o.align === 'justify'
  return o.align === 'justify' || o.wordMode || o.unitMode
}

/** `dy` for one tspan so it sits `lift` px lower than the baseline (each tspan shifts the ones after it, so only the CHANGE from the previous one is applied). */
export function liftShift(lift: number | undefined, prev: number | undefined): { dy?: number } {
  const d = Math.round(((lift ?? 0) - (prev ?? 0)) * 100) / 100
  return d === 0 ? {} : { dy: d }
}

const metricCache = new Map<string, { asc: number; desc: number }>()
let metricEpoch = -1
let scratch: CanvasRenderingContext2D | null | undefined

/** Font ascent and descent in em (the font's own, which a CSS line box centres), or a typical pair where there is no canvas. */
function fontEm(font: string, sizePx: number): { asc: number; desc: number } {
  if (metricEpoch !== textLayoutEpoch()) { metricCache.clear(); metricEpoch = textLayoutEpoch() }
  const hit = metricCache.get(font)
  if (hit) return hit
  let out = { asc: 0.95, desc: 0.25 }
  if (typeof document !== 'undefined') {
    if (scratch === undefined) { try { scratch = document.createElement('canvas').getContext('2d') } catch { scratch = null } }
    if (scratch) {
      scratch.font = font
      const m = scratch.measureText('Hg')
      if (Number.isFinite(m.fontBoundingBoxAscent) && Number.isFinite(m.fontBoundingBoxDescent) && m.fontBoundingBoxAscent + m.fontBoundingBoxDescent > 0) out = { asc: m.fontBoundingBoxAscent / sizePx, desc: m.fontBoundingBoxDescent / sizePx }
    }
  }
  metricCache.set(font, out)
  return out
}

/** Distance the stroke and shadow reach beyond the glyphs: the web renderer clips an SVG to its box, so the box is padded by it. */
function strokePad(typography: LayerTypography, fontSizePx: number): number {
  const o = typography.outline
  const sh = typography.shadow
  return Math.ceil((o ? o.width * fontSizePx : 0) + (sh ? sh.distance * fontSizePx + sh.softness * fontSizePx : fontSizePx * 0.5) + 4)
}

/** Letter spacing in em from the host style (`'0.02em'`), 0 when unset. */
export function spacingEm(v: unknown, sizePx: number): number {
  if (typeof v === 'number') return sizePx > 0 ? v / sizePx : 0
  const m = /^(-?[0-9.]+)(em|px)?$/.exec(String(v ?? '').trim())
  if (!m) return 0
  const n = Number(m[1])
  return m[2] === 'px' ? (sizePx > 0 ? n / sizePx : 0) : n
}

/** Width in px of one unit of text as the browser draws it (the layout engine's own measurement), or a typical estimate. */
export function unitWidth(text: string, host: React.CSSProperties, sizePx: number): number {
  const w = remotionMeasurer(text, { family: String(host.fontFamily ?? 'sans-serif'), weight: Number(host.fontWeight ?? 400), style: host.fontStyle === 'italic' ? 'italic' : 'normal', letterSpacingEm: spacingEm(host.letterSpacing, sizePx) }, sizePx)
  return w ?? [...text].length * sizePx * 0.58
}

type StrokeFn = (text: string) => React.ReactNode

/**
 * The stroke of ONE word / character / line, an SVG sized to that unit, placed inside the unit's own inline-block span (which is `position: relative`).
 * It lives in the underlay copy of the text, so it takes part in exactly the same entrance transform and opacity as the unit it outlines.
 */
const UnitStroke: React.FC<{ text: string; typography: LayerTypography; fontSizePx: number; host: React.CSSProperties; rtl: boolean; lineHeightPx: number; asc: number; desc: number; inline?: boolean }> = ({ text, typography, fontSizePx, host, rtl, lineHeightPx, asc, desc, inline }) => {
  const o = typography.outline
  if (!o || !text) return null
  const pad = strokePad(typography, fontSizePx)
  const w = unitWidth(text, host, fontSizePx)
  // An inline-block unit's box is the whole line box (the font's content area is centred in it); a plain INLINE span's box is the content area itself.
  const base = inline ? asc * fontSizePx : (lineHeightPx - (asc + desc) * fontSizePx) / 2 + asc * fontSizePx
  const fontCss: React.CSSProperties = { fontFamily: host.fontFamily, fontSize: fontSizePx, fontWeight: host.fontWeight, fontStyle: host.fontStyle, letterSpacing: host.letterSpacing }
  return (
    <svg aria-hidden="true" data-testid="unit-stroke" width={w + 2 * pad} height={(inline ? (asc + desc) * fontSizePx : lineHeightPx) + 2 * pad} style={{ position: 'absolute', left: -pad, top: -pad, overflow: 'visible', pointerEvents: 'none' }}>
      {/* In a right-to-left run SVG's "start" is the right edge. */}
      <text x={rtl ? pad + w : pad} y={base + pad} textAnchor="start" direction={rtl ? 'rtl' : inline ? 'ltr' : undefined} fill={o.color} stroke={o.color} strokeWidth={o.width * fontSizePx * 2} strokeLinejoin="round" strokeLinecap="round" style={{ whiteSpace: 'pre', ...(rtl ? { unicodeBidi: 'embed' as const } : {}), ...fontCss }}>{text}</text>
    </svg>
  )
}

export const OutlineStrokeUnderlay: React.FC<{
  typography: LayerTypography
  fontSizePx: number
  /** Width of the text block (the measured layout's own), px in the units the text is drawn in. */
  widthPx: number
  /** The style the text block is drawn with (the same object the real text uses), so position, width, alignment, font and rotation are identical. */
  hostStyle: React.CSSProperties
  lines?: readonly string[]
  /** Mixed-direction word entrance: the words of a row with the opacity each is drawn at, so one `<text>` fades its words like the real text does. */
  rowWords?: (line: string, index: number) => ReadonlyArray<{ text: string; opacity: number }>
  /** Mixed-direction character / word / line stagger: the row's units (spaces included) with the opacity each is drawn at, concatenated without separators. */
  rowUnits?: (line: string, index: number) => ReadonlyArray<{ text: string; opacity: number; lift?: number }>
  /** Text with both directions (justified): the stroke of each word sits in a plain inline span, and each word is stroked in its own direction. */
  mixed?: boolean
  /** Per-unit mode: the children are drawn by a function that is given `stroke(text)` and puts it inside every unit's own span (see `UnitStroke`). */
  units?: boolean
  rtl?: boolean
  /** Sizes the host exactly like the real text does (an invisible copy of it). */
  children: React.ReactNode | ((stroke: StrokeFn) => React.ReactNode)
  defaultShadow: string
}> = ({ typography, fontSizePx, widthPx, hostStyle, lines = [], units, rtl, mixed, rowWords, rowUnits, children, defaultShadow }) => {
  const o = typography.outline
  if (!o) return null
  const lineH = (typeof hostStyle.lineHeight === 'number' ? hostStyle.lineHeight : Number(hostStyle.lineHeight) || 1.2) * fontSizePx
  const weight = hostStyle.fontWeight ?? 400
  const font = `${hostStyle.fontStyle === 'italic' ? 'italic ' : ''}${weight} ${fontSizePx}px ${hostStyle.fontFamily ?? 'sans-serif'}`
  const { asc, desc } = fontEm(font, fontSizePx)
  const align = hostStyle.textAlign === 'center' ? 'center' : hostStyle.textAlign === 'right' || hostStyle.textAlign === 'end' ? 'right' : 'left'
  const x = align === 'center' ? widthPx / 2 : align === 'right' ? widthPx : 0
  const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start'
  const baseline = (i: number) => i * lineH + (lineH - (asc + desc) * fontSizePx) / 2 + asc * fontSizePx
  // The web renderer draws an SVG as a standalone image: fonts are NOT inherited from the HTML around it, so every font property is set on the text itself.
  const fontCss: React.CSSProperties = { fontFamily: hostStyle.fontFamily, fontSize: fontSizePx, fontWeight: hostStyle.fontWeight, fontStyle: hostStyle.fontStyle, letterSpacing: hostStyle.letterSpacing }
  const filter = strokeUnderlayShadowFilter(typography, fontSizePx, defaultShadow)
  // The web renderer clips an SVG to its own box (it ignores `overflow: visible`), so the box is padded by everything drawn outside the lines:
  // the stroke, and the shadow's offset and blur.
  const pad = strokePad(typography, fontSizePx)
  const boxW = widthPx + 2 * pad
  const boxH = lines.length * lineH + 2 * pad
  // Right-to-left rows: SVG's "start" is the right edge, so the anchors swap sides.
  const rowAnchor = rtl ? (align === 'right' ? 'start' : align === 'left' ? 'end' : 'middle') : anchor
  // Per-unit mode: ONE shadow filter on the whole underlay (the shadow of all the outlined words together). A filter on each tiny per-character SVG made the
  // web renderer drop the later ones (measured: 18 of 24 characters stroked), and one filter is also what the browser does for the single-SVG path.
  const blur = hostStyle.filter && String(hostStyle.filter).startsWith('blur') ? String(hostStyle.filter) : ''
  const hostFilter = [blur, units ? filter ?? '' : ''].filter(Boolean).join(' ') || 'none'
  const hostCss: React.CSSProperties = { position: 'relative', ...hostStyle, width: widthPx, color: 'transparent', WebkitTextFillColor: 'transparent', backgroundImage: 'none', textShadow: 'none', filter: hostFilter, pointerEvents: 'none' }
  const stroke: StrokeFn = (text) => <UnitStroke text={text} typography={typography} fontSizePx={fontSizePx} host={hostStyle} rtl={mixed ? isRtlText(text) : Boolean(rtl)} lineHeightPx={lineH} asc={asc} desc={desc} inline={mixed} />
  return (
    <div aria-hidden="true" data-testid="text-outline-underlay" data-outline-kind={units ? 'svg-stroke-units' : 'svg-stroke'} style={{ position: 'absolute', left: 0, top: 0, width: '100%', pointerEvents: 'none' }}>
      <div style={hostCss}>
        {typeof children === 'function' ? children(stroke) : children}
        {units ? null : (
          <svg width={boxW} height={boxH} style={{ position: 'absolute', left: -pad, top: -pad, overflow: 'visible', ...(filter ? { filter } : {}) }}>
            {lines.map((line, i) => (
              <text key={i} x={x + pad} y={baseline(i) + pad} textAnchor={rowAnchor} direction={rtl ? 'rtl' : undefined} fill={o.color} stroke={o.color} strokeWidth={o.width * fontSizePx * 2} strokeLinejoin="round" strokeLinecap="round" style={{ whiteSpace: 'pre', ...(rtl ? { unicodeBidi: 'embed' as const } : {}), ...fontCss }}>{rowUnits ? rowUnits(line, i).map((w, k, all) => <tspan key={k} fillOpacity={w.opacity} strokeOpacity={w.opacity} {...liftShift(w.lift, k > 0 ? all[k - 1].lift : undefined)}>{w.text}</tspan>) : rowWords ? rowWords(line, i).map((w, k) => (
                <React.Fragment key={k}>{k > 0 ? ' ' : null}<tspan fillOpacity={w.opacity} strokeOpacity={w.opacity}>{w.text}</tspan></React.Fragment>
              )) : line || ' '}</text>
            ))}
          </svg>
        )}
      </div>
    </div>
  )
}

/**
 * The CTA pill's label with a true stroke: the label rows sit above an underlay that strokes them (centred, like the pill's own label).
 * `rows(decorative)` draws the rows (the underlay's copy is invisible and only sizes the host).
 */
export const StrokedCtaLabel: React.FC<{ typography: LayerTypography; fontSizePx: number; pillStyle: React.CSSProperties; lines: readonly string[]; defaultShadow: string; rows: (decorative: boolean) => React.ReactNode }> = ({ typography, fontSizePx, pillStyle, lines, defaultShadow, rows }) => {
  const host: React.CSSProperties = { fontFamily: pillStyle.fontFamily, fontWeight: pillStyle.fontWeight, fontStyle: pillStyle.fontStyle, lineHeight: pillStyle.lineHeight, letterSpacing: pillStyle.letterSpacing, fontSize: fontSizePx, textAlign: 'center' }
  const widest = Math.ceil(Math.max(0, ...lines.map((l) => unitWidth(l, host, fontSizePx))))
  return (
    <div style={{ position: 'relative' }}>
      <OutlineStrokeUnderlay typography={typography} fontSizePx={fontSizePx} widthPx={widest} hostStyle={host} lines={lines} defaultShadow={defaultShadow}>{rows(true)}</OutlineStrokeUnderlay>
      <div style={{ position: 'relative', zIndex: 1 }}>{rows(false)}</div>
    </div>
  )
}
