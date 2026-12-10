/**
 * Map the fonts a business's website uses to the nearest font the editor can actually draw and export. Those are the fonts the Caption Studio
 * embeds (licensed OFL, Latin subset, loaded without a font request), so a recommendation can be applied and the export matches the preview.
 * A website's own font files are never downloaded or reused: its font only decides which embedded one is nearest.
 *
 * Deterministic: an exact family match first, then a character match on the font's traits (serif, rounded, condensed, ...), then a plain
 * sans default. Never invents a font name.
 */

export type FontTrait =
  | 'serif' | 'sans-serif' | 'display' | 'monospace' | 'rounded' | 'condensed'
  | 'modern' | 'traditional' | 'bold' | 'elegant' | 'handwritten' | 'playful'

/** The embedded fonts, with the character each one has. */
export const EMBEDDED_FONT_TRAITS: Readonly<Record<string, readonly FontTrait[]>> = Object.freeze({
  Inter: ['sans-serif', 'modern'],
  'Plus Jakarta Sans': ['sans-serif', 'modern'],
  Montserrat: ['sans-serif', 'modern', 'bold'],
  Poppins: ['sans-serif', 'rounded', 'modern'],
  Outfit: ['sans-serif', 'rounded', 'modern'],
  Rubik: ['sans-serif', 'rounded', 'bold'],
  Sora: ['sans-serif', 'modern'],
  Syne: ['sans-serif', 'display', 'modern'],
  'Space Grotesk': ['sans-serif', 'modern'],
  Roboto: ['sans-serif', 'modern'],
  'Open Sans': ['sans-serif', 'traditional'],
  Lato: ['sans-serif', 'traditional'],
  Oswald: ['sans-serif', 'condensed', 'bold'],
  'Bebas Neue': ['display', 'condensed', 'bold', 'modern'],
  Anton: ['display', 'condensed', 'bold'],
  'Archivo Black': ['display', 'sans-serif', 'bold'],
  Orbitron: ['display', 'modern'],
  Bangers: ['display', 'playful', 'bold'],
  'Permanent Marker': ['display', 'handwritten', 'playful'],
  'Playfair Display': ['serif', 'elegant', 'traditional'],
  Cinzel: ['serif', 'elegant', 'traditional', 'display'],
  'JetBrains Mono': ['monospace', 'modern'],
  Lora: ['serif', 'traditional', 'elegant'],
  Manrope: ['sans-serif', 'modern'],
  Figtree: ['sans-serif', 'modern', 'rounded'],
  Fraunces: ['serif', 'elegant', 'display'],
  Lexend: ['sans-serif', 'modern'],
  Nunito: ['sans-serif', 'rounded'],
  Onest: ['sans-serif', 'modern'],
  'DM Sans': ['sans-serif', 'modern'],
  Newsreader: ['serif', 'traditional'],
  'Work Sans': ['sans-serif', 'modern'],
  Caveat: ['handwritten', 'playful'],
  Fredoka: ['sans-serif', 'rounded', 'playful'],
  'Baloo 2': ['sans-serif', 'rounded', 'playful', 'bold'],
  'Be Vietnam Pro': ['sans-serif', 'modern'],
  'Cormorant Garamond': ['serif', 'elegant', 'traditional'],
  'DM Serif Display': ['serif', 'display', 'elegant'],
  'Patrick Hand': ['handwritten', 'playful'],
})

/** The embedded fonts a recommendation can name. */
export const BUNDLED_FONTS = Object.freeze(Object.keys(EMBEDDED_FONT_TRAITS))

