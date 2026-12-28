/**
 * The first step of the duration-fitting chain: shorter wording for a line that is too long, WITHOUT touching anything protected.
 *
 * Only low-value words are removed, from short fixed lists per language: a greeting that is said twice (the earlier one goes), an intensifier or hedge
 * ("very", "really", "very much"), a word repeated twice in a row, and a "today"-type word at the very end of a sentence. Names, business names, prices, numbers,
 * web addresses, personalization tokens, the call to action and anything the caller passes in `keep` are masked first and are never edited; the
 * result is checked afterwards and a candidate that lost or changed any of them is dropped. Politeness words ("please") and "now" are kept: they can
 * be part of a call to action. This is wording trimming, not a rewrite: when it cannot make the line short enough the chain moves on to the next step.
 */
const CJK = new Set(['zh', 'ja'])

const GREETING: Record<string, string[]> = {
  en: ['hi', 'hello', 'hey'], es: ['hola'], fr: ['bonjour', 'salut'], de: ['hallo'], it: ['ciao', 'salve'], pt: ['olá', 'oi'],
  ar: ['مرحبا', 'مرحباً', 'أهلا', 'أهلاً'], zh: ['您好', '你好', '嗨'], ja: ['こんにちは'],
}
const FILLER: Record<string, string[]> = {
  en: ['very', 'really', 'quite', 'actually', 'simply', 'also', 'just', 'kindly'], es: ['muy', 'realmente', 'simplemente'], fr: ['très', 'vraiment', 'simplement'],
  de: ['sehr', 'wirklich', 'einfach'], it: ['molto', 'davvero'], pt: ['muito', 'realmente'],
  ar: ['جدا', 'جداً', 'فقط', 'حقا', 'حقاً'], zh: ['非常', '真的', '十分'], ja: ['本当に', '非常に', 'とても'],
}
const TRAILING_TIME: Record<string, string[]> = {
  en: ['today'], es: ['hoy'], fr: ["aujourd'hui"], de: ['heute'], it: ['oggi'], pt: ['hoje'], ar: ['اليوم'], zh: ['今天'], ja: ['今日'],
}

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|app|co|ai|dev|us|uk|info|biz|me|tv|ca|au|de|fr|es|edu|example)\b(?:\/[^\s]*)?/gi
const TOKEN_RE = /\{\{[^}]+\}\}/g
// every run of digits (with separators and a currency sign) is a number someone will read: prices, percentages, phone numbers, dates
const NUMBER_RE = /[$€£¥₹]?\s?[0-9０-９][0-9０-９.,:/-]*\s?%?/g
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export interface ShortenOptions {
  language: string
  /** Extra phrases that must stay exactly as they are (names, the business name, the offer, the call to action). */
  keep?: readonly string[]
}
export interface ShortenCandidate { text: string; removed: string[] }

interface Masked { text: string; spans: string[] }
const MARK = (n: number) => `\u{E000}${String.fromCharCode(0xe100 + n)}\u{E001}`

/** Replaces every protected span with an inert marker so the editing rules cannot reach it. */
function mask(text: string, keep: readonly string[]): Masked {
  const spans: string[] = []
  const take = (m: string) => { spans.push(m); return MARK(spans.length - 1) }
  let out = text
  for (const k of [...keep].map((t) => t.trim()).filter(Boolean).sort((a, b) => b.length - a.length)) out = out.replace(new RegExp(esc(k), 'giu'), take)
  out = out.replace(TOKEN_RE, take).replace(URL_RE, take).replace(NUMBER_RE, take)
  return { text: out, spans }
}
const unmask = (m: Masked, text: string) => text.replace(/\u{E000}([\u{E100}-\u{E1FF}])\u{E001}/gu, (_x, c: string) => m.spans[c.charCodeAt(0) - 0xe100])

const wordRe = (w: string, lang: string) => (CJK.has(lang) ? new RegExp(esc(w), 'gu') : new RegExp(`(?<![\\p{L}\\p{N}\\u{E000}])${esc(w)}(?![\\p{L}\\p{N}\\u{E001}])`, 'giu'))
const tidy = (s: string) => s.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.;:!?،、。！？，])/gu, '$1').replace(/^[\s,،、，]+/u, '').replace(/([,،、，])\s*([,،、，])/gu, '$1').trim()

