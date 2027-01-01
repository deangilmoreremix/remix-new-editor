/**
 * Protects personalization tokens, brand names, product names and URLs through translation or rewriting: each is swapped for an opaque
 * placeholder, and after the text comes back every placeholder is checked and restored. A missing or duplicated placeholder fails validation
 * rather than silently speaking a corrupted name. (Raw `{{ }}` braces are unsafe through MT models, per the capability registry notes.)
 */
const TOKEN_RE = /\{\{[^}]+\}\}/g
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|app|co|ai|dev|us|uk|info|biz|me|tv|ca|au|de|fr|es|edu|example)\b(?:\/[^\s]*)?/gi

// Prices stay in the sentence (a stand-in for a price is often transliterated like a name), and the number must come back unchanged: "$49.99" may become "49.99ドル", never "49.9".
const PRICE_RE = /(?:[$€£¥₹]\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?(?:USD|EUR|GBP|dollars|euros|pounds)\b)/gi

export type PlaceholderStyle = 'zqx' | 'brackets' | 'names' | 'angle' | 'square' | 'literal'
export interface Protected { text: string; map: Array<{ id: string; original: string }>; style: PlaceholderStyle; /** Amounts left in the text (models copy digits well but mangle a stand-in for them); each must still be there afterwards. */ amounts: string[] }

// Made-up proper names: translation models copy an unknown name through unchanged (even into Arabic or Chinese), where they mangle brackets.
const NAMES = ['Zorvax', 'Qelmira', 'Vandrex', 'Tolmeni', 'Brexil', 'Sandoru', 'Kivrano', 'Ulmere']
const mk = (n: number, style: PlaceholderStyle) => (style === 'brackets' ? `[[${n}]]` : style === 'angle' ? `<${n + 1}>` : style === 'square' ? `[${n + 1}]` : style === 'names' ? `${NAMES[n % NAMES.length]}${n >= NAMES.length ? 'a'.repeat(Math.floor(n / NAMES.length)) : ''}` : `ZQX${n}ZQX`)

export function protect(text: string, opts: { terms?: readonly string[]; style?: PlaceholderStyle } = {}): Protected {
  const style = opts.style ?? 'zqx'
  const map: Protected['map'] = []
  // 'literal' leaves the word as it is and only checks, afterwards, that it came back exactly
  const swap = (m: string) => { const id = style === 'literal' ? m : mk(map.length, style); map.push({ id, original: m }); return id }
  let out = text.replace(TOKEN_RE, swap)
  const terms = [...(opts.terms ?? [])].filter((t) => t.trim()).sort((a, b) => b.length - a.length)
  for (const t of terms) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu')
    // a term inside a web address ("AcmeDental" in "AcmeDental.com") is left to the address, which is protected whole below
    const inUrl = [...out.matchAll(new RegExp(URL_RE.source, 'gi'))].map((m) => [m.index ?? 0, (m.index ?? 0) + m[0].length])
    out = out.replace(re, (m: string, offset: number) => (inUrl.some(([a, b]) => offset >= a && offset < b) ? m : swap(m)))
  }
  out = out.replace(URL_RE, swap)
  const amounts = [...out.matchAll(PRICE_RE)].map((m) => m[0].match(/\d[\d,]*(?:\.\d+)?/)![0])
  return { text: out, map, style, amounts }
}

/** Messages for every protected amount that is no longer in the text. */
const digitsOnly = (s: string): string => s.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
/** True when the text holds the amount as written, or the same number in another grouping ("1,234.50" as "1.234,50"): every digit is still there in order. */
const hasAmount = (text: string, a: string): boolean => text.includes(a) || (text.match(/\d[\d.,\u00a0\u202f]*\d|\d/g) ?? []).some((t) => digitsOnly(t) === digitsOnly(a) && /^\d{1,3}(?:[.,\u00a0\u202f ]\d{3})*(?:[.,]\d{1,2})?$|^\d+(?:[.,]\d{1,2})?$/.test(t))
export const lostAmounts = (text: string, p: Protected): string[] => p.amounts.filter((a) => !hasAmount(text, a)).map((a) => `The amount ${a} was changed.`)

export interface RestoreResult { text: string; ok: boolean; problems: string[] }

export function restore(translated: string, p: Protected): RestoreResult {
  const problems: string[] = []
  let text = translated
  const seen = new Set<string>()
  for (const { id, original } of p.map) {
    if (p.style === 'literal') {
      // checked once per distinct word: it must come back exactly as often as it went in
      if (seen.has(id)) continue
      seen.add(id)
      const want = p.map.filter((m) => m.id === id).length
      const got = text.split(id).length - 1
      if (got < want) problems.push(`Lost "${original}" in translation.`)
      else if (got > want) problems.push(`"${original}" appeared ${got} times.`)
      continue
    }
    // MT models sometimes add spaces or change case inside placeholders.
    // <1> and [1]: a model may add spaces inside or after the sign ("< 1 >"), never change the number
    const loose = p.style === 'angle' ? new RegExp(`<\\s*${id.slice(1, -1)}\\s*>`, 'g') : p.style === 'square' ? new RegExp(`\\[\\s*${id.slice(1, -1)}\\s*\\]`, 'g') : p.style === 'names' ? new RegExp(id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi') : new RegExp(id.replace(/[[\]]/g, '\\$&').split('').join('\\s*').replace(/\\\s\*\[/g, '\\[').replace(/\\\s\*\]/g, '\\]'), 'gi')
    const hits = text.match(loose)?.length ?? 0
    if (hits === 0) problems.push(`Lost "${original}" in translation.`)
    else if (hits > 1) problems.push(`"${original}" appeared ${hits} times.`)
    text = text.replace(loose, () => original)
  }
  problems.push(...lostAmounts(text, p))
  if (/ZQX\d+ZQX|\[\[\d+\]\]|<\d+>|\[\d+\]/i.test(text) || (p.style === 'names' && p.map.some(({ id }) => text.includes(id)))) problems.push('A placeholder was left in the text.')
  return { text, ok: problems.length === 0, problems }
}

export type Segment = { kind: 'text'; value: string } | { kind: 'span'; value: string }

/** The text between protected spans, and the spans themselves in order. Only the text pieces are ever sent to a translator. */
export function splitSegments(p: Protected): Segment[] {
  const out: Segment[] = []
  // placeholders are numbered in the order they were found (tokens, then brand terms, then links), not in the order they sit in the text
  const found = p.map.map((m) => ({ ...m, at: p.text.indexOf(m.id) })).filter((m) => m.at >= 0).sort((a, b) => a.at - b.at)
  let pos = 0
  for (const { id, original, at } of found) {
    if (at < pos) continue
    if (at > pos) out.push({ kind: 'text', value: p.text.slice(pos, at) })
    out.push({ kind: 'span', value: original })
    pos = at + id.length
  }
  if (pos < p.text.length) out.push({ kind: 'text', value: p.text.slice(pos) })
  return out
}
