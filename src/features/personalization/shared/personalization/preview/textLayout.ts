/**
 * Shared, measured text layout for every personalized text layer.
 *
 * ONE function (`layoutText`) decides font size, line breaks, line count and the block's size. The Remotion composition, the editor's
 * selection boxes, collision checks, scrims and the export all read its result (through `layerTextLayout` in `presets.ts`), so none of
 * them estimates text geometry on its own.
 *
 * Measuring: the browser path measures the real text with `@remotion/layout-utils` `measureText` (the font family, weight, style and
 * letter spacing the layer is drawn with). Where no layout is available (tests, SSR, a font that is not loaded yet) the measurer returns
 * null and layout falls back to the historical per-character estimate (`TEXT_CHAR_WIDTH_RATIO`), so saved projects and tests that never
 * had a browser keep exactly the geometry they always had. `source` on the result says which path produced it.
 */
import { measureText } from '@remotion/layout-utils'

/** The width of an average character in em, measured on the bundled face. The historical estimate; kept as the no-browser fallback. */
export const TEXT_CHAR_WIDTH_RATIO = 0.55

export type TextRole = 'headline' | 'businessName' | 'offer' | 'tagline' | 'cta'

/** Weight, line height and tracking each text role is drawn with. Read by `textStyle.ts` (drawing) and by layout (measuring). */
export const ROLE_TEXT_METRICS: Record<TextRole, { fontWeight: number; lineHeight: number; letterSpacingEm: number }> = {
  headline: { fontWeight: 800, lineHeight: 1.08, letterSpacingEm: -0.02 },
  businessName: { fontWeight: 800, lineHeight: 1.12, letterSpacingEm: -0.01 },
  offer: { fontWeight: 800, lineHeight: 1.1, letterSpacingEm: -0.01 },
  tagline: { fontWeight: 500, lineHeight: 1.25, letterSpacingEm: 0.03 },
  cta: { fontWeight: 800, lineHeight: 1.15, letterSpacingEm: 0.01 },
}

/** The call-to-action pill's padding, in em of its font size (horizontal each side, vertical each side). Drawing and measuring both read these. */
export const CTA_PAD_X_EM = 1.1
export const CTA_PAD_Y_EM = 0.4

export type HorizontalAlign = 'left' | 'center' | 'right' | 'justify' | 'start' | 'end'
export type VerticalAlign = 'top' | 'middle' | 'bottom'
export const HORIZONTAL_ALIGNS: readonly HorizontalAlign[] = ['left', 'center', 'right', 'justify', 'start', 'end']
export const VERTICAL_ALIGNS: readonly VerticalAlign[] = ['top', 'middle', 'bottom']

export function normalizeHorizontalAlign(value: unknown): HorizontalAlign | undefined {
  return typeof value === 'string' && (HORIZONTAL_ALIGNS as readonly string[]).includes(value) ? (value as HorizontalAlign) : undefined
}
export function normalizeVerticalAlign(value: unknown): VerticalAlign | undefined {
  return typeof value === 'string' && (VERTICAL_ALIGNS as readonly string[]).includes(value) ? (value as VerticalAlign) : undefined
}

/** Strong right-to-left letters (Hebrew, Arabic, Syriac, Thaana, N'Ko...). Mixed text counts as RTL when its first strong letter is. */
const RTL_LETTER = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u
const LTR_LETTER = /\p{L}/u
export function isRtlText(text: string): boolean {
  for (const ch of text) {
    if (RTL_LETTER.test(ch)) return true
    if (LTR_LETTER.test(ch)) return false
  }
  return false
}

/**
 * True when the text has strong letters of both directions (an Arabic or Hebrew phrase beside Latin words). Such a line must stay ONE bidi run:
 * words drawn as separate `inline-block` boxes are atomic inlines that take the paragraph direction, which reverses the word order of an
 * embedded phrase of the other direction.
 */