/** Rule 1: a word said twice in a row. */
function repeats(t: string, lang: string): { text: string; removed: string[] } {
  if (CJK.has(lang)) return { text: t, removed: [] }
  const removed: string[] = []
  const text = t.replace(/(?<![\p{L}\p{N}])([\p{L}\p{N}]+)(\s+)\1(?![\p{L}\p{N}])/giu, (_m, w: string) => { removed.push(w); return w })
  return { text, removed }
}
/** Rule 2: a greeting said in two clauses: the earlier one is redundant. Only when something else stays in that clause. */
function redundantGreeting(t: string, lang: string): { text: string; removed: string[] } {
  const words = GREETING[lang] ?? []
  if (!words.length) return { text: t, removed: [] }
  const clauses = t.split(/(?<=[,،、，.!?。！？])/u)
  const greets = (c: string) => words.some((w) => wordRe(w, lang).test(c))
  const idx = clauses.map((c, i) => (greets(c) ? i : -1)).filter((i) => i >= 0)
  if (idx.length < 2) return { text: t, removed: [] }
  const removed: string[] = []
  for (const i of idx.slice(0, -1)) {
    for (const w of words) {
      const re = wordRe(w, lang)
      const without = clauses[i].replace(re, '')
      if (re.test(clauses[i]) && /[\p{L}\p{N}\u{E000}]/u.test(without.replace(/[\u{E000}\u{E001}]/gu, 'x')) && without !== clauses[i]) { clauses[i] = without; removed.push(w); break }
    }
  }
  return { text: clauses.join(''), removed }
}
const fillers = (t: string, lang: string) => {
  const removed: string[] = []
  let text = t
  for (const w of FILLER[lang] ?? []) { const re = wordRe(w, lang); if (re.test(text)) { re.lastIndex = 0; text = text.replace(re, ''); removed.push(w) } }
  return { text, removed }
}
const trailingTime = (t: string, lang: string) => {
  const removed: string[] = []
  let text = t
  for (const w of TRAILING_TIME[lang] ?? []) {
    const re = new RegExp(`${CJK.has(lang) ? '' : '(?<![\\p{L}\\p{N}])'}${esc(w)}(?=[\\s.!?。！？]*$)`, 'iu')
    if (re.test(text)) { text = text.replace(re, ''); removed.push(w) }
  }
  return { text, removed }
}

/** True when `shortened` still holds every protected span of `original` as often as before, and every digit. */
export function keepsProtected(original: string, shortened: string, keep: readonly string[] = []): boolean {
  const m = mask(original, keep)
  const n = (hay: string, needle: string) => (needle ? hay.split(needle).length - 1 : 0)
  if (!m.spans.every((s) => n(shortened, s) >= n(original, s))) return false
  const digits = (s: string) => (s.match(/[0-9０-９]/g) ?? []).join('')
  return digits(shortened) === digits(original)
}

/**
 * Shorter wordings of `text`, mildest first; each is shorter than the one before and keeps every protected item. Empty when nothing
 * low-value can be removed.
 */
export function shortenCandidates(text: string, o: ShortenOptions): ShortenCandidate[] {
  const lang = o.language.toLowerCase().split('-')[0]
  const keep = o.keep ?? []
  const m = mask(text, keep)
  const out: ShortenCandidate[] = []
  let cur = m.text
  const removedAll: string[] = []
  const steps = [redundantGreeting, repeats, fillers, trailingTime]
  for (const rule of steps) {
    const r = rule(cur, lang)
    if (r.text === cur) continue
    cur = tidy(r.text); removedAll.push(...r.removed)
    const cand = unmask(m, cur)
    const prev = out[out.length - 1]?.text ?? text
    if (cand.length < prev.length && keepsProtected(text, cand, keep)) out.push({ text: cand, removed: [...removedAll] })
  }
  return out
}
