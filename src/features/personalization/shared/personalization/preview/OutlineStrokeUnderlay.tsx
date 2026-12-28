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
import { BlurGroupMark } from './TextOpacityGroup'
import { isRtlText, paragraphOffsetPx, remotionMeasurer, textLayoutEpoch } from './textLayout'
import { strokeUnderlayShadowFilter, type LayerTypography } from './textTypography'

interface EligibleInput { typography: LayerTypography | undefined; lines: readonly string[] | null | undefined; align: string; rtl: boolean; mixed: boolean; wordMode: boolean; unitMode: boolean }

/**
 * Static rows (not justified, no per-character / per-line stagger), left-to-right, right-to-left or MIXED, one SVG text per row. A row with both directions
 * stays ONE `<text>`, so the SVG text engine runs the same Unicode bidi ordering the browser runs for the real text. Word entrance is covered for mixed
 * text only (its words are plain inline spans that fade, so the SVG fades the same words with per-word tspans, see `rowWords`).
 */
export function strokeUnderlayEligible(o: EligibleInput): boolean {
  // An explicit embedding or override (LRE RLE LRO RLO) reaches across words; a stroke drawn per word would lose it, so such text only takes the row stroke.
  const perWord = o.unitMode || o.wordMode || o.align === 'justify'
  return Boolean(o.typography?.outline && o.lines && o.lines.length > 0 && o.align !== 'justify' && (!o.unitMode || o.mixed) && (!o.wordMode || o.mixed) && !(perWord && hasEmbedding(o.lines)))
}
const hasEmbedding = (lines: readonly string[] | null | undefined): boolean => Boolean(lines && lines.some((l) => /[\u202A-\u202E]/.test(l)))

/** Text drawn as per-word / per-character / per-line units (entrance, stagger) or justified: the stroke is drawn per unit (`UnitStroke`). */
export function strokeUnitEligible(o: EligibleInput): boolean {
  if (!o.typography?.outline) return false
  // Explicit embeddings and overrides cannot be stroked word by word (see strokeUnderlayEligible): the ring of hard shadows draws the same text in the same place.
  if (hasEmbedding(o.lines)) return false
  // Text with both directions: only JUSTIFIED text needs the per-word stroke (static and staggered mixed text use the row `<text>`); its words stay plain
  // inline spans (see `UnitStroke inline`), so the browser justifies and orders the stroke copy exactly like the real text.
  if (o.mixed) return o.align === 'justify'
  return o.align === 'justify' || o.wordMode || o.unitMode
}

/**
 * Neighbouring units with the same fade and lift are written as ONE tspan (final43). A row `<text>` with one tspan per character is shaped piece by piece by the
 * renderer's image of the SVG, so the kerning pairs between the characters are lost and the row (centred on its own width) drifts about 1 px against the real text,
 * which the browser shaped as one run (measured: per-character entrance of mixed text, ring 1 px off, 595 to 1217 hot px). A settled row merges into a single piece;
 * during an entrance the pieces that differ stay apart.
 */
export function mergeUnitRuns(us: ReadonlyArray<MixedUnit>): MixedUnit[] {
  const out: MixedUnit[] = []
  for (const u of us) {
    const last = out[out.length - 1]
    if (last && last.opacity === u.opacity && Math.abs((last.lift ?? 0) - (u.lift ?? 0)) < 0.005 && !(u.blur && u.blur > 0.05) && !(u.shiftX && Math.abs(u.shiftX) >= 0.01)) last.text += u.text
    else out.push({ ...u })
  }
  return out
}

/**
 * Words of one row (final52): neighbouring words with the same fade are written as ONE tspan, the spaces between them inside it. One tspan per word breaks the
 * shaping run of the SVG image (the kerning across the word gap and the Latin/Hebrew run order), so a settled word entrance drifted 1 px against the real text
 * (`abc, (d) abc 1,234.5` in Hebrew: 1415 hot px). Where the fades differ (entrance in progress) the words stay apart with the space outside, as before.
 */
