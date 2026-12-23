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
 * so the browser justifies and orders the copy exactly like the real text. Sideways travel and blur on mixed units: each such unit is a copy of the row where only it is visible, in a group with its own translate and blur (`splitMixedRow`).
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

/** Zero-width direction marks around a word's stroke text: what the real paragraph's neighbours do to the neutral characters at the word's edges. */
export interface BidiContext { pre: string; post: string; /** A part without letters of its own that follows Arabic text: the browser draws it in the Arabic run, which takes no letter spacing. */ arabic?: boolean }
type StrokeFn = (text: string, ctx?: BidiContext) => React.ReactNode

/** One unit of a mixed-direction row: its opacity, lift (px down), sideways travel (px right) and blur radius (px), as the real text draws it. */
export interface MixedUnit { text: string; opacity: number; lift?: number; shiftX?: number; blur?: number }

/** A unit that needs a transform or a filter of its own (travel or blur); a plain lift and a fade are done with `dy` and opacity inside the row. */
const isComplex = (u: MixedUnit): boolean => (u.blur ?? 0) > 0.05 || Math.abs(u.shiftX ?? 0) >= 0.01

/**
 * Splits a row's units into the ones the row `<text>` draws (fade, lift) and the ones that travel sideways or blur. A SVG `tspan` takes neither a filter nor a
 * transform, and a `dx` on one would move the units after it in LOGICAL order (not what the real text does: a relative offset moves only its own span, and
 * in a mixed row the next unit logically is not the next one visually). So each such unit gets its own copy of the whole row, where only that unit is
 * visible (every other tspan has opacity 0 but keeps its advance, so the glyphs shape and sit exactly where they do in the real text), wrapped in a group with the
 * unit's own translate and blur. The base row keeps these units invisible, without a lift, so nothing after them moves.
 * Values are rounded to 0.1 px, as the stroke is already exact to far less than a pixel.
 */
export function splitMixedRow(units: ReadonlyArray<MixedUnit>): { base: MixedUnit[]; extras: Array<{ index: number; units: MixedUnit[]; dx: number; dy: number; blur: number }> } {
  const q = (v: number | undefined) => Math.round((v ?? 0) * 10) / 10
  const base = units.map((u) => (isComplex(u) ? { ...u, opacity: 0, lift: 0, shiftX: 0, blur: 0 } : u))
  const extras: Array<{ index: number; units: MixedUnit[]; dx: number; dy: number; blur: number }> = []
  units.forEach((u, i) => {
    if (!isComplex(u) || u.opacity <= 0.001) return
    extras.push({ index: i, units: units.map((v, k) => (k === i ? { text: v.text, opacity: v.opacity } : { text: v.text, opacity: 0 })), dx: q(u.shiftX), dy: q(u.lift), blur: q(u.blur) })
  })
  return { base, extras }
}

const ARABIC_LETTER = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u
const HEBREW_LETTER = /[\p{Script=Hebrew}\p{Script=Nko}]/u
/** Unicode bidi class of a strong character: 'AL' Arabic-type letter, 'R' Hebrew-type, 'L' any other letter; null for neutrals, digits and marks. */
export function strongClass(ch: string): 'L' | 'R' | 'AL' | null {
  if (ch === '\u200e') return 'L'
  if (ch === '\u200f') return 'R'
  if (ch === '\u061c') return 'AL'
  if (ARABIC_LETTER.test(ch)) return /\p{L}/u.test(ch) ? 'AL' : null
  if (HEBREW_LETTER.test(ch)) return /\p{L}/u.test(ch) ? 'R' : null
  return /\p{L}/u.test(ch) ? 'L' : null
}
const MARK = { L: '\u200e', R: '\u200f', AL: '\u061c' } as const

/**
 * The pieces of a word that can sit in different places, each stroked in its own box. In text with both directions the browser does not keep a word in one
 * piece: a "!" after a Latin word in an Arabic paragraph is drawn at the far end of the Latin run (before "Smart", not after "Home"), the "و" of "و«Hello»" sits
 * a whole Latin phrase away from "Hello", and a word may be broken after a hyphen onto the next line. So a word is cut into runs that are each drawn as one
 * contiguous piece: a run of letters of one direction (with their marks), a number (digits with the separators between them), or a run of punctuation. Each
 * part is stroked in its own span, which is where the browser really put it. The cut is made in the underlay's copy of the text only; the real text keeps
 * its words (an inline span adds no space and never changes layout), and a joined Arabic word is never cut inside.
 */