export function hasMixedDirection(text: string): boolean {
  // A number isolated by `normalizeBidiHyphen` (U+2066 ... U+2069) spans several words: it needs the same single bidi run.
  if (text.includes('\u2066') && isRtlText(text)) return true
  let rtl = false
  let ltr = false
  for (const ch of text) {
    if (RTL_LETTER.test(ch)) rtl = true
    else if (LTR_LETTER.test(ch)) ltr = true
    if (rtl && ltr) return true
  }
  return false
}

/** `start`/`end` follow the text direction; the rest are already physical. */
export function resolvePhysicalAlign(align: HorizontalAlign, rtl: boolean): 'left' | 'center' | 'right' | 'justify' {
  if (align === 'start') return rtl ? 'right' : 'left'
  if (align === 'end') return rtl ? 'left' : 'right'
  return align
}

export interface TextFont {
  /** Resolved CSS font-family stack, exactly what the element is drawn with. */
  family: string
  weight: number
  style?: 'normal' | 'italic'
  /** Letter spacing in em (`-0.02` = -2%). */
  letterSpacingEm: number
}

/** Width in px of ONE line at `fontSizePx`, or null when it cannot be measured here. */
export type TextMeasurer = (text: string, font: TextFont, fontSizePx: number) => number | null

let layoutProbe: { epoch: number; ok: boolean } | null = null

/**
 * Does this document really lay text out? A narrow word must measure narrower than a wide one. A test double that returns one constant
 * rectangle for every element (or a hidden/zero-size document) fails this, and measurement is then declined instead of trusted.
 */
function documentHasRealLayout(): boolean {
  if (layoutProbe && layoutProbe.epoch === cacheEpoch) return layoutProbe.ok
  let ok = false
  try {
    const font = { fontFamily: 'sans-serif', fontSize: 40, fontWeight: 400 as const }
    const narrow = measureText({ text: 'iiiiiiii', ...font, additionalStyles: { pzEpoch: `probe${cacheEpoch}` } as never }).width
    const wide = measureText({ text: 'MMMMMMMM', ...font, additionalStyles: { pzEpoch: `probe${cacheEpoch}` } as never }).width
    ok = Number.isFinite(narrow) && Number.isFinite(wide) && narrow > 0 && wide > narrow * 1.5
  } catch {
    ok = false
  }
  layoutProbe = { epoch: cacheEpoch, ok }
  return ok
}

/**
 * Real browser measurement through Remotion's layout utilities. Returns null where there is no layout engine (jsdom, SSR).
 *
 * `measureText` keeps its own word cache keyed on text/font/size/spacing only, NOT on whether the font had finished loading, so a width taken
 * while a face was still loading would be served forever. `pzEpoch` is an inert extra key (an unused property on the span's style object) that
 * changes whenever `invalidateTextLayoutCache()` runs, so a font that has just loaded is measured again instead of read from that cache.
 */
export const remotionMeasurer: TextMeasurer = (text, font, fontSizePx) => {
  if (typeof document === 'undefined' || !text) return null
  try {
    if (!documentHasRealLayout()) return null
    const { width } = measureText({
      text,
      fontFamily: font.family,
      fontSize: fontSizePx,
      fontWeight: font.weight,
      letterSpacing: `${font.letterSpacingEm}em`,
      additionalStyles: { ...(font.style === 'italic' ? { fontStyle: 'italic' } : {}), pzEpoch: String(cacheEpoch) } as never,
      validateFontIsLoaded: false,
    })
    return Number.isFinite(width) && width > 0 ? width : null
  } catch {
    return null
  }
}

let activeMeasurer: TextMeasurer = remotionMeasurer
let cacheEpoch = 0
const cache = new Map<string, TextLayoutResult>()
const CACHE_LIMIT = 800

/** Swap the measurer (tests inject a deterministic one). Returns the previous one so it can be restored. */
export function setTextMeasurer(next: TextMeasurer | null): TextMeasurer {
  const previous = activeMeasurer
  activeMeasurer = next ?? remotionMeasurer
  invalidateTextLayoutCache()
  return previous
}

/** Forget every cached layout: call when a font finishes loading, since widths measured before then used the fallback face. */
/** Changes every time cached layouts are discarded (a font finished loading): a dependency for anything memoised on measured text. */
export const textLayoutEpoch = (): number => cacheEpoch

