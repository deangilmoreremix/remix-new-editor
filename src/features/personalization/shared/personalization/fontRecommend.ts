/**
 * Map the font a business's website uses to the nearest font the editor already bundles. This is a RECOMMENDATION only:
 * the editor renders only its bundled fonts so previews and exports match, so nothing here changes a video.
 * Deterministic: exact family match first, then style keywords, then a plain sans default. Never invents a font name.
 */
export const BUNDLED_FONTS = [
  'Inter', 'DM Sans', 'Figtree', 'Lexend', 'Manrope', 'Montserrat', 'Nunito', 'Onest', 'Outfit', 'Plus Jakarta Sans',
  'Space Grotesk', 'Work Sans', 'Poppins', 'Sora', 'Be Vietnam Pro', 'Fraunces', 'Lora', 'Newsreader', 'Playfair Display',
  'Cormorant Garamond', 'DM Serif Display', 'Anton', 'Archivo Black', 'Bebas Neue', 'Fredoka', 'Baloo 2', 'Caveat',
  'Patrick Hand', 'Permanent Marker',
] as const

const SERIF = ['serif', 'garamond', 'georgia', 'times', 'baskerville', 'didot', 'bodoni', 'caslon', 'merriweather', 'libre', 'crimson', 'cambria', 'palatino']
const DISPLAY = ['impact', 'condensed', 'bebas', 'oswald', 'black', 'heavy', 'poster']
const SCRIPT = ['script', 'cursive', 'handwrit', 'brush', 'signature']
const ROUND = ['rounded', 'comic', 'baloo', 'quicksand', 'varela']
const GENERIC = new Set(['sans-serif', 'serif', 'monospace', 'cursive', 'system-ui', 'ui-sans-serif', 'inherit', 'initial', 'arial', 'helvetica', 'helvetica neue', 'segoe ui', 'roboto', '-apple-system', 'blinkmacsystemfont'])

export interface FontRecommendation {
  /** The family the site names, as written. */
  found: string
  /** The nearest bundled font. */
  nearest: string
  exact: boolean
  because: string
}

const norm = (s: string) => s.toLowerCase().replace(/["']/g, '').trim()

/** First real family in a CSS font stack ("'Playfair Display', Georgia, serif" -> Playfair Display). */
export function primaryFamily(stack: string): string {
  return (stack.split(',').map((f) => f.trim().replace(/^["']|["']$/g, '')).find((f) => f && !GENERIC.has(norm(f))) ?? stack.split(',')[0] ?? '').trim()
}

export function recommendFont(stack: string | null | undefined): FontRecommendation | null {
  const raw = (stack ?? '').trim()
  if (!raw) return null
  const found = primaryFamily(raw)
  if (!found) return null
  const n = norm(found)
  const exact = BUNDLED_FONTS.find((f) => norm(f) === n)
  if (exact) return { found, nearest: exact, exact: true, because: 'The editor already includes this font.' }
  const has = (words: string[]) => words.some((w) => n.includes(w) || norm(raw).includes(w))
  if (has(SCRIPT)) return { found, nearest: 'Caveat', exact: false, because: 'A handwritten style; Caveat is the closest the editor includes.' }
  if (has(DISPLAY)) return { found, nearest: 'Anton', exact: false, because: 'A heavy display style; Anton is the closest the editor includes.' }
  if (has(ROUND)) return { found, nearest: 'Nunito', exact: false, because: 'A rounded style; Nunito is the closest the editor includes.' }
  if (has(SERIF)) return { found, nearest: 'Lora', exact: false, because: 'A serif style; Lora is the closest the editor includes.' }
  return { found, nearest: 'Inter', exact: false, because: 'A clean sans-serif style; Inter is the closest the editor includes.' }
}

/** Heading and body from "Heading / Body" or a comma list of families the site loads. */
export function recommendFonts(typography: string | null | undefined): { heading: FontRecommendation | null; body: FontRecommendation | null } {
  const parts = (typography ?? '').split(/\s*[/;|]\s*/).map((p) => p.trim()).filter(Boolean)
  return { heading: recommendFont(parts[0]), body: recommendFont(parts[1] ?? parts[0]) }
}
