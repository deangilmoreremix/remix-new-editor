/**
 * Indicative sentiment for short customer text.
 *
 * VADER is a rule-and-lexicon scorer built for English social text. It is quick and runs in the browser, but it only
 * understands English, it misses sarcasm, and it scores words rather than meaning. Every number here is therefore an
 * indication to read alongside the quotes, not a measurement. Possible sarcasm is flagged so a person can check it.
 */
// @ts-ignore vader-sentiment ships no type declarations
import vader from 'vader-sentiment'

export type SentimentLabel = 'positive' | 'neutral' | 'negative' | 'mixed'

export interface SentenceScore {
  text: string
  compound: number
}

export interface SentimentResult {
  /** VADER compound score, -1 (most negative) to +1 (most positive). */
  compound: number
  label: SentimentLabel
  sentences: SentenceScore[]
  /** Cues that the words may mean the opposite of what the score says. */
  possibleSarcasm: boolean
  sarcasmReasons: string[]
  /** "low" when sarcasm cues, a non-English guess, or a rating/score mismatch make the score less trustworthy. */
  reliability: 'normal' | 'low'
  likelyNonEnglish: boolean
}

const analyzer: { polarity_scores(text: string): { compound: number } } = (vader as any).SentimentIntensityAnalyzer

export const POSITIVE_AT = 0.05
export const NEGATIVE_AT = -0.05
const STRONG = 0.35

export const INDICATIVE_NOTE =
  'Scores come from VADER, an English-language word-list model. They are indicative only: sarcasm, slang and other languages can be scored wrongly, so read the quoted evidence before acting.'

const SARCASM_CUES: Array<[RegExp, string]> = [
  [/\b(yeah,?\s+right|oh,?\s+great|oh,?\s+wow|thanks a lot|just what i needed|so much for|what a (great|wonderful|lovely|fantastic)\b|as if\b|sure,?\s+because)/i, 'stock sarcastic phrase'],
  [/["“‘']\s*(great|helpful|friendly|professional|amazing|excellent|fast|quick|wonderful|perfect|lovely)\s*["”’']/i, 'positive word in quotation marks'],
  [/\b(great|wonderful|fantastic|love|perfect)\b[^.!?\n]{0,40}\bnot\b\s*[.!]*\s*$/i, 'positive words ending in "not"'],
  [/\b(great|wonderful|fantastic|perfect|love)\b[^.!?\n]{0,60}(wait(ed|ing)? (for )?(an? )?(hour|two hours|\d+ (min|hour))|hour wait|no[- ]show|ruin(ed|ing))/i, 'praise next to a complaint'],
]

const NON_ENGLISH_HINT = /\b(el|la|los|las|muy|pero|gracias|servicio|très|merci|le|les|est|der|die|das|und|nicht|ist|servizio|molto|obrigado|não)\b/gi

/** Splits into sentences without a dependency; keeps fragments that carry a word or two. */
export function splitSentences(text: string): string[] {
  const parts = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“'(])|\s*\n+\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
  // Split a long "A, but B" sentence so praise and a complaint in one breath are scored separately.
  const out: string[] = []
  for (const p of parts) {
    const m = /^(.{12,}?),?\s+(but|however|although|though|except|yet)\s+(.{8,})$/i.exec(p)
    if (m) out.push(m[1].trim(), m[3].trim())
    else out.push(p)
  }
  return out
}

export function scoreText(text: string): number {
  const t = text.trim()
  if (!t) return 0
  return analyzer.polarity_scores(t).compound
}

export function labelOf(compound: number): Exclude<SentimentLabel, 'mixed'> {
  return compound >= POSITIVE_AT ? 'positive' : compound <= NEGATIVE_AT ? 'negative' : 'neutral'
}

export function analyseSentiment(text: string, opts: { rating?: number; ratingMax?: number } = {}): SentimentResult {
  const clean = (text ?? '').trim()
  const sentences = splitSentences(clean).map((s) => ({ text: s, compound: scoreText(s) }))
  const compound = clean ? analyzer.polarity_scores(clean).compound : 0
  const hasStrongPos = sentences.some((s) => s.compound >= STRONG)
  const hasStrongNeg = sentences.some((s) => s.compound <= -STRONG)
  const label: SentimentLabel = hasStrongPos && hasStrongNeg ? 'mixed' : labelOf(compound)

  const sarcasmReasons: string[] = []
  for (const [re, why] of SARCASM_CUES) if (re.test(clean)) sarcasmReasons.push(why)
  const max = opts.ratingMax && opts.ratingMax > 0 ? opts.ratingMax : 5
  if (typeof opts.rating === 'number' && Number.isFinite(opts.rating) && opts.rating <= max * 0.4 && compound >= 0.25) {
    sarcasmReasons.push('wording reads positive but the star rating is low')
  }
  const nonEnglishHits = (clean.match(NON_ENGLISH_HINT) ?? []).length
  const words = clean.split(/\s+/).filter(Boolean).length
  const likelyNonEnglish = words >= 4 && nonEnglishHits / words > 0.12
  const possibleSarcasm = sarcasmReasons.length > 0
  return {
    compound,
    label,
    sentences,
    possibleSarcasm,
    sarcasmReasons,
    reliability: possibleSarcasm || likelyNonEnglish ? 'low' : 'normal',
    likelyNonEnglish,
  }
}