export function breakParts(word: string): string[] {
  const chars = [...word]
  const parts: { kind: string; text: string }[] = []
  const NUM_JOIN = /[.,:/\-]/
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    const cls = strongClass(ch)
    const kind = /[\p{M}\p{Cf}]/u.test(ch) && !cls ? 'M' : cls ? (cls === 'L' ? 'L' : 'R') : /\p{N}/u.test(ch) ? 'D' : 'P'
    const cur = parts[parts.length - 1]
    // An isolate control (LRI, RLI, FSI, PDI) is a part of its own: it is zero width but sits where the isolate begins or ends, which can be far from the text next to it.
    if (/[\u2066-\u2069]/.test(ch)) { parts.push({ kind: 'I', text: ch }); continue }
    // A mark or format control rides along with the part before it (or starts the part it precedes).
    if (kind === 'M') { if (cur && cur.kind !== 'I') cur.text += ch; else parts.push({ kind: 'M', text: ch }); continue }
    // A separator between two digits belongs to the number ("1,200", "24-7", "555-0100").
    if (cur && cur.kind === 'D' && NUM_JOIN.test(ch) && i + 1 < chars.length && /\p{N}/u.test(chars[i + 1])) { cur.text += ch; continue }
    if (cur && cur.kind !== 'I' && (cur.kind === kind || cur.kind === 'M')) { cur.text += ch; cur.kind = kind; continue }
    parts.push({ kind, text: ch })
  }
  const out = parts.map((x) => x.text)
  return out.length ? out : [word]
}

/** A word's parts, each in its own span that holds the stroke (`stroke(part, bidiContext)`) and the part's text; `flat` is every part of the paragraph and `start` where this word's parts begin in it. */
export function strokedParts(text: string, stroke: StrokeFn | undefined, flat: readonly string[], start: number): React.ReactNode {
  // The real text is cut into the same spans, each with an out-of-flow box where the stroke's SVG sits in the underlay (an empty one here). An out-of-flow box ends a
  // shaping run, so kerning across the cut is lost in the underlay (measured up to 1.7 px on "Repair" after "-"); the real text must lose it at the same places to lay out alike.
  // A number that holds a hyphen or slash ("24-7", "555-0100") is one part but the browser may still wrap after the hyphen: the stroke would stay at the first piece
  // while the real text goes on the next line (measured). Such a part never wraps, in the real text and the underlay alike, so both stay in one place.
  const nowrap = { whiteSpace: 'nowrap' as const }
  return breakParts(text).map((part, k) => <span key={k} style={/\p{Nd}[-\u2010\u2011\u2012\u2013\/]\p{Nd}/u.test(part) ? { position: 'relative', ...nowrap } : { position: 'relative' }}>{stroke ? stroke(part, bidiContext(flat, start + k)) : <span aria-hidden="true" style={{ position: 'absolute', width: 0, height: 0 }} />}{part}</span>)
}

/**
 * The marks that make a word's isolated stroke text resolve its edge punctuation, numbers and neutrals exactly as the real paragraph does. The bidi algorithm
 * decides a neutral from the strong letters on both sides (a quote, bracket, comma or "!" between two Latin words is Latin; between Latin and Arabic it takes
 * the paragraph direction; a digit after an Arabic letter is an Arabic number), and those letters sit in the neighbouring words. A zero-width mark of the
 * neighbour's class (LRM, RLM, Arabic letter mark) stands for it, and adds no advance, so the stroke text keeps the word's own width.
 */
export function bidiContext(parts: readonly string[], index: number): BidiContext {
  const ctx = bidiMarks(parts, index)
  // The Arabic letter mark only matters to digits that follow it (rule W2); everywhere else a plain right-to-left mark says the same, and a mark that is a visible
  // glyph in a fallback font would widen the stroke text. After the part, only the direction counts (W2 looks backwards).
  if (ctx.post === MARK.AL) ctx.post = MARK.R
  if (ctx.pre === MARK.AL && !/\p{Nd}/u.test(parts[index])) ctx.pre = MARK.R
  if (!/\p{L}/u.test(parts[index])) {
    for (let i = index - 1; i >= 0; i--) {
      const last = [...parts[i]].reverse().map(strongClass).find(Boolean)
      if (last) { if (last === 'AL') ctx.arabic = true; break }
    }
  }
  return ctx
}

