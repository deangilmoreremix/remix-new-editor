/**
 * Which language pairs the free local dubbing flow offers, and why a pair is not offered.
 *
 * A pair is offered only when (1) a free on-device translator has a model for it (an OPUS-MT pair, or for English to Arabic, Chinese and Japanese the large M2M100 model, which
 * needs a device reporting 8 GB or more), (2) its output passes the project's quality checks (unchanged), and (3) a free local voice speaks the target language.
 * Pairs a person has read and verified (es, fr, de from English and back) carry no warning; every other offered pair carries the standing
 * "have someone who speaks it read this" note from the translation quality module.
 */
import { OPUS_PAIRS } from '../translation/TranslationProviderRegistry'
import { m2mProvider } from '../translation/providers'
import { READ_PAIRS, pairNote } from '../translation/quality'
// @ts-ignore -- untyped JS module
import { deviceMemoryBudgetMB } from '../../../../../../lib/editor/agent/speechTranslate.js'
// @ts-ignore -- untyped JS module
import { MULTI_LANGUAGES } from '../../../../../../lib/editor/agent/localVoices.js'
// @ts-ignore -- untyped JS module
import { PIPER_LANGUAGES } from '../../../../../../lib/editor/agent/piperVoices.js'

export const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian', ru: 'Russian', hi: 'Hindi', nl: 'Dutch', sv: 'Swedish', vi: 'Vietnamese',
  id: 'Indonesian', uk: 'Ukrainian', fi: 'Finnish', da: 'Danish', cs: 'Czech', ro: 'Romanian', hu: 'Hungarian', ja: 'Japanese', zh: 'Chinese', ar: 'Arabic',
}
export const languageName = (code: string): string => LANGUAGE_NAMES[code] ?? code

/**
 * Targets the small OPUS-MT pair models do not serve well (wrong script or garbage runs, or a pass that was only barely clear). They are offered from English
 * only, through the large M2M100 translator that Smart Speech already uses (about 480 MB, one model for every pair), behind the same token protection and the same
 * unchanged quality check. A line that check rejects keeps its original sound; it is never spoken. From any other language they are not offered.
 */
export const LARGE_MODEL_TARGETS: ReadonlySet<string> = new Set(['ar', 'zh', 'ja'])
/** Pairs dubbed with the large translator. A pair leaves this set when a real run of it fails. */
export const LARGE_MODEL_PAIRS: ReadonlySet<string> = new Set(['en-ar', 'en-zh', 'en-ja'])
export const needsLargeTranslator = (from: string, to: string): boolean => LARGE_MODEL_PAIRS.has(`${from}-${to}`)

/** The large translator needs about 3 GB while it runs; Smart Speech leaves it out when the browser reports less than 8 GB of memory, and so does dubbing. */
export function largeTranslatorFits(): boolean {
  const budget = deviceMemoryBudgetMB() as number | undefined
  return budget === undefined || budget >= m2mProvider.memoryMB
}

const speaks = (lang: string): boolean => (MULTI_LANGUAGES as string[][]).some(([c]) => c === lang) || (PIPER_LANGUAGES as string[][]).some(([c]) => c === lang)

export interface PairStatus {
  supported: boolean
  /** Read and verified by a person in this project. */
  verified: boolean
  /** Why it is not offered (supported = false). */
  reason?: string
  /** Dubbed with the large (M2M100, about 480 MB) translator instead of a small OPUS-MT pair. */
  large?: boolean
  /** Standing warning for an offered pair that has not been read by a person. */
  note?: string
}

export function dubPairStatus(from: string, to: string): PairStatus {
  if (!from) return { supported: false, verified: false, reason: 'The language of the video is not known yet.' }
  if (from === to) return { supported: false, verified: false, reason: `The video is already in ${languageName(to)}.` }
  if (needsLargeTranslator(from, to)) {
    if (!speaks(to)) return { supported: false, verified: false, reason: `No free local voice speaks ${languageName(to)}.` }
    if (!largeTranslatorFits()) return { supported: false, verified: false, reason: `${languageName(from)} to ${languageName(to)} needs the large translator (about ${m2mProvider.memoryMB / 1000} GB of memory while it runs), and this device reports less than 8 GB.` }
    return { supported: true, verified: false, large: true, note: pairNote(from, to) }
  }
  if (LARGE_MODEL_TARGETS.has(to)) return { supported: false, verified: false, reason: `${languageName(from)} to ${languageName(to)} is not offered in dubbing: only English to ${languageName(to)} was run with the large translator, and the small one gave ${languageName(to)} output that failed or only barely passed this project's quality checks.` }
  if (!OPUS_PAIRS.has(`${from}-${to}`)) return { supported: false, verified: false, reason: `No free on-device translator in this app covers ${languageName(from)} to ${languageName(to)}.` }
  if (!speaks(to)) return { supported: false, verified: false, reason: `No free local voice speaks ${languageName(to)}.` }
  const verified = READ_PAIRS.has(`${from}-${to}`)
  return { supported: true, verified, ...(verified ? {} : { note: pairNote(from, to) }) }
}

