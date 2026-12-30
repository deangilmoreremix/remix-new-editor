/**
 * File names for downloads made through `<a download="...">` (batch videos, audio, talking-photo clips, archive names).
 *
 * Measured in real Chromium 158 (docs/remotion-upgrade/slice-final33.md, `harness/q33-download.mjs`): a blob download whose `a.download` holds ANY
 * non-ASCII character ("Café.mp4", "北.mp4", "مطعم.mp4") is saved as `download` (no extension, every file the same name, so the browser then numbers
 * them), while ASCII names are kept exactly. A business name in Arabic, Chinese or with an accent therefore has to become an ASCII name before it is
 * handed to the browser:
 *   - Latin letters with accents become their base letters (Café Münchën -> Cafe-Munchen; ß -> ss, æ -> ae, ø -> o, ł -> l ...);
 *   - letters of a script with no Latin form here (Arabic, CJK, Cyrillic, ...) are replaced by a short deterministic hash of the whole name, so the
 *     file is still told apart from every other name: `مطعم الأصالة` -> `video-1f4k9a`, `Café 北京` -> `Cafe-3q8z0b`;
 *   - a name that is already ASCII is returned exactly as before (the callers' earlier rules are unchanged for ASCII).
 * Files in a ZIP keep their Unicode letters: a ZIP entry name is UTF-8 (flag 0x0800) and never goes through `a.download`.
 */

/** Keeps letters and digits from any script (Arabic, CJK, accents), turns everything else into `-`, and bounds the length. */
export function safeFileStem(raw: string, max = 80): string {
  const s = raw.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return (s.length > max ? s.slice(0, max).replace(/-+$/g, '') : s) || 'video'
}

const SPECIAL: Record<string, string> = {
  ß: 'ss', ẞ: 'Ss', æ: 'ae', Æ: 'Ae', œ: 'oe', Œ: 'Oe', ø: 'o', Ø: 'O', đ: 'd', Đ: 'D', ð: 'd', Ð: 'D', þ: 'th', Þ: 'Th', ł: 'l', Ł: 'L', ı: 'i', ħ: 'h', Ħ: 'H', ŧ: 't', Ŧ: 'T',
}

/** True when the string holds a character above U+007F. */
export function hasNonAscii(s: string): boolean {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 127) return true
  return false
}

/** Latin letters with accents -> their base letters; every other character is left as it is. */
export function transliterateLatin(s: string): string {
  return s.normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[ßẞæÆœŒøØđĐðÐþÞłŁıħĦŧŦ]/g, (c) => SPECIAL[c] ?? c)
}

/** A short stable hash (FNV-1a 32 bit, base 36, 6 characters) of the NFC form of `s`. */
export function shortNameHash(s: string): string {
  let h = 0x811c9dc5
  for (const ch of s.normalize('NFC')) {
    h ^= ch.codePointAt(0) ?? 0
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(36).padStart(6, '0').slice(-6)
}

/**
 * An ASCII-only stem for a download name. `sep` joins the words ('-' by default), `max` bounds the length (the hash, when one is needed, always
 * survives), `fallback` is used when nothing ASCII is left. ASCII input gives `safeFileStem(raw, max)` unchanged.
 */
export function asciiFileStem(raw: string, opts: { sep?: string; max?: number; fallback?: string } = {}): string {
  const { sep = '-', max = 80, fallback = 'video' } = opts
  const nfkc = (raw ?? '').normalize('NFKC')
  if (!hasNonAscii(nfkc)) return safeFileStem(nfkc, max)
  const latin = transliterateLatin(nfkc)
  const lost = hasNonAscii(latin.replace(/[^\p{L}\p{N}]/gu, '')) // a letter or digit with no Latin form
  const words = latin.replace(/[^A-Za-z0-9]+/g, sep).replace(new RegExp(`^(?:${escapeRe(sep)})+|(?:${escapeRe(sep)})+$`, 'g'), '')
  if (!lost) {
    const out = words.length > max ? words.slice(0, max).replace(new RegExp(`(?:${escapeRe(sep)})+$`), '') : words
    return out || fallback
  }
  const hash = shortNameHash(nfkc.trim())
  const room = Math.max(1, max - hash.length - sep.length)
  const head = (words.length > room ? words.slice(0, room).replace(new RegExp(`(?:${escapeRe(sep)})+$`), '') : words) || fallback
  return `${head}${sep}${hash}`
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** The earlier rule of the batch speech / talking-photo panels (`[^\w-]+` -> `_`) for ASCII names; any other name goes through `asciiFileStem` with `_`. */
export function underscoreFileStem(label: string): string {
  if (!hasNonAscii(label)) return label.replace(/[^\w-]+/g, '_')
  return asciiFileStem(label, { sep: '_', fallback: 'file' })
}

/**
 * Unique names for a list of stems: the second and later copies of a stem (case-insensitive) get `-2`, `-3`; a suffixed name never takes a name that is
 * also in the list ("Acme", "Acme", "Acme-2" -> "Acme", "Acme-3", "Acme-2").
 */
export function uniqueStems(stems: readonly string[], sep = '-'): string[] {
  const reserved = new Set(stems.map((s) => s.toLowerCase()))
  const used = new Set<string>()
  return stems.map((stem) => {
    let name = stem
    if (used.has(name.toLowerCase())) {
      let n = 2
      while (used.has(`${stem}${sep}${n}`.toLowerCase()) || reserved.has(`${stem}${sep}${n}`.toLowerCase())) n++
      name = `${stem}${sep}${n}`
    }
    used.add(name.toLowerCase())
    return name
  })
}
