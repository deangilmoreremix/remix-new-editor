/**
 * Splitting text into animatable units (characters, words) without ever cutting a character apart.
 *
 *  - characters are grapheme clusters (`Intl.Segmenter`): an emoji with a skin tone or a ZWJ family, a letter plus combining
 *    marks, a flag, a Hangul syllable block or an Indic conjunct is ONE unit;
 *  - words use the browser's word segmentation, so Chinese / Japanese / Thai text (no spaces) still splits into words;
 *    punctuation stays attached to the word before it;
 *  - cursive scripts (Arabic, Syriac, N'Ko, Mongolian...) join their letters: drawing each letter in its own box would break
 *    the joins, so a character stagger of such text falls back to words.
 *
 * Pure and deterministic. Without `Intl.Segmenter` (very old engines) a code-point based fallback keeps combining marks,
 * variation selectors, ZWJ sequences and regional-indicator pairs together.
 */

export interface TextUnit {
  text: string
  /** Whitespace between units: drawn as plain text, never animated. */
  space: boolean
}

export type UnitMode = 'char' | 'word'

interface SegmenterLike { segment: (s: string) => Iterable<{ segment: string; isWordLike?: boolean }> }
type SegmenterCtor = new (locale?: string | string[], options?: { granularity: 'grapheme' | 'word' }) => SegmenterLike

const segmenter = (granularity: 'grapheme' | 'word'): SegmenterLike | null => {
  const Ctor = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter
  return Ctor ? new Ctor(undefined, { granularity }) : null
}

// Arabic, Syriac, Thaana(no joining but cursive-like), N'Ko, Mandaic, Mongolian, Arabic presentation forms.
const JOINING = /[\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u07C0-\u07FF\u0840-\u085F\u08A0-\u08FF\u1800-\u18AF\uFB50-\uFDFF\uFE70-\uFEFD]/

export function isJoiningScript(text: string): boolean {
  return JOINING.test(text)
}

const isMark = (cp: number) =>
  (cp >= 0x0300 && cp <= 0x036f) || (cp >= 0x1ab0 && cp <= 0x1aff) || (cp >= 0x1dc0 && cp <= 0x1dff) || (cp >= 0x20d0 && cp <= 0x20ff) ||
  (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xfe20 && cp <= 0xfe2f) || (cp >= 0x1f3fb && cp <= 0x1f3ff) || (cp >= 0xe0020 && cp <= 0xe007f) ||
  (cp >= 0x0610 && cp <= 0x061a) || (cp >= 0x064b && cp <= 0x065f) || cp === 0x0670 || (cp >= 0x06d6 && cp <= 0x06ed) ||
  (cp >= 0x0900 && cp <= 0x0903) || (cp >= 0x093a && cp <= 0x094f) || (cp >= 0x0e31 && cp <= 0x0e3a && cp !== 0x0e32 && cp !== 0x0e33) || (cp >= 0x0e47 && cp <= 0x0e4e) ||
  cp === 0x200d || (cp >= 0x3099 && cp <= 0x309a)
const isRegional = (cp: number) => cp >= 0x1f1e6 && cp <= 0x1f1ff

/** Code-point fallback used only when `Intl.Segmenter` is missing. */
function fallbackGraphemes(text: string): string[] {
  const out: string[] = []
  let prevJoiner = false
  let regionalRun = 0
  for (const ch of Array.from(text)) {
    const cp = ch.codePointAt(0) ?? 0
    const attach = out.length > 0 && (isMark(cp) || prevJoiner || (isRegional(cp) && regionalRun % 2 === 1))
    if (attach) out[out.length - 1] += ch
    else out.push(ch)
    regionalRun = isRegional(cp) ? regionalRun + 1 : 0
    prevJoiner = cp === 0x200d
  }
  return out
}

/** The first grapheme cluster of `text` (a monogram that never cuts an emoji or a letter with its marks), '' when empty. */
export function firstGrapheme(text: string): string {
  return splitGraphemes(text)[0] ?? ''
}

/** At most `max` grapheme clusters of `text` (never cuts a cluster apart). */
export function takeGraphemes(text: string, max: number): string {
  return splitGraphemes(text).slice(0, Math.max(0, max)).join('')
}

/** Grapheme clusters of `text`; `join(splitGraphemes(t)) === t` always. */
export function splitGraphemes(text: string): string[] {
  if (!text) return []
  const seg = segmenter('grapheme')
  if (!seg) return fallbackGraphemes(text)
  return Array.from(seg.segment(text), (s) => s.segment)
}

const WS = /^\s+$/

/** Words (and the whitespace between them) of `text`; `units.map(u => u.text).join('') === text`. */
export function splitWordUnits(text: string): TextUnit[] {
  if (!text) return []
  const seg = segmenter('word')
  const raw: { text: string; wordLike: boolean }[] = seg
    ? Array.from(seg.segment(text), (s) => ({ text: s.segment, wordLike: Boolean(s.isWordLike) }))
    : text.split(/(\s+)/).filter(Boolean).map((t) => ({ text: t, wordLike: !WS.test(t) }))
  const out: TextUnit[] = []
  for (const r of raw) {
    if (WS.test(r.text)) { out.push({ text: r.text, space: true }); continue }
    const prev = out[out.length - 1]
    // Punctuation and other non-word pieces stay with the word before them (or open a unit if nothing comes before).
    if (!r.wordLike && prev && !prev.space) prev.text += r.text
    else if (!r.wordLike && !prev) out.push({ text: r.text, space: false })
    else if (!r.wordLike && prev?.space) out.push({ text: r.text, space: false })
    else out.push({ text: r.text, space: false })
  }
  return out
}

/** Units of one line for a stagger mode. Characters of cursive scripts fall back to words so their letters keep joining. */
export function splitUnits(line: string, mode: UnitMode): TextUnit[] {
  if (mode === 'char' && !isJoiningScript(line)) {
    return splitGraphemes(line).map((g) => ({ text: g, space: WS.test(g) }))
  }
  return splitWordUnits(line)
}

/** Number of animated (non-space) units. */
export const countUnits = (units: readonly TextUnit[]): number => units.reduce((n, u) => n + (u.space ? 0 : 1), 0)