export function invalidateTextLayoutCache(): void {
  cacheEpoch += 1
  cache.clear()
}

// Any font finishing a load changes real widths: measurements cached before it are stale.
if (typeof document !== 'undefined' && typeof (document as Document & { fonts?: FontFaceSet }).fonts?.addEventListener === 'function') {
  (document as Document & { fonts: FontFaceSet }).fonts.addEventListener('loadingdone', () => invalidateTextLayoutCache())
}

export interface TextLayoutInput {
  text: string
  /** Width of the box the text must fit in, px. */
  maxWidthPx: number
  fontSizePx: number
  font: TextFont
  lineHeight: number
  /** Smallest size automatic fitting may reduce to. Default: 55% of `fontSizePx`. */
  minFontSizePx?: number
  /** At most this many lines (extra size reduction is applied to honor it). Default: unlimited. */
  maxLines?: number
  /** Total height the block may use, px. Default: unlimited. */
  maxHeightPx?: number
  /** Fit by shrinking when a word or the line count does not fit. Default true. */
  autoFit?: boolean
  /** Fallback width multiplier for wide brand fonts when there is no real measurement. Default 1. */
  widthFactor?: number
  /** Extra space before each paragraph after the first, as a multiple of the font size (a paragraph = text between explicit line breaks). Default 0. */
  paragraphGapEm?: number
}

export interface TextLayoutResult {
  fontSizePx: number
  requestedFontSizePx: number
  lines: string[]
  lineCount: number
  /** Width of the widest line. */
  widthPx: number
  /** Width of each line, in the same order as `lines` (the text background hugs these). */
  lineWidthsPx: number[]
  /** lines x fontSize x lineHeight. */
  heightPx: number
  lineHeightPx: number
  /** Index of the first line of every paragraph after the first (empty when the text is one paragraph or no gap is set). */
  paragraphStarts: number[]
  /** Space added before each such paragraph, px (0 when none). */
  paragraphGapPx: number
  /** True when, after fitting, a line is still wider than the box (an unbreakable run at the minimum size) or the height/lines limit is missed. */
  overflow: boolean
  /** True when the font was reduced to fit. */
  shrunk: boolean
  /** 'measured' = real text measurement; 'estimated' = the per-character fallback. */
  source: 'measured' | 'estimated'
  rtl: boolean
  warnings: string[]
}

const graphemes = (text: string): string[] => {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter
  if (Seg) return Array.from(new Seg(undefined, { granularity: 'grapheme' }).segment(text), (s) => s.segment)
  return Array.from(text)
}

