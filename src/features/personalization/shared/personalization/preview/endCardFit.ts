import { brandRoleTypography, type BrandFonts } from '../templates/brandFont'
import { fontStackById } from './presets'
import { layoutText, type TextLayoutResult } from './textLayout'

/**
 * Measured fit for the branded end card's text. The card used fixed fractions of the frame height (5.5% name, 3.2% contact, 2.8% extra,
 * 3.6% call to action), so a long business name, address, URL or offer overflowed or broke mid-word. Each element now keeps its design
 * size when it fits and is reduced (never below 55%, never past `maxLines`) when it does not, using the same layout engine as every other
 * text layer. Without a layout engine (tests, SSR) the result is the unchanged design size.
 */
export type EndCardRole = 'name' | 'contact' | 'extra' | 'cta'

const ROLES: Record<EndCardRole, { sizeOfHeight: number; weight: number; lineHeight: number; letterSpacingEm: number; brand: 'heading' | 'body'; maxLines: number; widthOf: number }> = {
  name: { sizeOfHeight: 0.055, weight: 800, lineHeight: 1.12, letterSpacingEm: -0.01, brand: 'heading', maxLines: 3, widthOf: 0.9 },
  contact: { sizeOfHeight: 0.032, weight: 600, lineHeight: 1.2, letterSpacingEm: 0.02, brand: 'body', maxLines: 2, widthOf: 0.9 },
  extra: { sizeOfHeight: 0.028, weight: 600, lineHeight: 1.2, letterSpacingEm: 0.02, brand: 'body', maxLines: 3, widthOf: 0.9 },
  // The pill adds 1.1em padding each side; its label is kept to one line inside the remaining width.
  cta: { sizeOfHeight: 0.036, weight: 800, lineHeight: 1.15, letterSpacingEm: 0.01, brand: 'heading', maxLines: 1, widthOf: 0.84 },
}

export function fitEndCardText(role: EndCardRole, text: string, width: number, height: number, brandFonts?: BrandFonts): TextLayoutResult {
  const r = ROLES[role]
  const typo = brandRoleTypography(brandFonts, r.brand, r.weight)
  const family = fontStackById(r.brand === 'heading' ? brandFonts?.heading : brandFonts?.body)
  const size = Math.round(height * r.sizeOfHeight)
  // The pill's padding (2 x 1.1em) comes out of its line width; solving it exactly would need the size first, so the label gets the width minus 2.2em at the design size.
  const maxWidthPx = role === 'cta' ? Math.max(40, width * r.widthOf - 2.2 * size) : width * r.widthOf
  return layoutText({
    text,
    maxWidthPx,
    fontSizePx: size,
    font: { family, weight: typo.fontWeight ?? r.weight, style: typo.fontStyle === 'italic' ? 'italic' : 'normal', letterSpacingEm: r.letterSpacingEm },
    lineHeight: r.lineHeight,
    maxLines: r.maxLines,
  })
}
