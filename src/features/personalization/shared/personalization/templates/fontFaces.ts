/**
 * Which weights and styles each embedded font really ships.
 *
 * The editor only ever draws the fonts the Caption Studio embeds (see `brandFont.ts`), and each embeds specific faces: a variable file that
 * covers a weight range, a handful of static weights, or a single weight. Asking the browser for a weight or an italic the file does not
 * hold makes it fake one (smeared bold, slanted roman), and a fake can differ between the live preview and the exported frame. So a website's
 * weight and style are only ever applied after being snapped to a face that exists here.
 *
 * The table is checked against the real data files by `__tests__/fontFaces.test.ts`, so it cannot drift from what is embedded.
 */

/** One entry per face group: a single weight, or an inclusive [low, high] range from a variable font. */
export type WeightSpan = number | readonly [number, number]

export interface FaceSet {
  roman: readonly WeightSpan[]
  /** Absent when the font ships no italic. */
  italic?: readonly WeightSpan[]
}

export const EMBEDDED_FACES: Readonly<Record<string, FaceSet>> = Object.freeze({
  'Anton': { roman: [400] },
  'Bangers': { roman: [400] },
  'Bebas Neue': { roman: [400] },
  'Cinzel': { roman: [[400, 900]] },
  'Inter': { roman: [[100, 900]], italic: [[100, 900]] },
  'JetBrains Mono': { roman: [[100, 800]], italic: [[100, 800]] },
  'Montserrat': { roman: [[100, 900]], italic: [[100, 900]] },
  'Orbitron': { roman: [[400, 900]] },
  'Outfit': { roman: [[100, 900]] },
  'Permanent Marker': { roman: [400] },
  'Playfair Display': { roman: [[400, 900]], italic: [[400, 900]] },
  'Plus Jakarta Sans': { roman: [[200, 800]], italic: [[200, 800]] },
  'Poppins': { roman: [400, 500, 600, 700, 900], italic: [400, 700] },
  'Rubik': { roman: [[300, 900]], italic: [[300, 900]] },
  'Space Grotesk': { roman: [[300, 700]] },
  'Syne': { roman: [[400, 800]] },
  'Roboto': { roman: [[100, 900]], italic: [[100, 900]] },
  'Open Sans': { roman: [[300, 800]], italic: [[300, 800]] },
  'Lato': { roman: [300, 400, 700, 900], italic: [400, 700] },
  'Oswald': { roman: [[200, 700]] },
  'Archivo Black': { roman: [400] },
  'Sora': { roman: [[100, 800]] },
  'Lora': { roman: [[100, 900]] },
  'Manrope': { roman: [[100, 900]] },
  'Figtree': { roman: [[100, 900]] },
  'Fraunces': { roman: [[100, 900]] },
  'Lexend': { roman: [[100, 900]] },
  'Nunito': { roman: [[100, 900]] },
  'Onest': { roman: [[100, 900]] },
  'DM Sans': { roman: [[100, 900]] },
  'Newsreader': { roman: [[100, 900]] },
  'Work Sans': { roman: [[100, 900]] },
  'Caveat': { roman: [[100, 900]] },
  'Fredoka': { roman: [[100, 900]] },
  'Baloo 2': { roman: [400, 500, 700] },
  'Be Vietnam Pro': { roman: [400, 500, 700] },
  'Cormorant Garamond': { roman: [400, 500, 700] },
  'DM Serif Display': { roman: [400] },
  'Patrick Hand': { roman: [400] },
  'IBM Plex Sans': { roman: [400, 700], italic: [400, 700] },
})

/**
 * The heaviest weight a brand font is drawn at. Text boxes are sized from the 800 face (`toBox`), so a heavier one would run wider than the
 * box estimate and wrap an extra line.
 */
export const MAX_BRAND_WEIGHT = 800

/**
 * The weights the text roles are drawn at when the website gives none: headline, business name, offer and call to action 800, the end-card
 * body 600, the tagline 500. Fonts load these ahead of a frame. Kept here (not read from `preview/textStyle.ts`, which would make an import
 * cycle); `__tests__/brandFont.test.ts` fails if a role's weight is not in this list.
 */
export const ROLE_DEFAULT_WEIGHTS: readonly number[] = Object.freeze([500, 600, 800])

export type BrandFontStyle = 'normal' | 'italic'

const byLowerName = new Map(Object.entries(EMBEDDED_FACES).map(([name, set]) => [name.toLowerCase(), set]))

/** The faces of an embedded font (any letter case), or undefined for a name that is not embedded. */
export const facesOf = (name: string | null | undefined): FaceSet | undefined => (typeof name === 'string' ? byLowerName.get(name.trim().toLowerCase()) : undefined)

/** True when the font ships an italic face. */
export const canItalic = (name: string | null | undefined): boolean => Boolean(facesOf(name)?.italic?.length)

/** A whole weight CSS accepts: 100 to 900 in steps of 100. */
export const isCssWeight = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 100 && n <= 900 && n % 100 === 0

export const isBrandStyle = (s: unknown): s is BrandFontStyle => s === 'normal' || s === 'italic'

/** The weights a span can supply, limited to MAX_BRAND_WEIGHT, in steps of 100. */
function candidates(spans: readonly WeightSpan[]): number[] {
  const out = new Set<number>()
  for (const span of spans) {
    if (typeof span === 'number') { out.add(span); continue }
    for (let w = span[0]; w <= span[1]; w += 100) out.add(w)
  }
  return [...out].sort((a, b) => a - b)
}

export interface SnappedTypography {
  weight: number
  style: BrandFontStyle
  /** The site's weight is not what is drawn (the font does not ship it, or it is above the cap). */
  weightAdjusted: boolean
  /** The site's italic was asked for but the font has none, so it is drawn upright. */
  styleAdjusted: boolean
}

/**
 * The weight and style to draw with `fontName`, nearest to what the website uses. Italic only when the font ships italic faces; the weight
 * is then taken from the faces of that style. A tie goes to the lighter weight. Returns null for a font that is not embedded.
 */
export function snapTypography(fontName: string | null | undefined, wantedWeight: number | null | undefined, wantedStyle: BrandFontStyle | null | undefined): SnappedTypography | null {
  const faces = facesOf(fontName)
  if (!faces) return null
  const wantsItalic = wantedStyle === 'italic'
  const useItalic = wantsItalic && Boolean(faces.italic?.length)
  const all = candidates(useItalic ? (faces.italic as readonly WeightSpan[]) : faces.roman)
  // Only faces at or under the cap are ever drawn: text boxes are sized from the 800 face, so a heavier one would overflow its box. A font that
  // ships nothing at or under the cap cannot be drawn safely, so it is not offered.
  const pool = all.filter((w) => w <= MAX_BRAND_WEIGHT)
  if (pool.length === 0) return null
  const wanted = isCssWeight(wantedWeight) ? wantedWeight : null
  // No weight on the site: keep the role's own weight, snapped (a single-weight font draws its one weight).
  const target = wanted ?? 800
  let best = pool[0]
  for (const w of pool) if (Math.abs(w - target) < Math.abs(best - target)) best = w
  return {
    weight: best,
    style: useItalic ? 'italic' : 'normal',
    weightAdjusted: wanted !== null && best !== wanted,
    styleAdjusted: wantsItalic && !useItalic,
  }
}