/** Scripts written without spaces between words: breaks inside a run of these come from the dictionary segmenter (like the browser's own). */
const UNSPACED = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF\uAC00-\uD7AF]/
/** True when the text holds a script written without spaces between words (Thai, Japanese, Chinese, Korean, Khmer, Burmese, Lao): the browser breaks lines inside its runs. */
export const hasUnspacedScript = (text: string): boolean => UNSPACED.test(text)
// Line-break classes the browser follows (UAX #14): a closing mark never starts a line, an opening mark never ends one (final43: the engine left "「" at the end of a line and "！" at the start of the next).
const CLOSING_PIECE = /^[,.;:!?)\]}%»”’…‥\u3001\u3002\uFF0C\uFF0E\uFF01\uFF1A\uFF1B\uFF1F\uFF09\uFF3D\uFF5D\uFF60\u3009\u300B\u300D\u300F\u3011\u3015\u3017\u3019\u301B]+$/
const OPENING_PIECE = /^[(\[{«“‘\u3008\u300A\u300C\u300E\u3010\u3014\u3016\u3018\u301A\uFF08\uFF3B\uFF5B\uFF5F]+$/

/**
 * Tokens a line may break between, following what a browser's line breaker does for the text it will draw: after whitespace and after a
 * hyphen (so "schedule-your-appointment" can wrap but "a.com/path" and phone numbers cannot split at "." or "/"), and between words of
 * scripts written without spaces (Chinese, Japanese, Thai...). A token that still does not fit is split by grapheme as the last resort.
 */
/** A website or e-mail address: one unbroken run that people still read fine when wrapped at its separators. */
const URLISH = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)|[A-Za-z0-9-]\.[A-Za-z]{2,}(?:[/?#]|$)|^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/i
/** Where a URL may wrap without changing what it says: after / ? & = # _ - @ and before a ".label". */
const URL_SAFE_BREAK = /(?<=[/?&=#_@-])(?=[^/?&=#_@-])|(?<=[A-Za-z0-9])(?=\.[A-Za-z0-9])/
export const hasUrlLikeRun = (text: string): boolean => text.split(/\s+/).some((w) => w.length > 6 && URLISH.test(w))

function breakTokens(paragraph: string, safeUrlBreaks = false): string[] {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment(s: string): Iterable<{ segment: string }> } }).Segmenter
  const tokens: string[] = []
  for (const chunk of paragraph.split(/(\s+)/).filter(Boolean)) {
    if (/^\s+$/.test(chunk)) {
      if (tokens.length) tokens[tokens.length - 1] += chunk
      continue
    }
    if (Seg && UNSPACED.test(chunk)) {
      for (const piece of Array.from(new Seg(undefined, { granularity: 'word' }).segment(chunk), (x) => x.segment)) {
        // Closing punctuation stays on the word before it, so a line never starts with "、" or ")"; an opening bracket or quote stays with the word after it.
        const last = tokens[tokens.length - 1]
        if (last !== undefined && !/\s$/.test(last) && (CLOSING_PIECE.test(piece) || OPENING_PIECE.test(last))) tokens[tokens.length - 1] += piece
        else tokens.push(piece)
      }
      continue
    }
    // Last resort for a web address wider than the box at the smallest size: wrap it at its own separators, not mid-word.
    if (safeUrlBreaks && chunk.length > 6 && URLISH.test(chunk)) {
      for (const part of chunk.split(URL_SAFE_BREAK)) if (part) tokens.push(part)
      continue
    }
    // After each hyphen, but not before a digit run like "555-1234" (kept whole) and not a lone dash.
    const parts = chunk.split(/(?<=[A-Za-z\u00C0-\u024F]-)(?=[A-Za-z\u00C0-\u024F])/)
    for (const part of parts) tokens.push(part)
  }
  return tokens
}

function lineWidthFn(font: TextFont, fontSizePx: number, widthFactor: number): { width: (t: string) => number; measured: boolean } {
  let allMeasured = true
  let anyMeasured = false
  const memo = new Map<string, number>()
  const width = (t: string): number => {
    const key = t
    const hit = memo.get(key)
    if (hit !== undefined) return hit
    if (!t) return 0
    // A token that is only zero-width format controls (a lone PDF / PDI after a space, an LRM) has no width to measure: the measurer answers null for it, which marked the WHOLE layout
    // as estimated (no lines, the browser wrapped the text itself: final43, an embedding spanning a wrapped line broke its lines differently in word entrance).
    if (/^\p{Cf}+$/u.test(t)) { memo.set(key, 0); return 0 }
    const real = activeMeasurer(t, font, fontSizePx)
    let w: number
    if (real !== null) {
      w = real
      anyMeasured = true
    }
    else {
      allMeasured = false
      w = Array.from(t).length * fontSizePx * TEXT_CHAR_WIDTH_RATIO * widthFactor
    }
    memo.set(key, w)
    return w
  }
  return {
    width,
    // 'Measured' needs at least one real measurement: empty text measures nothing and must keep the historical estimate.
    get measured() {
      return allMeasured && anyMeasured
    },
  } as { width: (t: string) => number; measured: boolean }
}

/** Greedy wrap of already-resolved text at one font size. Explicit line breaks are kept. */
function wrapAt(text: string, maxWidthPx: number, font: TextFont, fontSizePx: number, widthFactor: number, safeUrlBreaks = false) {
  const meter = lineWidthFn(font, fontSizePx, widthFactor)
  const lines: string[] = []
  const starts: number[] = []
  let longestToken = 0
  let pIndex = 0
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (pIndex++ > 0) starts.push(lines.length)
    if (!paragraph.trim()) {
      lines.push('')
      continue
    }
    let current = ''
    for (const token of breakTokens(paragraph.trim(), safeUrlBreaks)) {
      const tokenWidth = meter.width(token.trimEnd())
      longestToken = Math.max(longestToken, tokenWidth)
      const candidate = current + token
      if (!current || meter.width(candidate.trimEnd()) <= maxWidthPx + 0.01) {
        if (!current && tokenWidth > maxWidthPx + 0.01) {
          // One unbreakable run wider than the box (a URL, a phone number): split it by grapheme as the last resort.
          let piece = ''
          for (const g of graphemes(token)) {
            if (piece && meter.width(piece + g) > maxWidthPx + 0.01) {
              lines.push(piece)
              piece = g
            } else piece += g
          }
          current = piece
        } else current = candidate
      } else {
        lines.push(current.trimEnd())
        if (tokenWidth > maxWidthPx + 0.01) {
          let piece = ''
          for (const g of graphemes(token)) {
            if (piece && meter.width(piece + g) > maxWidthPx + 0.01) {
              lines.push(piece)
              piece = g
            } else piece += g
          }
          current = piece
        } else current = token
      }
    }
    lines.push(current.trimEnd())
  }
  const lineWidths = lines.map((l) => meter.width(l))
  const widest = Math.max(0, ...lineWidths)
  return { lines, lineWidths, widest, longestToken, measured: meter.measured, starts }
}

const key = (i: TextLayoutInput) =>
  [cacheEpoch, i.text, Math.round(i.maxWidthPx * 100), Math.round(i.fontSizePx * 100), i.font.family, i.font.weight, i.font.style ?? 'normal', i.font.letterSpacingEm, i.lineHeight, i.minFontSizePx ?? '', i.maxLines ?? '', Math.round((i.maxHeightPx ?? -1) * 100), i.autoFit === false ? 0 : 1, i.widthFactor ?? 1, i.paragraphGapEm ?? 0].join('\u241F')

/**
 * Lays out resolved text: measures it with the real font, wraps it, and (unless `autoFit` is false) reduces the font size until no word
 * overflows the box and the line/height limits hold, never below the minimum. Pure for a given measurer; cached.
 */
export function layoutText(input: TextLayoutInput): TextLayoutResult {
  const k = key(input)
  const hit = cache.get(k)
  if (hit) return hit

  const text = typeof input.text === 'string' ? input.text : ''
  const widthFactor = input.widthFactor ?? 1
  const requested = Math.max(1, input.fontSizePx)
  const maxWidth = Math.max(1, input.maxWidthPx)
  const minSize = Math.min(requested, Math.max(1, input.minFontSizePx ?? requested * 0.55))
  const autoFit = input.autoFit !== false
  const lh = input.lineHeight
  const gapEm = Math.max(0, input.paragraphGapEm ?? 0)
  const warnings: string[] = []

  let safeUrl = false
  const run = (size: number) => wrapAt(text, maxWidth, input.font, size, widthFactor, safeUrl)
  const fits = (size: number, w: ReturnType<typeof wrapAt>) =>
    w.longestToken <= maxWidth + 0.01 &&
    (input.maxLines === undefined || w.lines.length <= input.maxLines) &&
    (input.maxHeightPx === undefined || w.lines.length * size * lh + w.starts.length * gapEm * size <= input.maxHeightPx + 0.01)

  let size = requested
  let wrapped = run(size)
  // Estimates are not trustworthy enough to shrink a font on, so fitting only runs on real measurements.
  if (autoFit && wrapped.measured && !fits(size, wrapped)) {
    // Largest size in [minSize, requested] that fits: bisect on the (monotone) fit predicate.
    const atMin = run(minSize)
    if (fits(minSize, atMin)) {
      let lo = minSize
      let hi = requested
      let best = { size: minSize, wrapped: atMin }
      for (let i = 0; i < 14; i += 1) {
        const mid = (lo + hi) / 2
        const w = run(mid)
        if (fits(mid, w)) {
          best = { size: mid, wrapped: w }
          lo = mid
        } else hi = mid
      }
      size = best.size
      wrapped = best.wrapped
    } else {
      size = minSize
      wrapped = atMin
    }
  }
  // A web address that still does not fit on one line at the smallest size wraps at its separators (/ ? & = - and before .com) instead of
  // being cut mid-word. The size stays where the fit settled (the "shrink to minimum readable, then wrap" order).
  if (wrapped.longestToken > maxWidth + 0.01 && hasUrlLikeRun(text)) {
    safeUrl = true
    wrapped = run(size)
  }
  // Whole-pixel sizes: the drawn size and the measured size must be the same number, or a fractional size wraps differently.
  const rounded = Math.max(1, Math.floor(size * 100) / 100)
  if (rounded !== size) {
    size = rounded
    wrapped = run(size)
  }

  // Balanced lines (what `text-wrap: balance` did): same number of lines at the narrowest width that still holds them, so no short last line.
  if (wrapped.measured && wrapped.lines.length > 1 && wrapped.lines.length <= 6 && !wrapped.lines.some((l) => !l)) {
    const target = wrapped.lines.length
    let lo = Math.max(1, wrapped.longestToken)
    let hi = maxWidth
    let best = wrapped
    for (let i = 0; i < 12 && hi - lo > 0.5; i += 1) {
      const mid = (lo + hi) / 2
      const w = wrapAt(text, mid, input.font, size, widthFactor, safeUrl)
      if (w.lines.length <= target) {
        best = w
        hi = mid
      } else lo = mid
    }
    wrapped = best
  }

  const overflow = !fits(size, wrapped)
  if (overflow) warnings.push(wrapped.longestToken > maxWidth + 0.01 ? 'unbreakable-text-wider-than-box' : 'text-exceeds-line-or-height-limit')
  const shrunk = size < requested - 0.001
  if (shrunk) warnings.push('font-size-reduced-to-fit')
  const result: TextLayoutResult = {
    fontSizePx: size,
    requestedFontSizePx: requested,
    lines: wrapped.lines,
    lineCount: Math.max(1, wrapped.lines.length),
    widthPx: Math.min(wrapped.widest, Number.MAX_SAFE_INTEGER),
    lineWidthsPx: wrapped.lineWidths,
    heightPx: Math.max(1, wrapped.lines.length) * size * lh + wrapped.starts.length * gapEm * size,
    lineHeightPx: size * lh,
    paragraphStarts: gapEm > 0 ? wrapped.starts : [],
    paragraphGapPx: gapEm * size,
    overflow,
    shrunk,
    source: wrapped.measured ? 'measured' : 'estimated',
    rtl: isRtlText(text),
    warnings,
  }
  if (cache.size >= CACHE_LIMIT) cache.clear()
  cache.set(k, result)
  return result
}

/**
 * Anchor math for a text block. `x`/`y` are the layer's 0..1 anchor, `boxW` the box width; the vertical anchor decides whether `y` is the
 * top of the block (the historical placement), its middle or its bottom.
 */
export function blockTop(yPx: number, blockHeightPx: number, firstLineHalfPx: number, vertical: VerticalAlign | undefined): number {
  if (vertical === 'middle') return Math.max(0, Math.round(yPx - blockHeightPx / 2))
  if (vertical === 'bottom') return Math.max(0, Math.round(yPx - blockHeightPx))
  return Math.max(0, Math.round(yPx - firstLineHalfPx))
}

/** Extra space above a row because of the paragraph gaps before it (px): the gap times the number of paragraph starts at or before the row. */
export function paragraphOffsetPx(starts: readonly number[] | undefined, gapPx: number | undefined, row: number): number {
  if (!starts || !starts.length || !gapPx) return 0
  let n = 0
  for (const s of starts) if (s <= row) n += 1
  return n * gapPx
}
/** The space added before row `row` alone (the gap when it starts a paragraph). */
export function paragraphGapBefore(starts: readonly number[] | undefined, gapPx: number | undefined, row: number): number {
  return starts && gapPx && starts.includes(row) ? gapPx : 0
}
