/**
 * How much wider than the bundled face (Inter) each embedded brand font draws, so a text box sized for the bundled face can be widened and
 * a wide brand font does not wrap one line more than its box was sized for (`toBox` and the editor's wrap estimate share this).
 *
 * `toBox` sizes a text box from a fixed 0.55 average character width, measured on the bundled face at weight 800 (real average 0.509, so
 * about 8% of headroom). A font that draws wider than that headroom wraps. The factors below were MEASURED in a real browser: the average
 * advance of ten representative lines (business names, headlines, calls to action) at 100px, in the heaviest face each font ships up to
 * 800, divided by the same measure of Inter at 800. Values are rounded up. A font narrower than the bundled face, or inside the headroom
 * (factor under 1.03), is left out: its box stays as it always was, so a project without a brand font is unchanged.
 *
 * Conservative on purpose: a lighter weight draws narrower than the 800 face measured here, so the box is at worst a little wider than needed.
 * `__tests__/fontWidth.test.ts` keeps every key an embedded font.
 */
export const FONT_WIDTH_FACTORS: Readonly<Record<string, number>> = Object.freeze({
  'Syne': 1.59,
  'JetBrains Mono': 1.18,
  'Orbitron': 1.14,
  'Cinzel': 1.13,
  'Archivo Black': 1.12,
  'Montserrat': 1.08,
  'Lexend': 1.07,
  'Sora': 1.05,
  'Open Sans': 1.04,
  'Poppins': 1.04,
  'Rubik': 1.03,
  'Fraunces': 1.03,
  'Be Vietnam Pro': 1.03,
})

const byLowerName = new Map(Object.entries(FONT_WIDTH_FACTORS).map(([name, factor]) => [name.toLowerCase(), factor]))

/** The width factor of an embedded font (any letter case): 1 for the bundled face, any narrower font and any name that is not listed. */
export const fontWidthFactor = (name: string | null | undefined): number =>
  (typeof name === 'string' ? byLowerName.get(name.trim().toLowerCase()) : undefined) ?? 1