function bidiMarks(parts: readonly string[], index: number): BidiContext {
  // An isolate (LRI / RLI / FSI ... PDI, e.g. a phone number the text normaliser keeps in reading order) hides the outside from what is inside it, and
  // the inside from the outside: a part inside one is stroked inside the same kind of isolate, with no neighbour marks.
  const openers: string[] = []
  const scan = (text: string) => { for (const ch of text) { if (ch === '\u2066' || ch === '\u2067' || ch === '\u2068') openers.push(ch); else if (ch === '\u2069') openers.pop() } }
  for (let i = 0; i < index; i++) scan(parts[i])
  const innermost = openers[openers.length - 1]
  const depthIn = openers.length
  scan(parts[index])
  const stillOpen = openers.length > 0
  if (innermost) return { pre: innermost, post: depthIn > openers.length || !stillOpen ? '' : '\u2069' }
  let pre = ''
  let post = ''
  for (let i = index - 1; i >= 0 && !pre; i--) for (const ch of [...parts[i]].reverse()) { const c = strongClass(ch); if (c) { pre = MARK[c]; break } }
  if (stillOpen) return { pre, post }
  // Forward: the nearest strong letter, or a digit before one (a number acts like the strong letter before it, so a neutral next to it follows that class).
  for (let i = index + 1; i < parts.length && !post; i++) for (const ch of parts[i]) { const c = strongClass(ch); if (c) { post = MARK[c]; break } if (/\p{N}/u.test(ch)) { post = pre; break } }
  return { pre, post }
}

/**
 * The stroke of ONE word / character / line, an SVG sized to that unit, placed inside the unit's own inline-block span (which is `position: relative`).
 * It lives in the underlay copy of the text, so it takes part in exactly the same entrance transform and opacity as the unit it outlines.
 */
