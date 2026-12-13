/**
 * Protects personalization tokens, brand names, product names and URLs through translation or rewriting: each is swapped for an opaque
 * placeholder, and after the text comes back every placeholder is checked and restored. A missing or duplicated placeholder fails validation
 * rather than silently speaking a corrupted name. (Raw `{{ }}` braces are unsafe through MT models, per the capability registry notes.)
 */
const TOKEN_RE = /\{\{[^}]+\}\}/g
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|app|co|ai|dev|us|uk)\b(?:\/[^\s]*)?/gi

export type PlaceholderStyle = 'zqx' | 'brackets' | 'names'
export interface Protected { text: string; map: Array<{ id: string; original: string }>; style: PlaceholderStyle }

// Made-up proper names: translation models copy an unknown name through unchanged (even into Arabic or Chinese), where they mangle brackets.
const NAMES = ['Zorvax', 'Qelmira', 'Vandrex', 'Tolmeni', 'Brexil', 'Sandoru', 'Kivrano', 'Ulmere']
const mk = (n: number, style: PlaceholderStyle) => (style === 'brackets' ? `[[${n}]]` : style === 'names' ? `${NAMES[n % NAMES.length]}${n >= NAMES.length ? 'a'.repeat(Math.floor(n / NAMES.length)) : ''}` : `ZQX${n}ZQX`)

export function protect(text: string, opts: { terms?: readonly string[]; style?: PlaceholderStyle } = {}): Protected {
  const style = opts.style ?? 'zqx'
  const map: Protected['map'] = []
  const swap = (m: string) => { const id = mk(map.length, style); map.push({ id, original: m }); return id }
  let out = text.replace(TOKEN_RE, swap)
  const terms = [...(opts.terms ?? [])].filter((t) => t.trim()).sort((a, b) => b.length - a.length)
  for (const t of terms) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu')
    out = out.replace(re, swap)
  }
  out = out.replace(URL_RE, swap)
  return { text: out, map, style }
}

export interface RestoreResult { text: string; ok: boolean; problems: string[] }

export function restore(translated: string, p: Protected): RestoreResult {
  const problems: string[] = []
  let text = translated
  for (const { id, original } of p.map) {
    // MT models sometimes add spaces or change case inside placeholders.
    const loose = p.style === 'names' ? new RegExp(id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi') : new RegExp(id.replace(/[[\]]/g, '\\$&').split('').join('\\s*').replace(/\\\s\*\[/g, '\\[').replace(/\\\s\*\]/g, '\\]'), 'gi')
    const hits = text.match(loose)?.length ?? 0
    if (hits === 0) problems.push(`Lost "${original}" in translation.`)
    else if (hits > 1) problems.push(`"${original}" appeared ${hits} times.`)
    text = text.replace(loose, () => original)
  }
  if (/ZQX\d+ZQX|\[\[\d+\]\]/i.test(text) || (p.style === 'names' && p.map.some(({ id }) => text.includes(id)))) problems.push('A placeholder was left in the text.')
  return { text, ok: problems.length === 0, problems }
}

export type Segment = { kind: 'text'; value: string } | { kind: 'span'; value: string }

/** The text between protected spans, and the spans themselves in order. Only the text pieces are ever sent to a translator. */
export function splitSegments(p: Protected): Segment[] {
  const out: Segment[] = []
  let rest = p.text
  for (const { id, original } of p.map) {
    const at = rest.indexOf(id)
    if (at < 0) continue
    if (at > 0) out.push({ kind: 'text', value: rest.slice(0, at) })
    out.push({ kind: 'span', value: original })
    rest = rest.slice(at + id.length)
  }
  if (rest) out.push({ kind: 'text', value: rest })
  return out
}
