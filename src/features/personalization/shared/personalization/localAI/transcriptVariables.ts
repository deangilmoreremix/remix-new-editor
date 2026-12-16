/**
 * Spoken-variable editing over a word-timestamped transcript. Pure logic (the UI is guided/TranscriptVariableEditor).
 *
 *   "Hi John, I created this video specifically for ABC Roofing."
 *   select "John"       -> {{firstName}}
 *   select "ABC Roofing" -> {{businessName}}
 *   template: "Hi {{firstName}}, I created this video specifically for {{businessName}}."
 *
 * Each variable keeps the source time range of the words it replaces (used to cut that part out of the original audio) and the
 * original text (used to restore it). No frame-by-frame editing is involved.
 */
import { canonicalTokenKey } from '../registry/tokenKey'
import { joinWords } from '../../../../../cinegen/lib/local-ai/whisper-words'

export interface TranscriptWord { text: string; start: number; end: number }

export interface WordToken { type: 'word'; text: string; start: number; end: number }
export interface VariableToken {
  type: 'variable'
  key: string
  /** Words this variable replaces (kept so it can be undone). */
  words: TranscriptWord[]
  start: number
  end: number
  prefix: string
  suffix: string
  originalText: string
  /** The person moved a boundary: use it exactly (no padding, no snapping). */
  adjusted?: boolean
}
export type ScriptToken = WordToken | VariableToken

const LEAD = /^[^\p{L}\p{N}]+/u
const TRAIL = /[^\p{L}\p{N}]+$/u

export function wordsToTokens(words: readonly { text: string; start: number; end: number }[]): ScriptToken[] {
  return words
    .map((w) => ({ type: 'word' as const, text: String(w.text ?? '').trim(), start: w.start, end: w.end }))
    .filter((w) => w.text)
}

/** Replace tokens [from..to] (inclusive, token indices) with one variable. Throws on an unknown variable or a range that already contains a variable. */
export function toVariable(tokens: readonly ScriptToken[], from: number, to: number, variable: string): ScriptToken[] {
  const key = canonicalTokenKey(variable) ?? (/^custom_[a-z0-9_]+$/.test(variable) ? variable : null)
  if (!key) throw new Error(`"${variable}" is not a known variable.`)
  const lo = Math.min(from, to), hi = Math.max(from, to)
  if (lo < 0 || hi >= tokens.length) throw new Error('Selection is outside the transcript.')
  const picked = tokens.slice(lo, hi + 1)
  if (picked.some((t) => t.type === 'variable')) throw new Error('Part of the selection is already a variable.')
  const words = picked as WordToken[]
  const prefix = words[0].text.match(LEAD)?.[0] ?? ''
  const suffix = words[words.length - 1].text.match(TRAIL)?.[0] ?? ''
  const joined = joinWords(words.map((w) => w.text))
  const originalText = joined.slice(prefix.length, joined.length - suffix.length)
  const v: VariableToken = {
    type: 'variable', key, prefix, suffix, originalText,
    words: words.map((w) => ({ text: w.text, start: w.start, end: w.end })),
    start: words[0].start, end: words[words.length - 1].end,
  }
  return [...tokens.slice(0, lo), v, ...tokens.slice(hi + 1)]
}

/** Turn a variable back into its original words. */
export function fromVariable(tokens: readonly ScriptToken[], index: number): ScriptToken[] {
  const t = tokens[index]
  if (!t || t.type !== 'variable') return [...tokens]
  return [...tokens.slice(0, index), ...t.words.map((w): WordToken => ({ type: 'word', ...w })), ...tokens.slice(index + 1)]
}

/** `Hi {{firstName}}, I created...` */
export function tokensToTemplate(tokens: readonly ScriptToken[]): string {
  // joinWords would treat "{" as punctuation and glue "Hi{{firstName}}", so tokens are joined here: a space between tokens, except
  // before closing punctuation or after an opening bracket.
  return tokens
    .map((t) => (t.type === 'word' ? t.text : `${t.prefix}{{${t.key}}}${t.suffix}`))
    .reduce((acc, piece, i) => (i === 0 ? piece : `${acc}${/^[,.;:!?%)\]”’]/u.test(piece) || /[(\[“‘]$/u.test(acc) ? '' : ' '}${piece}`), '')
}

export interface ReplacementSegment {
  variable: string
  originalText: string
  /** Seconds in the source audio, with context padding, clamped to neighbours so segments never overlap. */
  start: number
  end: number
  /** End of the word before this variable (0 at the start) and start of the word after it (the audio duration at the end): the room the replacement may grow into. */
  prevEnd: number
  nextStart: number
  /** The boundaries were set by the person and must be used exactly as given. */
  manual?: boolean
}

/**
 * Source-audio ranges to replace, one per variable. `padSec` widens each range so the cut lands in the gap between words rather than
 * mid-phoneme; it is clamped so it never reaches into a neighbouring word, and `durationSec` bounds the last range.
 */
export function replacementSegments(tokens: readonly ScriptToken[], padSec = 0.04, durationSec = Infinity): ReplacementSegment[] {
  const out: ReplacementSegment[] = []
  tokens.forEach((t, i) => {
    if (t.type !== 'variable') return
    const prevEnd = i > 0 ? tokens[i - 1].end : 0
    const nextStart = i < tokens.length - 1 ? tokens[i + 1].start : durationSec
    const gapBefore = Math.max(0, t.start - prevEnd)
    const gapAfter = Math.max(0, nextStart - t.end)
    out.push({
      variable: t.key,
      originalText: t.originalText,
      start: t.adjusted ? t.start : Math.max(0, t.start - Math.min(padSec, gapBefore / 2)),
      end: t.adjusted ? Math.min(durationSec, t.end) : Math.min(durationSec, t.end + Math.min(padSec, gapAfter / 2)),
      prevEnd,
      nextStart,
      ...(t.adjusted ? { manual: true } : {}),
    })
  })
  return out
}

/**
 * Move a variable's source boundary (seconds). The transcript's word times are approximate (Whisper is typically 0.2-0.4 s late), so the person
 * can place a cut anywhere in the audio; it may not cross another variable's range or leave the audio, and keeps a minimum length.
 */
export function adjustBoundary(tokens: readonly ScriptToken[], index: number, edge: 'start' | 'end', toSec: number, durationSec = Infinity): ScriptToken[] {
  const t = tokens[index]
  if (!t || t.type !== 'variable') return [...tokens]
  const MIN = 0.05
  const prevVar = [...tokens.slice(0, index)].reverse().find((x): x is VariableToken => x.type === 'variable')
  const nextVar = tokens.slice(index + 1).find((x): x is VariableToken => x.type === 'variable')
  const next: VariableToken = { ...t, adjusted: true }
  if (edge === 'start') next.start = Math.min(Math.max(toSec, prevVar ? prevVar.end : 0), t.end - MIN)
  else next.end = Math.max(Math.min(toSec, nextVar ? nextVar.start : durationSec), t.start + MIN)
  return tokens.map((x, i) => (i === index ? next : x))
}

/** Indices of word tokens whose text contains the query (case-insensitive, punctuation ignored). */
export function searchTokens(tokens: readonly ScriptToken[], query: string): number[] {
  const q = query.trim().toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '')
  if (!q) return []
  const hits: number[] = []
  tokens.forEach((t, i) => {
    const text = t.type === 'word' ? t.text : t.originalText
    if (text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').includes(q)) hits.push(i)
  })
  return hits
}
