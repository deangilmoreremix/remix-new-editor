/**
 * Protects personalization tokens, brand names, product names and URLs through translation or rewriting: each is swapped for an opaque
 * placeholder, and after the text comes back every placeholder is checked and restored. A missing or duplicated placeholder fails validation
 * rather than silently speaking a corrupted name. (Raw `{{ }}` braces are unsafe through MT models, per the capability registry notes.)
 */
const TOKEN_RE = /\{\{[^}]+\}\}/g
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|app|co|ai|dev|us|uk)\b(?:\/[^\s]*)?/gi

export interface Protected { text: string; map: Array<{ id: string; original: string }> }

const mk = (n: number) => `ZQX${n}ZQX`

export function protect(text: string, opts: { terms?: readonly string[] } = {}): Protected {
  const map: Protected['map'] = []
  const swap = (m: string) => { const id = mk(map.length); map.push({ id, original: m }); return id }
  let out = text.replace(TOKEN_RE, swap)
  const terms = [...(opts.terms ?? [])].filter((t) => t.trim()).sort((a, b) => b.length - a.length)
  for (const t of terms) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu')
    out = out.replace(re, swap)
  }
  out = out.replace(URL_RE, swap)
  return { text: out, map }
}

export interface RestoreResult { text: string; ok: boolean; problems: string[] }

export function restore(translated: string, p: Protected): RestoreResult {
  const problems: string[] = []
  let text = translated
  for (const { id, original } of p.map) {
    // MT models sometimes add spaces or change case inside placeholders.
    const loose = new RegExp(id.split('').join('\\s*'), 'gi')
    const hits = text.match(loose)?.length ?? 0
    if (hits === 0) problems.push(`Lost "${original}" in translation.`)
    else if (hits > 1) problems.push(`"${original}" appeared ${hits} times.`)
    text = text.replace(loose, () => original)
  }
  if (/ZQX\d+ZQX/i.test(text)) problems.push('A placeholder was left in the text.')
  return { text, ok: problems.length === 0, problems }
}