const UnitStroke: React.FC<{ text: string; ctx?: BidiContext; typography: LayerTypography; fontSizePx: number; host: React.CSSProperties; rtl: boolean; lineHeightPx: number; asc: number; desc: number; inline?: boolean }> = ({ text, ctx, typography, fontSizePx, host, rtl, lineHeightPx, asc, desc, inline }) => {
  const o = typography.outline
  if (!o || !text || !/[^\p{Cf}\s]/u.test(text)) return null
  const pad = strokePad(typography, fontSizePx)
  const w = unitWidth(text, host, fontSizePx)
  // An inline-block unit's box is the whole line box (the font's content area is centred in it); a plain INLINE span's box is the content area itself.
  const base = inline ? asc * fontSizePx : (lineHeightPx - (asc + desc) * fontSizePx) / 2 + asc * fontSizePx
  const fontCss: React.CSSProperties = { fontFamily: host.fontFamily, fontSize: fontSizePx, fontWeight: host.fontWeight, fontStyle: host.fontStyle, letterSpacing: host.letterSpacing }
  return (
    <svg aria-hidden="true" data-testid="unit-stroke" width={w + 2 * pad} height={(inline ? (asc + desc) * fontSizePx : lineHeightPx) + 2 * pad} style={{ position: 'absolute', ...(rtl && inline ? { right: -pad } : { left: -pad }), top: -pad, overflow: 'visible', pointerEvents: 'none' }}>
      {/* A right-to-left part hangs from its span's RIGHT edge (not a measured width), so it sits where the browser drew the span. In a right-to-left run SVG's "start" is the right edge. */}
      <text x={rtl ? pad + w : pad} y={base + pad} textAnchor="start" direction={rtl ? 'rtl' : inline ? 'ltr' : undefined} fill={o.color} stroke={o.color} strokeWidth={o.width * fontSizePx * 2} strokeLinejoin="round" strokeLinecap="round" style={{ whiteSpace: 'pre', ...(rtl ? { unicodeBidi: 'embed' as const } : {}), ...fontCss, ...(ctx?.arabic ? { letterSpacing: 'normal' } : {}) }}>{ctx ? `${ctx.pre}${text}${ctx.post}` : text}</text>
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
  rowUnits?: (line: string, index: number) => ReadonlyArray<MixedUnit>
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
  // Units that travel or blur reach further than the stroke: the SVG box is padded by their offset and 3 sigma of their blur.
  const reach = rowUnits ? Math.max(0, ...lines.flatMap((l, i) => rowUnits(l, i).map((u) => Math.max(Math.abs(u.shiftX ?? 0), Math.abs(u.lift ?? 0)) + 3 * (u.blur ?? 0)))) : 0
  const pad = strokePad(typography, fontSizePx) + Math.ceil(reach)
  const boxW = widthPx + 2 * pad
  const boxH = lines.length * lineH + 2 * pad
  // Right-to-left rows: SVG's "start" is the right edge, so the anchors swap sides.
  const rowAnchor = rtl ? (align === 'right' ? 'start' : align === 'left' ? 'end' : 'middle') : anchor
  // Per-unit mode: ONE shadow filter on the whole underlay (the shadow of all the outlined words together). A filter on each tiny per-character SVG made the
  // web renderer drop the later ones (measured: 18 of 24 characters stroked), and one filter is also what the browser does for the single-SVG path.
  const blur = hostStyle.filter && String(hostStyle.filter).startsWith('blur') ? String(hostStyle.filter) : ''
  const hostFilter = [blur, units ? filter ?? '' : ''].filter(Boolean).join(' ') || 'none'
  const hostCss: React.CSSProperties = { position: 'relative', ...hostStyle, width: widthPx, color: 'transparent', WebkitTextFillColor: 'transparent', backgroundImage: 'none', textShadow: 'none', filter: hostFilter, pointerEvents: 'none' }
  // Text with both directions: every word is stroked in the PARAGRAPH's direction with its neighbours' marks (`bidiContext`), so its edge punctuation and numbers land where the real text puts them.
  const stroke: StrokeFn = (text, ctx) => <UnitStroke text={text} ctx={ctx} typography={typography} fontSizePx={fontSizePx} host={hostStyle} rtl={Boolean(rtl)} lineHeightPx={lineH} asc={asc} desc={desc} inline={mixed} />
  return (
    <div aria-hidden="true" data-testid="text-outline-underlay" data-outline-kind={units ? 'svg-stroke-units' : 'svg-stroke'} style={{ position: 'absolute', left: 0, top: 0, width: '100%', pointerEvents: 'none' }}>
      <div style={hostCss}>
        {typeof children === 'function' ? children(stroke) : children}
        {units ? null : (
          <svg width={boxW} height={boxH} style={{ position: 'absolute', left: -pad, top: -pad, overflow: 'visible', ...(filter ? { filter } : {}) }}>
            {lines.map((line, i) => {
              const rowText = (key: string, us: ReadonlyArray<MixedUnit>) => (
                <text key={key} x={x + pad} y={baseline(i) + pad} textAnchor={rowAnchor} direction={rtl ? 'rtl' : undefined} fill={o.color} stroke={o.color} strokeWidth={o.width * fontSizePx * 2} strokeLinejoin="round" strokeLinecap="round" style={{ whiteSpace: 'pre', ...(rtl ? { unicodeBidi: 'embed' as const } : {}), ...fontCss }}>{us.map((w, k, all) => <tspan key={k} fillOpacity={w.opacity} strokeOpacity={w.opacity} {...liftShift(w.lift, k > 0 ? all[k - 1].lift : undefined)}>{w.text}</tspan>)}</text>
              )
              if (rowUnits) {
                const { base, extras } = splitMixedRow(rowUnits(line, i))
                return (
                  <React.Fragment key={i}>
                    {rowText('base', base)}
                    {extras.map((e) => <g key={e.index} data-testid="unit-stroke-group" transform={`translate(${e.dx} ${e.dy})`} style={e.blur > 0.05 ? { filter: `blur(${e.blur}px)` } : undefined}>{rowText(`u${e.index}`, e.units)}</g>)}
                  </React.Fragment>
                )
              }
              return (
                <text key={i} x={x + pad} y={baseline(i) + pad} textAnchor={rowAnchor} direction={rtl ? 'rtl' : undefined} fill={o.color} stroke={o.color} strokeWidth={o.width * fontSizePx * 2} strokeLinejoin="round" strokeLinecap="round" style={{ whiteSpace: 'pre', ...(rtl ? { unicodeBidi: 'embed' as const } : {}), ...fontCss }}>{rowWords ? rowWords(line, i).map((w, k) => (
                  <React.Fragment key={k}>{k > 0 ? ' ' : null}<tspan fillOpacity={w.opacity} strokeOpacity={w.opacity}>{w.text}</tspan></React.Fragment>
                )) : line || ' '}</text>
              )
            })}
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
