/**
 * Pronunciation overrides for local TTS. Engines without phoneme input (Kokoro) are steered by respelling:
 * "Nguyen" -> "win", "Cholula" -> "cho-loo-la". Whole-word, case-insensitive, longest entry first.
 */
export type PronunciationDict = Record<string, string>

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function applyPronunciations(text: string, dict: PronunciationDict | undefined): string {
  if (!dict) return text
  const entries = Object.entries(dict).filter(([k, v]) => k.trim() && typeof v === 'string' && v.trim())
  if (!entries.length) return text
  entries.sort((a, b) => b[0].length - a[0].length)
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${entries.map(([k]) => escapeRe(k.trim())).join('|')})(?![\\p{L}\\p{N}])`, 'giu')
  const lookup = new Map(entries.map(([k, v]) => [k.trim().toLowerCase(), v.trim()]))
  return text.replace(re, (m) => lookup.get(m.toLowerCase()) ?? m)
}