/** Well-known website fonts and what they look like, so a font the editor lacks is matched by character, not by guess. */
const KNOWN_TRAITS: Readonly<Record<string, readonly FontTrait[]>> = Object.freeze({
  garamond: ['serif', 'elegant', 'traditional'], georgia: ['serif', 'traditional'], 'times new roman': ['serif', 'traditional'], times: ['serif', 'traditional'],
  baskerville: ['serif', 'elegant', 'traditional'], didot: ['serif', 'elegant'], bodoni: ['serif', 'elegant'], caslon: ['serif', 'traditional'],
  merriweather: ['serif', 'traditional'], 'libre baskerville': ['serif', 'traditional'], 'cormorant garamond': ['serif', 'elegant'], cormorant: ['serif', 'elegant'],
  lora: ['serif', 'traditional'], 'pt serif': ['serif', 'traditional'], 'crimson text': ['serif', 'traditional'], cambria: ['serif', 'traditional'], palatino: ['serif', 'elegant', 'traditional'],
  'dm serif display': ['serif', 'elegant', 'display'], fraunces: ['serif', 'elegant'], newsreader: ['serif', 'traditional'],
  impact: ['display', 'condensed', 'bold'], 'league gothic': ['display', 'condensed', 'bold'], 'fjalla one': ['display', 'condensed', 'bold'], 'barlow condensed': ['sans-serif', 'condensed'],
  'archivo narrow': ['sans-serif', 'condensed'], 'roboto condensed': ['sans-serif', 'condensed'], 'pathway gothic one': ['display', 'condensed'],
  quicksand: ['sans-serif', 'rounded'], nunito: ['sans-serif', 'rounded'], 'varela round': ['sans-serif', 'rounded'], fredoka: ['sans-serif', 'rounded', 'playful'], comfortaa: ['sans-serif', 'rounded'], 'baloo 2': ['sans-serif', 'rounded', 'playful'],
  'comic sans ms': ['sans-serif', 'playful'], 'comic neue': ['sans-serif', 'playful'],
  caveat: ['handwritten', 'playful'], 'dancing script': ['handwritten', 'elegant'], pacifico: ['handwritten', 'playful'], 'great vibes': ['handwritten', 'elegant'], 'brush script mt': ['handwritten'], lobster: ['handwritten', 'bold'],
  'courier new': ['monospace', 'traditional'], 'source code pro': ['monospace', 'modern'], 'fira code': ['monospace', 'modern'], menlo: ['monospace'], monaco: ['monospace'], consolas: ['monospace'],
  'dm sans': ['sans-serif', 'modern'], figtree: ['sans-serif', 'modern'], manrope: ['sans-serif', 'modern'], lexend: ['sans-serif', 'modern'], 'work sans': ['sans-serif', 'modern'], 'be vietnam pro': ['sans-serif', 'modern'],
  gotham: ['sans-serif', 'modern', 'bold'], helvetica: ['sans-serif', 'traditional'], 'helvetica neue': ['sans-serif', 'modern'], arial: ['sans-serif', 'traditional'], verdana: ['sans-serif', 'traditional'], tahoma: ['sans-serif', 'traditional'],
  raleway: ['sans-serif', 'elegant', 'modern'], 'source sans pro': ['sans-serif', 'modern'], 'source sans 3': ['sans-serif', 'modern'], 'noto sans': ['sans-serif', 'modern'], 'ibm plex sans': ['sans-serif', 'modern'], 'proxima nova': ['sans-serif', 'modern'],
  futura: ['sans-serif', 'modern', 'elegant'], 'avenir': ['sans-serif', 'modern'], 'segoe ui': ['sans-serif', 'modern'],
})

const KEYWORD_TRAITS: ReadonlyArray<[RegExp, FontTrait[]]> = [
  [/script|cursive|handwrit|brush|signature|marker/, ['handwritten']],
  [/condensed|narrow|compressed/, ['condensed']],
  [/impact|poster|display|black|heavy|ultra|extra ?bold/, ['display', 'bold']],
  [/round|soft/, ['rounded']],
  [/mono|code|courier|typewriter/, ['monospace']],
  [/serif|garamond|georgia|times|baskerville|didot|bodoni|caslon|merriweather|libre|crimson|cambria|palatino|roman/, ['serif']],
  [/elegant|luxe|luxury|classic/, ['elegant']],
  [/comic|fun|play/, ['playful']],
]

const GENERIC = new Set(['sans-serif', 'serif', 'monospace', 'cursive', 'system-ui', 'ui-sans-serif', 'inherit', 'initial', '-apple-system', 'blinkmacsystemfont'])

export interface FontRecommendation {
  /** The family the site names, as written. */
  found: string
  /** The nearest font the editor can draw and export. */
  nearest: string
  exact: boolean
  because: string
  /** What the website's font looks like (known family, or read from its name). */
  traits: FontTrait[]
}