export function mergeWordRuns(ws: ReadonlyArray<{ text: string; opacity: number }>): Array<{ text: string; opacity: number; gapBefore: boolean }> {
  const out: Array<{ text: string; opacity: number; gapBefore: boolean }> = []
  ws.forEach((w, k) => {
    const last = out[out.length - 1]
    if (last && last.opacity === w.opacity) last.text += ' ' + w.text
    else out.push({ text: w.text, opacity: w.opacity, gapBefore: k > 0 })
  })
  return out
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
export interface BidiContext { pre: string; post: string; /** The part's text with each paired bracket wrapped in marks of the direction rule N0 gives its pair (see `resolveBrackets`). */ text?: string; /** A part without letters of its own that follows Arabic text: the browser draws it in the Arabic run, which takes no letter spacing. */ arabic?: boolean }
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
const runsCache = new WeakMap<readonly string[], { analysis: RunAnalysis; starts: number[] }>()
/** The paragraph analysis of a flat list of parts (cached per list), with where each part starts. */
export function runsOf(flat: readonly string[]): { analysis: RunAnalysis; starts: number[] } {
  let hit = runsCache.get(flat)
  if (!hit) { hit = { analysis: analyzeRuns(flat.join('')), starts: pieceStarts(flat) }; runsCache.set(flat, hit) }
  return hit
}
export function strokedParts(text: string, stroke: StrokeFn | undefined, flat: readonly string[], start: number): React.ReactNode {
  const { analysis, starts } = runsOf(flat)
  // The real text is cut into the same spans, each with an out-of-flow box where the stroke's SVG sits in the underlay (an empty one here). An out-of-flow box ends a
  // shaping run, so kerning across the cut is lost in the underlay (measured up to 1.7 px on "Repair" after "-"); the real text must lose it at the same places to lay out alike.
  // A number that holds a hyphen or slash ("24-7", "555-0100") is one part but the browser may still wrap after the hyphen: the stroke would stay at the first piece
  // while the real text goes on the next line (measured). Such a part never wraps, in the real text and the underlay alike, so both stay in one place.
  const nowrap = { whiteSpace: 'nowrap' as const, ...NO_CONTEXTUAL }
  return breakParts(text).map((part, k) => <span key={k} style={DIGIT_JOINER.test(part) ? { position: 'relative', ...nowrap } : { position: 'relative' }}>{stroke ? stroke(part, bidiContext(flat, start + k)) : <span aria-hidden="true" style={{ position: 'absolute', width: 0, height: 0 }} />}{realRuns(part, starts[start + k] ?? 0, analysis)}</span>)
}

/**
 * Paired brackets (UAX #9 BD14 to BD16, rule N0). A bracket pair takes the direction of the text inside it when that is the paragraph direction; when the inside
 * is only the opposite direction (the "(HVAC)" of an Arabic paragraph) it takes the opposite direction only if the text before it is that direction too, otherwise
 * the paragraph's. Drawn alone, a bracket part is resolved by its two neighbours (rule N1/N2) and came out mirrored the other way from the real text (a blob
 * about 3 px inside the glyph, measured). Each paired bracket is stroked between two marks of the direction the pair resolves to, which is what N0 would do.
 * Returns, for every character of the paragraph (the parts joined), 'L' or 'R' for a paired bracket and null for any other character.
 */
const BRACKET_PAIRS: Readonly<Record<string, string>> = {
  '(': ')', '[': ']', '{': '}', '\u0F3A': '\u0F3B', '\u0F3C': '\u0F3D', '\u169B': '\u169C', '\u2045': '\u2046', '\u207D': '\u207E', '\u208D': '\u208E',
  '\u2308': '\u2309', '\u230A': '\u230B', '\u3008': '\u3009', '\u2329': '\u232A', '\u2768': '\u2769', '\u276A': '\u276B', '\u276C': '\u276D', '\u276E': '\u276F',
  '\u2770': '\u2771', '\u2772': '\u2773', '\u2774': '\u2775', '\u27C5': '\u27C6', '\u27E6': '\u27E7', '\u27E8': '\u27E9', '\u27EA': '\u27EB', '\u27EC': '\u27ED',
  '\u27EE': '\u27EF', '\u2983': '\u2984', '\u2985': '\u2986', '\u2987': '\u2988', '\u2989': '\u298A', '\u298B': '\u298C', '\u298D': '\u2990', '\u298F': '\u298E',
  '\u2991': '\u2992', '\u2993': '\u2994', '\u2995': '\u2996', '\u2997': '\u2998', '\u29D8': '\u29D9', '\u29DA': '\u29DB', '\u29FC': '\u29FD',
  '\u300A': '\u300B', '\u300C': '\u300D', '\u300E': '\u300F', '\u3010': '\u3011', '\u3014': '\u3015', '\u3016': '\u3017', '\u3018': '\u3019', '\u301A': '\u301B',
  '\uFF08': '\uFF09', '\uFF3B': '\uFF3D', '\uFF5B': '\uFF5D', '\uFF5F': '\uFF60', '\uFF62': '\uFF63',
}
const canonicalBracket = (ch: string): string => (ch === '\u2329' ? '\u3008' : ch === '\u232A' ? '\u3009' : ch)
const CLOSERS = new Set(Object.values(BRACKET_PAIRS).filter(Boolean).map(canonicalBracket))
/** Unicode bidi classes the weak and neutral rules need (UAX #9 table 4, the classes of the characters text in this product actually holds). */
type BidiClass = 'L' | 'R' | 'AL' | 'EN' | 'AN' | 'ES' | 'ET' | 'CS' | 'NSM' | 'WS' | 'ON'
const EN_CHAR = /[0-9\u00B2\u00B3\u00B9\u06F0-\u06F9\u2070\u2074-\u2079\u2080-\u2089\uFF10-\uFF19]/
const AN_CHAR = /[\u0660-\u0669\u066B\u066C]/
const ES_CHAR = /[+\-\u207A\u207B\u208A\u208B\u2212\uFB29\uFE62\uFE63\uFF0B\uFF0D]/
const ET_CHAR = /[#%\u00A2-\u00A5\u00B0\u00B1\u0609\u060A\u066A\u2030-\u2034\u20A0-\u20CF\uFE5F\uFF03-\uFF05\uFFE0\uFFE1\uFFE5\uFFE6$]/
const CS_CHAR = /[,.\/:\u00A0\u060C\u202F\u2044\uFE10\uFE13\uFE14\uFE50\uFE52\uFE55\uFF0C\uFF0E\uFF0F\uFF1A]/
export function bidiClassOf(ch: string): BidiClass {
  if (ch === '\u061b' || ch === '\u061f') return 'AL'
  const s = strongClass(ch)
  if (s) return s
  if (AN_CHAR.test(ch)) return 'AN'
  if (EN_CHAR.test(ch)) return 'EN'
  if (/\p{Nd}/u.test(ch)) return 'L'
  if (ES_CHAR.test(ch)) return 'ES'
  if (ET_CHAR.test(ch) || /\p{Sc}/u.test(ch)) return 'ET'
  if (CS_CHAR.test(ch)) return 'CS'
  if (/[\p{Mn}\p{Me}]/u.test(ch)) return 'NSM'
  if (/\s/u.test(ch)) return 'WS'
  return 'ON'
}
/**
 * Rules W1 to W7 of the Unicode bidi algorithm for one isolating run sequence (`skip` marks characters the algorithm does not see, as inside an isolate):
 * marks take the type before them, a European number after an Arabic letter is an Arabic number, Arabic letters count as R, a single separator between two numbers
 * joins them, a terminator next to a European number is one, other separators become neutral, and a European number after a Latin letter is Latin (W7).
 */
function weakTypes(classes: readonly BidiClass[], skip: readonly boolean[], e: 'L' | 'R'): BidiClass[] {
  const idx: number[] = []
  classes.forEach((_, i) => { if (!skip[i]) idx.push(i) })
  const t = classes.slice() as BidiClass[]
  const sos: BidiClass = e
  // W1
  idx.forEach((i, k) => { if (t[i] === 'NSM') t[i] = k === 0 ? sos : t[idx[k - 1]] })
  // W2
  let lastStrong: BidiClass = sos
  for (const i of idx) { if (t[i] === 'L' || t[i] === 'R' || t[i] === 'AL') lastStrong = t[i]; else if (t[i] === 'EN' && lastStrong === 'AL') t[i] = 'AN' }
  // W3
  for (const i of idx) if (t[i] === 'AL') t[i] = 'R'
  // W4
  for (let k = 1; k < idx.length - 1; k++) {
    const i = idx[k]
    const before = t[idx[k - 1]]
    const after = t[idx[k + 1]]
    if (t[i] === 'ES' && before === 'EN' && after === 'EN') t[i] = 'EN'
    else if (t[i] === 'CS' && before === after && (before === 'EN' || before === 'AN')) t[i] = before
  }
  // W5
  for (let k = 0; k < idx.length; k++) {
    if (t[idx[k]] !== 'ET') continue
    let end = k
    while (end + 1 < idx.length && t[idx[end + 1]] === 'ET') end++
    const touchesEn = (k > 0 && t[idx[k - 1]] === 'EN') || (end + 1 < idx.length && t[idx[end + 1]] === 'EN')
    if (touchesEn) for (let m = k; m <= end; m++) t[idx[m]] = 'EN'
    k = end
  }
  // W6
  for (const i of idx) if (t[i] === 'ES' || t[i] === 'ET' || t[i] === 'CS') t[i] = 'ON'
  // W7
  lastStrong = sos
  for (const i of idx) { if (t[i] === 'L' || t[i] === 'R') lastStrong = t[i]; else if (t[i] === 'EN' && lastStrong === 'L') t[i] = 'L' }
  return t
}
interface ParagraphBidi { chars: string[]; skip: boolean[]; types: BidiClass[]; paired: Array<'L' | 'R' | null>; e: 'L' | 'R' }
/** Direction a character of this resolved type counts as for rules N0 to N2 (numbers count as R), or null for a neutral. */
const strongOf = (t: BidiClass): 'L' | 'R' | null => (t === 'L' ? 'L' : t === 'R' || t === 'EN' || t === 'AN' ? 'R' : null)
function analyzeParagraph(text: string, paragraphRtl?: boolean): ParagraphBidi {
  const chars = [...text]
  const rtl = paragraphRtl ?? isRtlText(text)
  const e: 'L' | 'R' = rtl ? 'R' : 'L'
  const out: Array<'L' | 'R' | null> = chars.map(() => null)
  // Inside an isolate (LRI / RLI / FSI ... PDI) the outside is hidden: its characters are neither paired with outside brackets nor seen as context.
  const hidden: boolean[] = []
  let depth = 0
  chars.forEach((c, i) => { if (c === '\u2066' || c === '\u2067' || c === '\u2068') { hidden[i] = depth > 0; depth++ } else if (c === '\u2069') { depth = Math.max(0, depth - 1); hidden[i] = depth > 0 } else hidden[i] = depth > 0 })
  const types = weakTypes(chars.map((c) => (c === '\u2066' || c === '\u2067' || c === '\u2068' || c === '\u2069' ? 'ON' : bidiClassOf(c))), hidden, e)
  // BD16: pair the brackets with a stack of at most 63 openers.
  const stack: Array<{ closer: string; at: number }> = []
  const pairs: Array<[number, number]> = []
  for (let i = 0; i < chars.length; i++) {
    if (hidden[i]) continue
    const ch = chars[i]
    const closer = BRACKET_PAIRS[ch]
    if (closer) { if (stack.length >= 63) break; stack.push({ closer: canonicalBracket(closer), at: i }); continue }
    if (CLOSERS.has(canonicalBracket(ch))) {
      for (let k = stack.length - 1; k >= 0; k--) if (stack[k].closer === canonicalBracket(ch)) { pairs.push([stack[k].at, i]); stack.length = k; break }
    }
  }
  pairs.sort((a, b) => a[0] - b[0])
  const strongAt = (i: number): 'L' | 'R' | null => (hidden[i] ? null : out[i] ?? strongOf(types[i]))
  for (const [open, close] of pairs) {
    let inside: 'L' | 'R' | null = null
    for (let i = open + 1; i < close; i++) { const t = strongAt(i); if (t === e) { inside = e; break } if (t) inside = inside ?? t }
    if (!inside) continue
    let dir: 'L' | 'R' = e
    if (inside !== e) {
      let before: 'L' | 'R' = e
      for (let i = open - 1; i >= 0; i--) { const t = strongAt(i); if (t) { before = t; break } }
      dir = before === inside ? inside : e
    }
    out[open] = dir
    out[close] = dir
  }
  return { chars, skip: hidden, types, paired: out, e }
}
/** Direction of each paired bracket (rule N0), null for every other character. */
export function resolveBrackets(text: string, paragraphRtl?: boolean): Array<'L' | 'R' | null> {
  return analyzeParagraph(text, paragraphRtl).paired
}
/**
 * The direction every neutral character (brackets, quotes, punctuation, symbols, spaces) ends up with: rule N0 for paired brackets, then N1 (a run of neutrals
 * between two strong characters of one direction takes it; numbers count as R) and N2 (otherwise the paragraph's direction), on the types W1 to W7 left.
 * Characters that are not neutral give null.
 */
export function resolveNeutrals(text: string, paragraphRtl?: boolean): Array<'L' | 'R' | null> {
  const { chars, skip, types, paired, e } = analyzeParagraph(text, paragraphRtl)
  const dirs: Array<'L' | 'R' | null> = chars.map(() => null)
  const live: number[] = []
  chars.forEach((_, i) => { if (!skip[i]) live.push(i) })
  const strong = (i: number): 'L' | 'R' | null => paired[i] ?? strongOf(types[i])
  for (let k = 0; k < live.length; k++) {
    const first = live[k]
    if (paired[first] || strong(first)) continue
    let end = k
    while (end + 1 < live.length && !paired[live[end + 1]] && !strong(live[end + 1])) end++
    const lead = k === 0 ? e : strong(live[k - 1]) ?? e
    const trail = end === live.length - 1 ? e : strong(live[end + 1]) ?? e
    const dir = lead === trail ? lead : e
    for (let m = k; m <= end; m++) dirs[live[m]] = dir
    k = end
  }
  paired.forEach((d, i) => { if (d) dirs[i] = d })
  return dirs
}

/**
 * The full Unicode bidi algorithm (UAX #9) for one paragraph: explicit embeddings, overrides and isolates (rules X1 to X10: LRE RLE LRO RLO PDF LRI RLI FSI PDI), isolating run
 * sequences with their sos / eos, then the weak, neutral and implicit rules. Returns the resolved embedding level of every code point (a removed control takes the level of the
 * character before it). A character is drawn mirrored (rule L4) exactly when its level is odd, which is what `analyzeRuns` needs: the export draws each word alone and cannot do it.
 */
const MAX_DEPTH = 125
const isInitiator = (c: string): boolean => c === '\u2066' || c === '\u2067' || c === '\u2068'
const isEmbedding = (c: string): boolean => c >= '\u202A' && c <= '\u202E'
const BN_CHAR = /[\u00AD\u200B-\u200D\u2060\uFEFF]/
/**
 * User-typed text can carry the bidi OVERRIDES (U+202D LRO, U+202E RLO). An override forces every character after it, across later words, to one direction. The browser
 * draws that; the exporter draws each word as a token of its own (and the word segmenter attaches a control to the character before it, never to the word it governs),
 * so the real text exported unforced while the stroke copy, drawn by the browser, followed the override: a misplaced stroke. They are also what "Trojan Source" text uses
 * to show characters in a different order than they are read. Both the preview and the export therefore treat them as the matching EMBEDDING (LRE / RLE: same nesting,
 * letters keep their own direction), which the exporter does follow. Everything else is returned unchanged.
 */
export const neutralizeBidiOverrides = (text: string): string => (text && /[\u202D\u202E]/.test(text) ? text.replace(/\u202D/g, '\u202A').replace(/\u202E/g, '\u202B') : text)
/** True when the text holds an explicit embedding, override or isolate control (U+202A to U+202E, U+2066 to U+2069). */
export const hasExplicitBidi = (text: string): boolean => /[\u202A-\u202E\u2066-\u2069]/.test(text)
export function resolveLevels(text: string, paragraphRtl?: boolean, forcedOut?: Array<'L' | 'R' | null>, openOut?: string[]): number[] {
  const chars = [...text]
  const n = chars.length
  const matchPdi: number[] = chars.map(() => -1)
  const matchInit: number[] = chars.map(() => -1)
  { const open: number[] = []; chars.forEach((c, i) => { if (isInitiator(c)) open.push(i); else if (c === '\u2069' && open.length) { const o = open.pop() as number; matchPdi[o] = i; matchInit[i] = o } }) }
  // The first strong character outside any isolate decides the paragraph (P2, P3); an FSI decides the same way over its own span.
  const firstStrongRtl = (from: number, to: number): boolean | null => {
    for (let i = from; i < to; i++) {
      const c = chars[i]
      if (isInitiator(c)) { i = matchPdi[i] >= 0 ? matchPdi[i] : to; continue }
      const s = strongClass(c)
      if (s) return s !== 'L'
    }
    return null
  }
  const baseRtl = paragraphRtl ?? firstStrongRtl(0, n) ?? false
  const base = baseRtl ? 1 : 0
  const level: number[] = chars.map(() => base)
  const type: BidiClass[] = chars.map((c) => (isInitiator(c) || c === '\u2069' ? 'ON' : bidiClassOf(c)))
  const removed: boolean[] = chars.map((c) => isEmbedding(c) || BN_CHAR.test(c))
  // X1 to X8
  type Entry = { level: number; override: 'L' | 'R' | null; isolate: boolean; ctl: string }
  const stack: Entry[] = [{ level: base, override: null, isolate: false, ctl: '' }]
  let overflowIsolate = 0
  let overflowEmbedding = 0
  let validIsolate = 0
  const next = (from: number, rtl: boolean): number => (rtl ? (from % 2 ? from + 2 : from + 1) : (from % 2 ? from + 1 : from + 2))
  for (let i = 0; i < n; i++) {
    const c = chars[i]
    const top = stack[stack.length - 1]
    level[i] = top.level
    // The controls still open before this character (what a new line must start with to carry them over, see `RunAnalysis.open`).
    if (openOut) openOut[i] = stack.length > 1 ? stack.slice(1).map((e) => e.ctl).join('') : ''
    if (forcedOut) forcedOut[i] = top.override && !isEmbedding(c) && !isInitiator(c) && c !== '\u2069' && !BN_CHAR.test(c) ? top.override : null
    if (c === '\u202A' || c === '\u202B' || c === '\u202D' || c === '\u202E') {
      const nl = next(top.level, c === '\u202B' || c === '\u202E')
      if (nl <= MAX_DEPTH && overflowIsolate === 0 && overflowEmbedding === 0) stack.push({ level: nl, override: c === '\u202D' ? 'L' : c === '\u202E' ? 'R' : null, isolate: false, ctl: c })
      else if (overflowIsolate === 0) overflowEmbedding++
    } else if (c === '\u202C') {
      if (overflowIsolate > 0) { /* nothing */ } else if (overflowEmbedding > 0) overflowEmbedding--
      else if (!top.isolate && stack.length >= 2) stack.pop()
    } else if (isInitiator(c)) {
      if (top.override) type[i] = top.override
      const rtl = c === '\u2067' || (c === '\u2068' && (firstStrongRtl(i + 1, matchPdi[i] >= 0 ? matchPdi[i] : n) ?? false))
      const nl = next(top.level, rtl)
      if (nl <= MAX_DEPTH && overflowIsolate === 0 && overflowEmbedding === 0) { validIsolate++; stack.push({ level: nl, override: null, isolate: true, ctl: c }) } else overflowIsolate++
    } else if (c === '\u2069') {
      if (overflowIsolate > 0) overflowIsolate--
      else if (validIsolate > 0) {
        overflowEmbedding = 0
        while (!stack[stack.length - 1].isolate) stack.pop()
        stack.pop()
        validIsolate--
      }
      const now = stack[stack.length - 1]
      level[i] = now.level
      if (now.override) type[i] = now.override
    } else if (!removed[i] && top.override) type[i] = top.override
  }
  // X9, X10: what is left is cut into level runs, and the runs joined across matching isolates into isolating run sequences.
  const vis: number[] = []
  chars.forEach((_, i) => { if (!removed[i]) vis.push(i) })
  const runs: number[][] = []
  vis.forEach((i) => { const last = runs[runs.length - 1]; if (last && level[last[last.length - 1]] === level[i]) last.push(i); else runs.push([i]) })
  const runStartingAt = new Map<number, number>()
  runs.forEach((r, k) => runStartingAt.set(r[0], k))
  const endsRun = new Set(runs.map((r) => r[r.length - 1]))
  const visPos = new Map<number, number>()
  vis.forEach((i, k) => visPos.set(i, k))
  const out: number[] = level.slice()
  for (const r of runs) {
    const first = r[0]
    if (chars[first] === '\u2069' && matchInit[first] >= 0 && endsRun.has(matchInit[first])) continue
    const seq: number[] = []
    let cur: number[] | undefined = r
    while (cur) {
      seq.push(...cur)
      const last = cur[cur.length - 1]
      const nextRun: number | undefined = isInitiator(chars[last]) && matchPdi[last] >= 0 ? runStartingAt.get(matchPdi[last]) : undefined
      cur = nextRun === undefined ? undefined : runs[nextRun]
    }
    const lvl = level[seq[0]]
    const e: 'L' | 'R' = lvl % 2 ? 'R' : 'L'
    const before = visPos.get(seq[0]) as number
    const prevLevel = before > 0 ? level[vis[before - 1]] : base
    const lastCh = seq[seq.length - 1]
    const after = (visPos.get(lastCh) as number) + 1
    const nextLevel = isInitiator(chars[lastCh]) || after >= vis.length ? base : level[vis[after]]
    const sos: 'L' | 'R' = Math.max(lvl, prevLevel) % 2 ? 'R' : 'L'
    const eos: 'L' | 'R' = Math.max(lvl, nextLevel) % 2 ? 'R' : 'L'
    const original = seq.map((i) => type[i])
    const t = weakTypes(original, original.map(() => false), sos)
    // N0: paired brackets of this sequence (only characters that are still neutral).
    const dirOf: Array<'L' | 'R' | null> = seq.map(() => null)
    const open: Array<{ closer: string; at: number }> = []
    const pairs: Array<[number, number]> = []
    for (let k = 0; k < seq.length; k++) {
      if (t[k] !== 'ON') continue
      const ch = chars[seq[k]]
      const closer = BRACKET_PAIRS[ch]
      if (closer) { if (open.length >= 63) break; open.push({ closer: canonicalBracket(closer), at: k }); continue }
      if (CLOSERS.has(canonicalBracket(ch))) for (let m = open.length - 1; m >= 0; m--) if (open[m].closer === canonicalBracket(ch)) { pairs.push([open[m].at, k]); open.length = m; break }
    }
    pairs.sort((a, b) => a[0] - b[0])
    const strongAt = (k: number): 'L' | 'R' | null => dirOf[k] ?? strongOf(t[k])
    for (const [o, c] of pairs) {
      let inside: 'L' | 'R' | null = null
      for (let k = o + 1; k < c; k++) { const s = strongAt(k); if (s === e) { inside = e; break } if (s) inside = inside ?? s }
      if (!inside) continue
      let dir: 'L' | 'R' = e
      if (inside !== e) {
        let ctx: 'L' | 'R' = sos
        for (let k = o - 1; k >= 0; k--) { const s = strongAt(k); if (s) { ctx = s; break } }
        dir = ctx === inside ? inside : e
      }
      dirOf[o] = dir
      dirOf[c] = dir
      // A combining mark that followed a bracket takes the bracket's direction.
      for (const b of [o, c]) for (let k = b + 1; k < seq.length && original[k] === 'NSM'; k++) dirOf[k] = dir
    }
    // N1, N2
    const resolved: Array<'L' | 'R' | 'EN' | 'AN' | null> = seq.map((_, k) => dirOf[k] ?? (t[k] === 'L' || t[k] === 'R' || t[k] === 'EN' || t[k] === 'AN' ? t[k] : null) as 'L' | 'R' | 'EN' | 'AN' | null)
    for (let k = 0; k < seq.length; k++) {
      if (resolved[k]) continue
      let end = k
      while (end + 1 < seq.length && !resolved[end + 1]) end++
      const prev = resolved[k - 1]
      const following = resolved[end + 1]
      const lead = k === 0 || !prev ? sos : strongOf(prev) ?? sos
      const trail = end === seq.length - 1 || !following ? eos : strongOf(following) ?? eos
      const dir = lead === trail ? lead : e
      for (let m = k; m <= end; m++) resolved[m] = dir
      k = end
    }
    // I1, I2
    seq.forEach((i, k) => {
      const r2 = resolved[k] ?? e
      out[i] = lvl % 2 ? (r2 === 'R' ? lvl : lvl + 1) : r2 === 'L' ? lvl : r2 === 'R' ? lvl + 1 : lvl + 2
    })
  }
  // A removed control takes the level of the character before it.
  for (let i = 0; i < n; i++) if (removed[i]) out[i] = i > 0 ? out[i - 1] : base
  return out
}
const bracketCache = new WeakMap<readonly string[], Array<'L' | 'R' | null>>()
const bracketsOf = (parts: readonly string[]): Array<'L' | 'R' | null> => {
  let hit = bracketCache.get(parts)
  if (!hit) { hit = resolveBrackets(parts.join('')); bracketCache.set(parts, hit) }
  return hit
}
/** The part's text with each paired bracket between two marks of its resolved direction, or undefined when the part holds none. */
function markBrackets(parts: readonly string[], index: number): string | undefined {
  const all = bracketsOf(parts)
  let at = 0
  for (let i = 0; i < index; i++) at += [...parts[i]].length
  const chars = [...parts[index]]
  if (!chars.some((_, k) => all[at + k])) return undefined
  return chars.map((ch, k) => { const d = all[at + k]; return d ? `${MARK[d]}${ch}${MARK[d]}` : ch }).join('')
}

/**
 * A hyphen between digits ("24-7") is raised to the digits' height by the font's contextual alternates when the browser shapes the whole number, in the real text and
 * in its SVG stroke alike. The exporter draws words one at a time and the word segmenter cuts "24-7" at the hyphen, so the real text lost the raise and sat about 1.5
 * px lower than its stroke (measured). A number part with a hyphen or slash between digits is drawn without contextual alternates in both copies.
 */
export const DIGIT_JOINER = /\p{Nd}[-\u2010\u2011\u2012\u2013\/]\p{Nd}/u
const NO_CONTEXTUAL = { fontFeatureSettings: '"calt" 0', fontVariantLigatures: 'no-contextual' } as const

/**
 * What the exporter draws differently from the browser in the REAL text of a right-to-left or mixed paragraph (the SVG stroke copy is drawn by the browser, so it is right):
 *  - Letter-spacing. Chromium does not apply it to an Arabic run, and a digit or punctuation mark after an Arabic letter belongs to that run (the script of a common
 *    character is the script before it). The exporter draws a lone number from a canvas that shapes it on its own and DOES space it, so "1,200" after an Arabic word came
 *    out narrower or wider than the stroke (measured: up to 3 px off at 54 px type). Those characters get `letter-spacing: 0`, a no-op in the browser.
 *  - Mirroring. A bracket, guillemet or angle bracket drawn right-to-left (odd bidi level) is replaced by its mirror image glyph in the browser; the exporter draws each
 *    word on its own, as left-to-right, and does not. The exported video showed ")Arabic(" where the preview showed "(Arabic)". A character at an odd level is written as
 *    its counterpart inside a left-to-right isolate (drawn as it is, in the browser and in the canvas) between two right-to-left marks, so it keeps the place the pair gave it.
 * `analyzeRuns` decides it once for the whole paragraph (white space left out), `realRuns` writes a piece of it (a line, word, unit or part) starting at `start` characters in.
 */
export interface RunAnalysis { unspaced: boolean[]; swap: boolean[]; /** Per character: the direction an override (LRO / RLO) forces on it, or null. */ forced?: Array<'L' | 'R' | null>
  /** Per character (white space left out, like `forced`): the explicit controls still open before it, only for text with an override. A wrapped line starts with them so an override opened on an earlier line holds on this one. */
  open?: string[]
  /**
   * Right-to-left paragraphs only: per character (white space left out), is it a digit, a separator or a bracket the browser draws at an EVEN bidi level, i.e. inside a left-to-right run
   * (a number, "(d)" after a Latin word)? The exporter draws each word as ONE token with `fillText`, aligned to the side of its element's `direction` (the right edge in a
   * right-to-left element), and the canvas advance of such a token differs from the browser's box (kerning pairs, "1,234.5" about 0.5 px per character at 97 px type), so its glyphs sat 2 to
   * 4 px off whichever edge it is anchored to. `realRuns` writes each such character in a `direction: ltr` span of its own (no `unicode-bidi`: ordering, shaping and kerning stay the
   * browser's), which makes it a token placed from the browser's own box. Letters are left alone (a Latin word in a Hebrew paragraph measured 0 hot pixels).
   */
  ltr?: boolean[] }
const unspacedStyle = { letterSpacing: 0 } as const
const LTR_CHAR_STYLE = { direction: 'ltr' } as const
const SPACE_OR_MARK = /[\s\u200e\u200f\u061c\u2066-\u2069]/
const MATH_MIRROR = '∈∋∉∌∊∍∋∈∌∉∍∊∼∽∽∼≃⋍≅≌≌≅≒≓≓≒≔≕≕≔≤≥≥≤≦≧≧≦≨≩≩≨≪≫≫≪≲≳≳≲≴≵≵≴≶≷≷≶≸≹≹≸≺≻≻≺≼≽≽≼≾≿≿≾⊀⊁⊁⊀⊂⊃⊃⊂⊄⊅⊅⊄⊆⊇⊇⊆⊈⊉⊉⊈⊊⊋⊋⊊⊏⊐⊐⊏⊑⊒⊒⊑⊢⊣⊣⊢⊰⊱⊱⊰⊲⊳⊳⊲⊴⊵⊵⊴⊶⊷⊷⊶⋉⋊⋊⋉⋋⋌⋌⋋⋍≃⋐⋑⋑⋐⋖⋗⋗⋖⋘⋙⋙⋘⋚⋛⋛⋚⋜⋝⋝⋜⋞⋟⋟⋞⋠⋡⋡⋠⋢⋣⋣⋢⋤⋥⋥⋤⋦⋧⋧⋦⋨⋩⋩⋨⋪⋫⋫⋪⋬⋭⋭⋬⋰⋱⋱⋰⋲⋺⋳⋻⋴⋼⋶⋽⋷⋾⋺⋲⋻⋳⋼⋴⋽⋶⋾⋷⟜⊸⦛∡⦠∢⦣∠⧏⧐⧐⧏⧑⧒⧒⧑⧔⧕⧕⧔⧵∕⩽⩾⩾⩽⩿⪀⪀⩿⪁⪂⪂⪁⪃⪄⪄⪃⪅⪆⪆⪅⪇⪈⪈⪇⪉⪊⪊⪉⪋⪌⪌⪋⪍⪎⪎⪍⪏⪐⪐⪏⪑⪒⪒⪑⪓⪔⪔⪓⪕⪖⪖⪕⪗⪘⪘⪗⪙⪚⪚⪙⪛⪜⪜⪛⪝⪞⪞⪝⪟⪠⪠⪟⪯⪰⪰⪯⪱⪲⪲⪱⪳⪴⪴⪳⪵⪶⪶⪵⪷⪸⪸⪷⪹⪺⪺⪹⫞⊦⫣⊩⫤⊨⫥⊫⫮∤⫹⫺⫺⫹⯾∟⸢⸣⸣⸢⸤⸥⸥⸤﹙﹚﹚﹙﹛﹜﹜﹛﹝﹞﹞﹝﹤﹥﹥﹤＜＞＞＜'
const MIRROR: Readonly<Record<string, string>> = (() => {
  const m: Record<string, string> = { '<': '>', '>': '<', '\u00AB': '\u00BB', '\u00BB': '\u00AB', '\u2039': '\u203A', '\u203A': '\u2039' }
  for (const [open, close] of Object.entries(BRACKET_PAIRS)) if (open && close) { m[open] = close; m[close] = open }
  // Mathematical and other mirrored symbols (relations, set and logic operators, ceilings, angle forms): pairs "character, mirror image", the ones the browser really mirrors with
  // a glyph of its own (checked against Chromium; Bidi_Mirrored characters whose font has no counterpart glyph are left out).
  for (let i = 0; i + 1 < MATH_MIRROR.length; i += 2) m[MATH_MIRROR[i]] = MATH_MIRROR[i + 1]
  return m
})()
/** The mirror image of a character the browser draws mirrored at an odd bidi level, or undefined. */
export const mirrorOf = (ch: string): string | undefined => MIRROR[ch]
/** Positions of the paragraph's characters, white space and direction marks left out: the running count a piece starts at. */
export function pieceStarts(pieces: readonly string[]): number[] {
  const out: number[] = []
  let n = 0
  for (const t of pieces) { out.push(n); for (const ch of t) if (!SPACE_OR_MARK.test(ch)) n++ }
  return out
}
export function analyzeRuns(text: string, paragraphRtl?: boolean): RunAnalysis {
  const rtl = paragraphRtl ?? isRtlText(text)
  const all = [...text]
  const compact: number[] = all.map(() => -1)
  let n = 0
  all.forEach((ch, i) => { if (!SPACE_OR_MARK.test(ch)) compact[i] = n++ })
  const unspaced = Array.from({ length: n }, () => false)
  const swap = Array.from({ length: n }, () => false)
  // Overrides (LRO / RLO): the exporter draws each word as a token of its own, so a forced character carries its own override control in `realRuns`.
  let forced: Array<'L' | 'R' | null> | undefined
  let open: string[] | undefined
  if (/[\u202A-\u202E\u2066-\u2068]/.test(text)) {
    const raw: Array<'L' | 'R' | null> = all.map(() => null)
    const rawOpen: string[] = all.map(() => '')
    resolveLevels(text, paragraphRtl, raw, rawOpen)
    const compactOf = <T,>(src: T[]): T[] => { const o = Array.from({ length: n }, () => src[0]); all.forEach((_, i) => { if (compact[i] >= 0) o[compact[i]] = src[i] }); return o }
    if (/[\u202D\u202E]/.test(text)) {
      forced = compactOf(raw)
      // A left-to-right override in a left-to-right paragraph with no right-to-left letter anywhere changes nothing the exporter could get wrong: the text is left as it is.
      if (!(paragraphRtl ?? isRtlText(text)) && !all.some((c) => strongClass(c) === 'R' || strongClass(c) === 'AL')) forced = forced.map((d) => (d === 'L' ? null : d))
    }
    // The controls still open before each character: for an override only where it forces something, for an embedding or isolate wherever one is open (final36: LRE / RLE / LRI / RLI / FSI
    // are lost at a unit's or a wrapped line's edge just like an override is, and "(20%)" inside an RLE came out in the wrong place in word and unit entrance).
    if (forced?.some(Boolean) || (!forced && rawOpen.some(Boolean))) {
      // A zero-width isolate control or mark right before a character is part of the text that character's piece is written with, so the carry is what was open before THAT control
      // (otherwise a line that starts with an isolate got it twice, once as the carry and once as its own text, and the second PDI left the first one open to the end of the line).
      open = Array.from({ length: n }, () => '')
      all.forEach((_, i) => { if (compact[i] < 0) return; let j = i; while (j > 0 && /[\u2066-\u2069\u200e\u200f\u061c]/.test(all[j - 1])) j--; (open as string[])[compact[i]] = rawOpen[j] })
    }
  }
  // Characters drawn inside a left-to-right run of a right-to-left paragraph (see `RunAnalysis.ltr`).
  let ltr: boolean[] | undefined
  if (rtl && all.some((c) => /[\p{N}\p{P}\p{S}]/u.test(c))) {
    const levels = resolveLevels(text, rtl)
    const mark = Array.from({ length: n }, () => false)
    all.forEach((ch, i) => { if (compact[i] >= 0 && levels[i] % 2 === 0 && !strongClass(ch) && /[\p{N}\p{P}\p{S}]/u.test(ch)) mark[compact[i]] = true })
    // A letter in the same word as a marked character (the "d" of "(d)", the "abc" of "abc,") is written the same way: right-aligned next to left-anchored spans the exporter put it
    // letter-spacing (about 2 px at 97 px type) off its box, 133 to 171 hot pixels (final43). A word without any marked character is left alone (a plain Latin word measured 0).
    const wordIdx: number[] = []
    let hasMarked = false
    const flushWord = () => { if (hasMarked) for (const k of wordIdx) mark[k] = true; wordIdx.length = 0; hasMarked = false }
    all.forEach((ch, i) => {
      if (compact[i] < 0) { if (/\s/.test(ch)) flushWord(); return }
      const k = compact[i]
      if (mark[k]) { wordIdx.push(k); hasMarked = true }
      else if (strongClass(ch) === 'L' && levels[i] % 2 === 0) wordIdx.push(k)
      else flushWord()
    })
    flushWord()
    if (mark.some(Boolean)) ltr = mark
  }
  if (!all.some((ch) => MIRROR[ch])) {
    // Nothing to mirror: only the letter-spacing runs after Arabic text are left to find.
    if (!all.some((c) => strongClass(c) === 'AL')) return { unspaced, swap, forced, open, ltr }
  }
  // The browser itemizes SCRIPTS over the text in logical order: a letter sets the script, any other character takes the one before it, and a closing bracket takes the script
  // its opening bracket had (so "(b)" after Arabic text stays in the Arabic run, and so does the " (d)" after it). Arabic runs take no letter spacing (measured, Chromium).
  let arabic = false
  const opened: boolean[] = []
  all.forEach((ch, i) => {
    if (compact[i] < 0) return
    const c = strongClass(ch)
    if (c) { arabic = c === 'AL'; return }
    const isCloser = CLOSERS.has(canonicalBracket(ch))
    if (isCloser && opened.length) arabic = opened.pop() as boolean
    else if (BRACKET_PAIRS[ch]) opened.push(arabic)
    if (arabic && /[\p{N}\p{P}\p{S}]/u.test(ch)) unspaced[compact[i]] = true
  })
  // Mirroring (rule L4): a character drawn at an odd embedding level, which the whole algorithm (explicit embeddings, overrides and isolates included) decides.
  if (all.some((ch) => MIRROR[ch])) {
    const levels = resolveLevels(text, paragraphRtl)
    all.forEach((ch, i) => { if (MIRROR[ch] && compact[i] >= 0) swap[compact[i]] = levels[i] % 2 === 1 })
  }
  return { unspaced, swap, forced, open, ltr }
}
/**
 * Arabic joining type of a character (D dual-joining, R right-joining, T transparent mark, U none): what a letter needs from its neighbours to keep the shape the browser
 * gives it when the letters are drawn one at a time (see `overrideRun`).
 */
const ARABIC_RIGHT_JOINING = new Set([0x622, 0x623, 0x624, 0x625, 0x627, 0x629, 0x62F, 0x630, 0x631, 0x632, 0x648, 0x671, 0x672, 0x673, 0x675, 0x676, 0x677, 0x698, 0x6C0, 0x6C3, 0x6D5, 0x6D2, 0x6D3, 0x6CF, 0x6CD])
function joinType(ch: string): 'D' | 'R' | 'T' | 'U' {
  const c = ch.codePointAt(0) as number
  if ((c >= 0x64B && c <= 0x65F) || c === 0x670 || (c >= 0x6D6 && c <= 0x6ED && c !== 0x6D9 && c !== 0x6DD && c !== 0x6DE && c !== 0x6E5 && c !== 0x6E6 && c !== 0x6E9)) return 'T'
  if (c === 0x621) return 'U'
  if (ARABIC_RIGHT_JOINING.has(c) || (c >= 0x688 && c <= 0x699) || (c >= 0x6C4 && c <= 0x6CB)) return 'R'
  if ((c >= 0x620 && c <= 0x64A) || c === 0x640 || (c >= 0x66E && c <= 0x66F) || (c >= 0x671 && c <= 0x6D3) || (c >= 0x6FA && c <= 0x6FC) || (c >= 0x750 && c <= 0x77F)) return 'D'
  return 'U'
}
const GRAPHEMES = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null
const graphemesOf = (t: string): string[] => (GRAPHEMES ? [...GRAPHEMES.segment(t)].map((g) => g.segment) : t.match(/\P{M}\p{M}*/gu) ?? [])
/**
 * Arabic presentation forms (U+FE70 to U+FEFC) by base letter: [isolated, final, initial, medial] (right-joining letters have the first two). Built once from the block's
 * order and its compatibility decompositions, so nothing is typed by hand. Lam + alef ligatures are keyed by the two letters.
 */
let PRESENTATION: Map<string, string[]> | undefined
function presentationForms(): Map<string, string[]> {
  if (PRESENTATION) return PRESENTATION
  const m = new Map<string, string[]>()
  for (let cp = 0xFE80; cp <= 0xFEFC; cp++) {
    const ch = String.fromCodePoint(cp)
    const base = ch.normalize('NFKC')
    if (base === ch) continue
    const list = m.get(base) ?? []
    list.push(ch)
    m.set(base, list)
  }
  PRESENTATION = m
  return m
}
/**
 * A word of text inside an override (LRO forces every character to read left to right, RLO right to left), written so the exporter draws it as the browser draws the real
 * run. The exporter draws each word as a token of its own and ignores the override (and a joiner cannot reach across tokens), so the characters are written in the order
 * they appear on screen (reversed for RLO, brackets mirrored: an RLO character sits at an odd level) in a left-to-right isolate. A group of right-to-left letters would be put
 * back in its own order by the browser and the canvas, so it is written reversed, and Arabic letters as their presentation forms chosen from the letters around them
 * (reversing a shaped string would join the wrong sides), each group in an isolate of its own so a neighbour cannot reorder it.
 */
export function overrideRun(run: string, dir: 'L' | 'R', key: number): React.ReactNode {
  const clusters = graphemesOf(run)
  const strongR = clusters.map((g) => strongClass(g[0]) === 'R' || strongClass(g[0]) === 'AL')
  const kind = clusters.map((g) => joinType(g[0]))
  const prevBase = (k: number): number => { for (let m = k - 1; m >= 0; m--) if (kind[m] !== 'T') return m; return -1 }
  const nextBase = (k: number): number => { for (let m = k + 1; m < clusters.length; m++) if (kind[m] !== 'T') return m; return -1 }
  const forms = presentationForms()
  const shown: string[] = []
  for (let k = 0; k < clusters.length; k++) {
    const g = clusters[k]
    if (!strongR[k]) { shown.push(dir === 'R' ? (MIRROR[g] ?? g) : g); continue }
    if (strongClass(g[0]) !== 'AL' || kind[k] === 'T') { shown.push(g); continue }
    const p = prevBase(k)
    const n = nextBase(k)
    // lam + alef is one ligature glyph
    if (dir === 'R' && g[0] === '\u0644' && n === k + 1 && 'آأإا'.includes(clusters[n][0])) {
      const lig = forms.get(g[0] + clusters[n][0])
      if (lig) { const joinsPrevL = p >= 0 && kind[p] === 'D'; shown.push(lig[joinsPrevL && lig[1] ? 1 : 0] ?? g); shown.push(''); k++; continue }
    }
    // Chromium shapes a forced left-to-right run of Arabic letters with the joining chain read the other way (measured: in LRO "خدمات" the final letter has its initial form, the
    // alef its final form, no lam-alef ligature), so for LRO the neighbours swap roles.
    const before = dir === 'L' ? n : p
    const after = dir === 'L' ? p : n
    const joinsPrev = before >= 0 && kind[before] === 'D' && (kind[k] === 'D' || kind[k] === 'R')
    const joinsNext = after >= 0 && kind[k] === 'D' && (kind[after] === 'D' || kind[after] === 'R')
    const f = forms.get(g[0])
    if (!f) { shown.push(g); continue }
    const marks = g.slice(1)
    const idx = f.length >= 4 ? (joinsPrev && joinsNext ? 3 : joinsNext ? 2 : joinsPrev ? 1 : 0) : joinsPrev ? 1 : 0
    shown.push((f[idx] ?? f[0]) + marks)
  }
  // visual (screen, left to right) order of the shown clusters
  const idxs = shown.map((_, k) => k).filter((k) => shown[k] !== '' || clusters[k] === undefined)
  const visual = (dir === 'R' ? idxs.slice().reverse() : idxs)
  const kids: React.ReactNode[] = []
  let text = ''
  let group: number[] = []
  const flushGroup = () => { if (group.length) { kids.push(<span key={kids.length} style={{ unicodeBidi: 'isolate', direction: 'ltr' }}>{group.map((k) => shown[k]).reverse().join('')}</span>); group = [] } }
  for (const k of visual) {
    if (strongR[k]) { if (text) { kids.push(text); text = '' } group.push(k) } else { if (group.length) flushGroup(); text += shown[k] }
  }
  flushGroup()
  if (text) kids.push(text)
  return <span key={key} data-testid="override-run" style={{ unicodeBidi: 'isolate', direction: 'ltr' }}>{kids}</span>
}
/** For each wrapped line of a paragraph, the explicit controls still open where it starts ('' when none): an override opened on an earlier line holds on this one. */
export function openAtLines(lines: readonly string[]): string[] {
  if (!lines.some((l) => /[\u202A-\u202E\u2066-\u2068]/.test(l))) return lines.map(() => '')
  const a = analyzeRuns(lines.join(' '))
  const starts = pieceStarts(lines)
  return lines.map((_, i) => a.open?.[starts[i]] ?? '')
}
/**
 * The on-screen (left to right) order of the words of ONE line, by the bidi algorithm (rule L2 over the words and the spaces between them: each takes the level of its first
 * visible character, a space its own). `carry` is the explicit controls still open where the line starts (see `openAtLines`). Used where every word is placed on its own
 * (studio captions), so an override (LRO / RLO) orders the words the way the browser orders them in a paragraph. Entries are word indexes; with `gaps` the space after
 * word `i` is listed as `-(i + 1)` (a space inside an override sits at the other edge of it, which shows as a double gap).
 */
export function visualWordOrder(words: readonly string[], paragraphRtl: boolean, carry = '', gaps = false): number[] {
  const text = carry + words.join(' ')
  const levels = resolveLevels(text, paragraphRtl)
  const items: number[] = []
  const lv: Record<number, number> = {}
  let at = [...carry].length
  words.forEach((w, i) => {
    const cs = [...w]
    let k = cs.findIndex((c) => !isEmbedding(c) && !/[\u2066-\u2069\u200e\u200f\u061c]/.test(c))
    if (k < 0) k = 0
    items.push(i)
    lv[i] = levels[at + k] ?? (paragraphRtl ? 1 : 0)
    at += cs.length
    if (i < words.length - 1) { items.push(-(i + 1)); lv[-(i + 1)] = levels[at] ?? (paragraphRtl ? 1 : 0); at += 1 }
  })
  const order = items.slice()
  const all = order.map((x) => lv[x])
  const max = Math.max(0, ...all)
  const minOdd = all.filter((x) => x % 2 === 1).reduce((m, x) => Math.min(m, x), Infinity)
  for (let level = max; Number.isFinite(minOdd) && level >= minOdd; level--) {
    let i = 0
    while (i < order.length) {
      if (lv[order[i]] >= level) {
        let j = i
        while (j + 1 < order.length && lv[order[j + 1]] >= level) j++
        const part = order.slice(i, j + 1).reverse()
        part.forEach((v, k) => { order[i + k] = v })
        i = j + 1
      } else i++
    }
  }
  return gaps ? order : order.filter((x) => x >= 0)
}
/** A piece of the paragraph written for the exporter's drawing; the piece itself when nothing in it needs it. */
export function realRuns(piece: string, start: number, a: RunAnalysis | undefined, carry = false): React.ReactNode {
  if (!a) return piece
  if (carry && a.open?.[start]) return <>{a.open[start]}{realRuns(piece, start, a)}</>
  const out: React.ReactNode[] = []
  let plain = ''
  let run = ''
  let at = start
  const flush = () => { if (plain) out.push(plain); plain = '' }
  const flushRun = () => { if (run) { flush(); out.push(<span key={out.length} data-testid="unspaced-run" style={unspacedStyle}>{run}</span>); run = '' } }
  let forcedRun = ''
  let forcedDir: 'L' | 'R' | null = null
  const flushForced = () => { if (forcedRun && forcedDir) { flush(); out.push(overrideRun(forcedRun, forcedDir, out.length)) } forcedRun = ''; forcedDir = null }
  for (const ch of piece) {
    if (SPACE_OR_MARK.test(ch)) { flushForced(); flushRun(); plain += ch; continue }
    const i = at++
    // An override forces the character's direction; the word's own copy of the override makes the exporter's canvas draw it the way the browser draws the real run (order, mirroring).
    const f = a.forced?.[i] ?? null
    if (f) { flushRun(); flush(); if (forcedDir !== f) flushForced(); forcedDir = f; forcedRun += ch; continue }
    flushForced()
    if (a.swap[i]) { flushRun(); plain += '\u200f'; flush(); out.push(<span key={out.length} data-testid="mirrored-char" style={{ unicodeBidi: 'isolate', direction: 'ltr' }}>{MIRROR[ch]}</span>); plain += '\u200f'; continue }
    if (a.unspaced[i]) { run += ch; continue }
    if (a.ltr?.[i]) { flushRun(); flush(); out.push(<span key={out.length} data-testid="ltr-char" style={LTR_CHAR_STYLE}>{ch}</span>); continue }
    flushRun(); plain += ch
  }
  flushForced(); flushRun(); flush()
  return out.length === 1 && typeof out[0] === 'string' ? out[0] : out.length === 0 ? '' : <>{out}</>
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
  const marked = markBrackets(parts, index)
  if (marked !== undefined) ctx.text = marked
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
  const oblique = syntheticItalic(host)
  const fontCss: React.CSSProperties = { fontFamily: host.fontFamily, fontSize: fontSizePx, fontWeight: host.fontWeight, fontStyle: oblique ? 'normal' : host.fontStyle, letterSpacing: host.letterSpacing }
  return (
    <svg aria-hidden="true" data-testid="unit-stroke" width={w + 2 * pad} height={(inline ? (asc + desc) * fontSizePx : lineHeightPx) + 2 * pad} style={{ position: 'absolute', ...(rtl && inline ? { right: -pad } : { left: -pad }), top: -pad, overflow: 'visible', pointerEvents: 'none' }}>
      {/* A right-to-left part hangs from its span's RIGHT edge (not a measured width), so it sits where the browser drew the span. In a right-to-left run SVG's "start" is the right edge. */}
      <text x={rtl ? pad + w : pad} y={base + pad} transform={oblique ? obliqueTransform(rtl ? pad + w : pad, base + pad) : undefined} textAnchor="start" direction={rtl ? 'rtl' : inline ? 'ltr' : undefined} fill={o.color} stroke={o.color} strokeWidth={o.width * fontSizePx * 2} strokeLinejoin="round" strokeLinecap="round" style={{ whiteSpace: 'pre', ...(rtl ? { unicodeBidi: 'embed' as const } : {}), ...fontCss, ...(ctx?.arabic ? { letterSpacing: 'normal' } : {}), ...(DIGIT_JOINER.test(text) ? NO_CONTEXTUAL : {}) }}>{ctx ? `${ctx.pre}${ctx.text ?? text}${ctx.post}` : text}</text>
    </svg>
  )
}

/**
 * The bundled face has no italic. The browser slants it (Skia's synthetic oblique, a skew of 0.25), and a standalone SVG image does not slant the
 * same way as the page (measured: the stroke copy of italic text sat off the fill in the exported frame), so a stroke row of the bundled face is
 * written upright and skewed with an explicit transform about its baseline origin, which is what the synthetic oblique is.
 */
export const SYNTHETIC_OBLIQUE_SKEW_DEG = -14.036
export function syntheticItalic(style: React.CSSProperties): boolean {
  return style.fontStyle === 'italic' && String(style.fontFamily ?? '').includes('Personalization Sans')
}
export const obliqueTransform = (cx: number, cy: number): string => `translate(${cx} ${cy}) skewX(${SYNTHETIC_OBLIQUE_SKEW_DEG}) translate(${-cx} ${-cy})`

export const OutlineStrokeUnderlay: React.FC<{
  typography: LayerTypography
  fontSizePx: number
  /** Width of the text block (the measured layout's own), px in the units the text is drawn in. */
  widthPx: number
  /** The style the text block is drawn with (the same object the real text uses), so position, width, alignment, font and rotation are identical. */
  hostStyle: React.CSSProperties
  lines?: readonly string[]
  /** Paragraph spacing: line indexes that start a paragraph after the first and the gap before each (px, in the units the text is drawn in). */
  paragraphStarts?: readonly number[]
  paragraphGapPx?: number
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
}> = ({ typography, fontSizePx, widthPx, hostStyle, lines = [], paragraphStarts, paragraphGapPx, units, rtl, mixed, rowWords, rowUnits, children, defaultShadow }) => {
  const o = typography.outline
  if (!o) return null
  const lineH = (typeof hostStyle.lineHeight === 'number' ? hostStyle.lineHeight : Number(hostStyle.lineHeight) || 1.2) * fontSizePx
  const weight = hostStyle.fontWeight ?? 400
  const font = `${hostStyle.fontStyle === 'italic' ? 'italic ' : ''}${weight} ${fontSizePx}px ${hostStyle.fontFamily ?? 'sans-serif'}`
  const { asc, desc } = fontEm(font, fontSizePx)
  const align = hostStyle.textAlign === 'center' ? 'center' : hostStyle.textAlign === 'right' || hostStyle.textAlign === 'end' ? 'right' : 'left'
  const x = align === 'center' ? widthPx / 2 : align === 'right' ? widthPx : 0
  const anchor = align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start'
  const baseline = (i: number) => i * lineH + paragraphOffsetPx(paragraphStarts, paragraphGapPx, i) + (lineH - (asc + desc) * fontSizePx) / 2 + asc * fontSizePx
  // The web renderer draws an SVG as a standalone image: fonts are NOT inherited from the HTML around it, so every font property is set on the text itself.
  const oblique = syntheticItalic(hostStyle)
  const fontCss: React.CSSProperties = { fontFamily: hostStyle.fontFamily, fontSize: fontSizePx, fontWeight: hostStyle.fontWeight, fontStyle: oblique ? 'normal' : hostStyle.fontStyle, letterSpacing: hostStyle.letterSpacing }
  const filter = strokeUnderlayShadowFilter(typography, fontSizePx, defaultShadow)
  // The web renderer clips an SVG to its own box (it ignores `overflow: visible`), so the box is padded by everything drawn outside the lines:
  // the stroke, and the shadow's offset and blur.
  // Units that travel or blur reach further than the stroke: the SVG box is padded by their offset and 3 sigma of their blur.
  const reach = rowUnits ? Math.max(0, ...lines.flatMap((l, i) => rowUnits(l, i).map((u) => Math.max(Math.abs(u.shiftX ?? 0), Math.abs(u.lift ?? 0)) + 3 * (u.blur ?? 0)))) : 0
  const pad = strokePad(typography, fontSizePx) + Math.ceil(reach)
  const boxW = widthPx + 2 * pad
  const boxH = lines.length * lineH + paragraphOffsetPx(paragraphStarts, paragraphGapPx, lines.length) + 2 * pad
  const carried = openAtLines(lines)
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
        <BlurGroupMark blurPx={parseFloat(blur.slice(5)) || 0} />
        {typeof children === 'function' ? children(stroke) : children}
        {units ? null : (
          <svg width={boxW} height={boxH} style={{ position: 'absolute', left: -pad, top: -pad, overflow: 'visible', ...(filter ? { filter } : {}) }}>
            {lines.map((line, i) => {
              const rowText = (key: string, us: ReadonlyArray<MixedUnit>) => (
                <text key={key} x={x + pad} y={baseline(i) + pad} transform={oblique ? obliqueTransform(x + pad, baseline(i) + pad) : undefined} textAnchor={rowAnchor} direction={rtl ? 'rtl' : undefined} fill={o.color} stroke={o.color} strokeWidth={o.width * fontSizePx * 2} strokeLinejoin="round" strokeLinecap="round" style={{ whiteSpace: 'pre', ...(rtl ? { unicodeBidi: 'embed' as const } : {}), ...fontCss }}>{mergeUnitRuns(us).map((w, k, all) => <tspan key={k} fillOpacity={w.opacity} strokeOpacity={w.opacity} {...liftShift(w.lift, k > 0 ? all[k - 1].lift : undefined)}>{w.text}</tspan>)}</text>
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
                <text key={i} x={x + pad} y={baseline(i) + pad} transform={oblique ? obliqueTransform(x + pad, baseline(i) + pad) : undefined} textAnchor={rowAnchor} direction={rtl ? 'rtl' : undefined} fill={o.color} stroke={o.color} strokeWidth={o.width * fontSizePx * 2} strokeLinejoin="round" strokeLinecap="round" style={{ whiteSpace: 'pre', ...(rtl ? { unicodeBidi: 'embed' as const } : {}), ...fontCss }}>{rowWords ? mergeWordRuns(rowWords(line, i)).map((w, k) => (
                  <React.Fragment key={k}>{w.gapBefore ? ' ' : null}<tspan fillOpacity={w.opacity} strokeOpacity={w.opacity}>{w.text}</tspan></React.Fragment>
                )) : carried[i] ? carried[i] + line : line || ' '}</text>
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
export const StrokedCtaLabel: React.FC<{ typography: LayerTypography; fontSizePx: number; pillStyle: React.CSSProperties; lines: readonly string[]; paragraphStarts?: readonly number[]; paragraphGapPx?: number; defaultShadow: string; rows: (decorative: boolean) => React.ReactNode }> = ({ typography, fontSizePx, pillStyle, lines, paragraphStarts, paragraphGapPx, defaultShadow, rows }) => {
  const host: React.CSSProperties = { fontFamily: pillStyle.fontFamily, fontWeight: pillStyle.fontWeight, fontStyle: pillStyle.fontStyle, lineHeight: pillStyle.lineHeight, letterSpacing: pillStyle.letterSpacing, fontSize: fontSizePx, textAlign: 'center' }
  const widest = Math.ceil(Math.max(0, ...lines.map((l) => unitWidth(l, host, fontSizePx))))
  return (
    <div style={{ position: 'relative' }}>
      <OutlineStrokeUnderlay typography={typography} fontSizePx={fontSizePx} widthPx={widest} hostStyle={host} lines={lines} paragraphStarts={paragraphStarts} paragraphGapPx={paragraphGapPx} defaultShadow={defaultShadow}>{rows(true)}</OutlineStrokeUnderlay>
      <div style={{ position: 'relative', zIndex: 1 }}>{rows(false)}</div>
    </div>
  )
}