/** Every language the dubbing flow can name, with the status of the pair from `from`. */
export function dubTargets(from: string): Array<{ code: string; name: string; status: PairStatus }> {
  const codes = new Set<string>([...Array.from(OPUS_PAIRS).flatMap((p) => p.split('-')), ...LARGE_MODEL_TARGETS])
  return [...codes].filter((c) => c !== from).map((code) => ({ code, name: languageName(code), status: dubPairStatus(from, code) }))
    .sort((a, b) => Number(b.status.supported) - Number(a.status.supported) || Number(b.status.verified) - Number(a.status.verified) || a.name.localeCompare(b.name))
}

/** The languages the video can be dubbed FROM (the translator must have a pair out of it). */
export const dubSources = (): string[] => [...new Set(Array.from(OPUS_PAIRS).map((p) => p.split('-')[0]))].sort()

// ---- source language detection (from the transcript, no model) ----
const STOP: Record<string, string[]> = {
  en: ['the', 'and', 'is', 'to', 'of', 'in', 'you', 'that', 'it', 'for', 'with', 'this', 'are', 'your', 'we', 'on', 'be', 'at', 'our', 'have', 'from', 'my', 'today', 'welcome'],
  es: ['el', 'la', 'de', 'que', 'y', 'en', 'los', 'las', 'un', 'una', 'por', 'con', 'para', 'es', 'su', 'al', 'del', 'se', 'te', 'tu', 'hola', 'hoy', 'como', 'más'],
  fr: ['le', 'la', 'les', 'de', 'des', 'et', 'en', 'un', 'une', 'du', 'que', 'est', 'pour', 'dans', 'vous', 'nous', 'votre', 'au', 'ce', 'bonjour', 'avec', 'sur'],
  de: ['der', 'die', 'das', 'und', 'ist', 'zu', 'den', 'mit', 'von', 'nicht', 'ein', 'eine', 'für', 'auf', 'sie', 'wir', 'ihr', 'ihre', 'dem', 'hallo', 'heute', 'bei'],
  it: ['il', 'lo', 'la', 'di', 'che', 'e', 'un', 'una', 'per', 'con', 'non', 'sono', 'del', 'della', 'nel', 'ciao', 'oggi', 'siamo', 'il', 'più'],
  ru: [], hi: [], ja: [], zh: [], ar: [],
}
const SCRIPT: Array<[string, RegExp]> = [['ja', /[぀-ヿ]/u], ['zh', /[㐀-鿿]/u], ['ar', /[؀-ۿ]/u], ['hi', /[ऀ-ॿ]/u], ['ru', /[Ѐ-ӿ]/u]]

/** Guess the language of a transcript by script and common words. Returns null when it is not clear (the person picks). */
export function detectTextLanguage(text: string): { lang: string; confidence: number } | null {
  const t = String(text || '').trim()
  if (t.length < 6) return null
  const letters = t.replace(/[^\p{L}]/gu, '')
  for (const [lang, re] of SCRIPT) {
    const n = [...letters].filter((c) => re.test(c)).length
    if (letters.length && n / letters.length > 0.4) return { lang, confidence: Math.min(1, n / letters.length) }
  }
  const words = t.toLowerCase().normalize('NFC').split(/[^\p{L}]+/u).filter(Boolean)
  if (words.length < 3) return null
  const scores = Object.entries(STOP).filter(([, w]) => w.length).map(([lang, w]) => [lang, words.filter((x) => w.includes(x)).length] as const).sort((a, b) => b[1] - a[1])
  const [best, second] = scores
  if (!best || best[1] < 2 || best[1] <= (second?.[1] ?? 0)) return null
  return { lang: best[0], confidence: Math.min(1, best[1] / Math.max(3, words.length * 0.3)) * (best[1] > (second?.[1] ?? 0) * 1.5 ? 1 : 0.6) }
}