const norm = (s: string) => s.toLowerCase().replace(/["']/g, '').trim()

/** First real family in a CSS font stack ("'Playfair Display', Georgia, serif" -> Playfair Display). */
export function primaryFamily(stack: string): string {
  return (stack.split(',').map((f) => f.trim().replace(/^["']|["']$/g, '')).find((f) => f && !GENERIC.has(norm(f))) ?? stack.split(',')[0] ?? '').trim()
}

/** What a font looks like: a known family's traits, else words in its name and in the stack's generic family. */
export function classifyFont(stack: string | null | undefined): FontTrait[] {
  const raw = (stack ?? '').trim()
  if (!raw) return []
  const family = norm(primaryFamily(raw))
  const own = EMBEDDED_FONT_TRAITS[BUNDLED_FONTS.find((f) => norm(f) === family) ?? ''] ?? KNOWN_TRAITS[family]
  const found = new Set<FontTrait>(own ?? [])
  if (!own) {
    const text = `${family} ${norm(raw)}`
    for (const [re, traits] of KEYWORD_TRAITS) if (re.test(text)) traits.forEach((t) => found.add(t))
  }
  if (found.size === 0 || (!found.has('serif') && !found.has('display') && !found.has('monospace') && !found.has('handwritten') && !found.has('sans-serif'))) found.add('sans-serif')
  return [...found]
}

const PRIORITY: FontTrait[] = ['handwritten', 'monospace', 'serif', 'display', 'condensed', 'rounded', 'playful', 'elegant', 'bold', 'traditional', 'modern', 'sans-serif']

/** The embedded font whose character is nearest: the most shared traits, the main style (serif, display, ...) counted most. */
function nearestEmbedded(traits: readonly FontTrait[]): string {
  let best = 'Inter'
  let bestScore = -1
  for (const name of BUNDLED_FONTS) {
    const own = EMBEDDED_FONT_TRAITS[name]
    let score = 0
    for (const t of traits) {
      if (own.includes(t)) score += PRIORITY.length - PRIORITY.indexOf(t)
    }
    // A font with many extra traits the site's font lacks is a worse match than a plainer one.
    score -= own.filter((t) => !traits.includes(t)).length * 0.5
    if (score > bestScore) { best = name; bestScore = score }
  }
  return best
}

export function recommendFont(stack: string | null | undefined): FontRecommendation | null {
  const raw = (stack ?? '').trim()
  if (!raw) return null
  const found = primaryFamily(raw)
  if (!found) return null
  const traits = classifyFont(raw)
  const exact = BUNDLED_FONTS.find((f) => norm(f) === norm(found))
  if (exact) return { found, nearest: exact, exact: true, traits, because: 'The editor includes this exact font, so the export matches the preview.' }
  const nearest = nearestEmbedded(traits)
  const main = traits.find((t) => ['handwritten', 'monospace', 'serif', 'display', 'condensed', 'rounded'].includes(t))
  return { found, nearest, exact: false, traits, because: `${main ? `A ${main.replace('-', ' ')} style` : 'A clean sans-serif style'}. ${nearest} is the closest font the editor can draw and export. The website's own font file is not used.` }
}

/** Heading and body. Uses the roles the crawler read from the site's CSS; otherwise "Heading / Body" or the first two families listed. */
export function recommendFonts(
  typography: string | null | undefined,
  roles?: { heading?: string | null; body?: string | null },
): { heading: FontRecommendation | null; body: FontRecommendation | null } {
  const heading = (roles?.heading ?? '').trim()
  const body = (roles?.body ?? '').trim()
  if (heading || body) {
    const parts = (typography ?? '').split(/\s*[/;|,]\s*/).map((p) => p.trim()).filter(Boolean)
    return { heading: recommendFont(heading || parts[0]), body: recommendFont(body || parts[1] || parts[0]) }
  }
  const parts = (typography ?? '').split(/\s*[/;|]\s*/).map((p) => p.trim()).filter(Boolean)
  return { heading: recommendFont(parts[0]), body: recommendFont(parts[1] ?? parts[0]) }
}
