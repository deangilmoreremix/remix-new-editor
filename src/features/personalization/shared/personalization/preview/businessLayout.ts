/**
 * Business-field layout rules, in one pure module (no React, no DOM), shared by the composition, the editor stage,
 * the placement/quality checks and the tests.
 *
 * What it decides, so no surface does it on its own:
 *  - MISSING / BROKEN fields: a field that is empty, a literal "undefined"/"null"/"N/A", or only a raw placeholder such as
 *    {{firstname}} draws NOTHING (the layer is hidden by the existing "no text, no layer" rule). Nothing is invented.
 *  - DUPLICATES: the contact line of the end card never repeats what the call to action already says (the phone or the
 *    website), and an offer that only repeats the headline or the name is not drawn twice.
 *  - LONG / ODD values: a website is shown the way a person reads it (no scheme, no www, no tracking parameters); a phone
 *    number is tidied but never reformatted (international formats are kept as typed).
 *  - LOGO SHAPES: the end-card logo box follows the logo's aspect, so a very wide or very tall logo is not a sliver.
 *
 * The field-to-layer map (what draws where) is `BUSINESS_FIELD_MAP`; the audit in docs/remotion-upgrade/slice-biz.md is
 * generated from it, so the documentation cannot drift from the code.
 */
import { displayUrl } from '../displayUrl'

/** Same placeholder syntaxes as `intelligence/textIntel.ts` (which gates approval on them); here they are stripped from what is DRAWN. */
const TOKEN_RE = /\{\{[^{}]{0,60}\}\}|\[\[[^[\]]{0,60}\]\]|%[A-Z_]{3,}%|\{\s*(?:first|last)?name\s*\}|\[\s*(?:first|last)?name\s*\]|<<[^<>]{0,60}>>/gi
/** Whole-field junk values that appear when a template or a scrape had no real value. */
const JUNK_FIELD = /^(?:undefined|null|nan|n\/a|tbd|tba|\[object object\]|lorem ipsum.*|[-–—_.?*#]{1,6})$/i
/** A bare programming value inside a longer string ("Call undefined"). */
const JUNK_WORD = /(?<![\p{L}\p{N}_])(?:undefined|null|NaN)(?![\p{L}\p{N}_])/gu
/** A call to action that lost its object ("Call", "Visit") is not a call to action. */
const DANGLING_VERB = /^(?:call|visit|email|follow|text|book|order|shop|see|dial|ring)\s*(?:at|:|-)?\s*$/i
// Control characters, byte-order mark and zero-width space; the joiners (U+200C/U+200D) are kept: emoji and several scripts need them.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\uFEFF\u200B\u2060\u00AD]/g

/** A strong right-to-left letter (Hebrew, Arabic, Syriac, Thaana, N'Ko). Same set as `isRtlText` in textLayout.ts (kept local: this module imports nothing from the layout engine). */
const RTL_LETTER_ANY = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u
/** U+2010 hyphen and U+2011 non-breaking hyphen: bidi class ON (neutral), so inside an RTL sentence the two halves of "555\u20110100" swap places. */
const UNICODE_HYPHENS = /[\u2010\u2011]/g

/**
 * Digit groups joined by hyphens, spaces, dots or parentheses ("555-0100", "+971 4 555-0100", "(555) 010-0100"). After an Arabic letter the
 * digits become Arabic-Indic numbers (rule W2) and a hyphen between them is a neutral, so the groups swap places in an RTL line
 * ("0100-555"); after a Hebrew letter they are fine. A comma directly between digits belongs to the number ("1,234.5": without it the isolate started after "1," and the browser drew "234.5,1"). An LTR isolate (U+2066 ... U+2069, zero width, default-ignorable) keeps the number in reading order.
 */
const NUMBER_RUN = /\+?\(?\d(?:[\d\u00A0 ().\-]|,(?=\d))*\d\)?/g
const LRI = '\u2066'
const PDI = '\u2069'

/**
 * In text that has an RTL letter: (1) U+2010/U+2011 become the ASCII hyphen-minus (a neutral too, but one the isolate below handles and
 * that every font draws), (2) a number made of several digit groups is wrapped in an LTR isolate so its groups keep their order.
 * Text without an RTL letter is returned untouched (typographic hyphens kept). Idempotent.
 */
export function normalizeBidiHyphen(text: string): string {
  if (!RTL_LETTER_ANY.test(text)) return text
  const t = text.replace(UNICODE_HYPHENS, '-')
  return t.replace(NUMBER_RUN, (m, offset: number) => {
    if (!/[\u00A0 ().\-]/.test(m) || t[offset - 1] === LRI) return m
    return `${LRI}${m.trimEnd()}${PDI}${m.slice(m.trimEnd().length)}`
  })
}

export interface CleanOptions {
  /** Keep explicit line breaks (offers, addresses). Default false: line breaks become spaces. */
  multiline?: boolean
  /** Hard cap on characters (an ellipsis is added). Default: none. */
  maxChars?: number
}

/** Raw text -> text that is safe to draw. Empty string = draw nothing. Idempotent. */
export function cleanFieldText(raw: unknown, opts: CleanOptions = {}): string {
  if (typeof raw !== 'string') return ''
  let t = normalizeBidiHyphen(raw.normalize('NFC').replace(CONTROL, ''))
  t = t.replace(TOKEN_RE, ' ').replace(JUNK_WORD, ' ')
  t = t.replace(/\r\n?/g, '\n')
  t = opts.multiline
    ? t.split('\n').map((l) => l.replace(/[ \t\u00A0]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
    : t.replace(/\s+/g, ' ').trim()
  // Separators left dangling by a removed value: "Call  ·" / "· 555".
  t = t.replace(/^[·|•\-–—,;:]+\s*/, '').replace(/\s*[·|•\-–—,;:]+$/, '')
  if (!t || JUNK_FIELD.test(t)) return ''
  if (opts.maxChars && Array.from(t).length > opts.maxChars) t = `${Array.from(t).slice(0, opts.maxChars - 1).join('').trimEnd()}…`
  return t
}

/** A call to action text, or '' when it lost its object or is junk. */
export function cleanCta(raw: unknown): string {
  const t = cleanFieldText(raw)
  return DANGLING_VERB.test(t) ? '' : t
}

/** Text compared for "is this the same thing": case, accents, punctuation and spacing ignored. */
export function sameKey(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

/** Digits only (a phone number's identity, whatever its punctuation). */
export function phoneDigits(text: string): string {
  return text.replace(/\D/g, '')
}

/** A website the way a person reads it: no scheme, no "www.", no tracking parameters, no trailing slash. Never throws. */
export function displayWebsite(raw: unknown, maxPath = 60): string {
  const cleaned = cleanFieldText(raw)
  if (!cleaned || /\s/.test(cleaned)) return cleaned
  return displayUrl(cleaned, maxPath)
}

/** A phone number tidied (spacing, stray punctuation) but never reformatted: +44 (0)20..., ext, extensions stay as typed. */
export function displayPhone(raw: unknown): string {
  const t = cleanFieldText(raw)
  if (!t) return ''
  // No digits at all is not a phone number (a scrape that returned "Call us").
  return /\d/.test(t) ? t : ''
}

/** Does the call-to-action text already carry this website / phone? Compared on the displayed host+path and on the digits. */
export function ctaMentionsWebsite(cta: string, website: string): boolean {
  const w = sameKey(displayWebsite(website))
  return Boolean(w) && sameKey(cta).includes(w)
}
export function ctaMentionsPhone(cta: string, phone: string): boolean {
  const d = phoneDigits(phone)
  return d.length >= 7 && phoneDigits(cta).includes(d)
}

/**
 * The end card's contact line: phone and website, each only when it is real and not already said by the call to action
 * (the default CTA is "Visit <website>" or "Call <phone>", which would otherwise print the same value twice).
 * `drop` lists what was left out, for the quality notes.
 */
export function endCardContactParts(brand: { phone?: string; website?: string; cta?: string }): { parts: string[]; drop: ('phone' | 'website')[] } {
  const cta = cleanCta(brand.cta)
  const phone = displayPhone(brand.phone)
  const website = displayWebsite(brand.website)
  const parts: string[] = []
  const drop: ('phone' | 'website')[] = []
  if (phone) { if (ctaMentionsPhone(cta, phone)) drop.push('phone'); else parts.push(phone) }
  if (website) { if (ctaMentionsWebsite(cta, website)) drop.push('website'); else parts.push(website) }
  return { parts, drop }
}

/** The contact line text, parts separated the way the end card always separated them. */
export function endCardContactLine(brand: { phone?: string; website?: string; cta?: string }): string {
  return endCardContactParts(brand).parts.join('   ·   ')
}

/**
 * An offer that only repeats the headline or the business name (the layout seeds do this when a field is missing) adds nothing;
 * it is not drawn a second time. Returns the text to draw ('' = hide).
 */
export function dedupeOffer(offer: string, others: { headline?: string; businessName?: string }): string {
  const key = sameKey(offer)
  if (!key) return ''
  if (key === sameKey(others.headline ?? '') || key === sameKey(others.businessName ?? '')) return ''
  return offer
}

// ── logo shapes ─────────────────────────────────────────────────────────────

export type LogoShape = 'missing' | 'square' | 'wide' | 'extreme-wide' | 'tall' | 'extreme-tall'

/** Aspect = width / height. Unknown aspect is treated as square (the historical box). */
export function classifyLogo(aspect: number | undefined | null, hasImage = true): LogoShape {
  if (!hasImage) return 'missing'
  if (typeof aspect !== 'number' || !Number.isFinite(aspect) || aspect <= 0) return 'square'
  if (aspect > 4) return 'extreme-wide'
  if (aspect > 2) return 'wide'
  if (aspect < 0.25) return 'extreme-tall'
  if (aspect < 0.5) return 'tall'
  return 'square'
}

/**
 * The end-card logo box. Roughly square logos keep the historical box (18% of the width, square). A wide or tall logo gets a box
 * of about the same AREA in its own shape (so it is not a thin sliver inside a square), capped to 60% of the width and 22% of the height.
 */
export function endCardLogoBox(aspect: number | undefined | null, width: number, height: number): { width: number; height: number } {
  const side = Math.round(width * 0.18)
  if (classifyLogo(aspect) === 'square' || classifyLogo(aspect) === 'missing') return { width: side, height: side }
  const a = aspect as number
  // Area of a 2:1 logo contained in the square box: the budget for any shape.
  const area = side * (side / 2)
  let w = Math.sqrt(area * a)
  let h = w / a
  const maxW = width * 0.6
  const maxH = height * 0.22
  if (w > maxW) { w = maxW; h = w / a }
  if (h > maxH) { h = maxH; w = h * a }
  return { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }
}

// ── the audit map ───────────────────────────────────────────────────────────

/** Where each business field is drawn, and how a missing value behaves. Documentation and tests read this. */
export const BUSINESS_FIELD_MAP: readonly { field: string; draws: string; whenMissing: string }[] = Object.freeze([
  { field: 'businessName', draws: 'businessName layer; end card name; design slots', whenMissing: 'layer and end-card name hidden' },
  { field: 'ownerName / firstName', draws: 'only through text the customer types or a {{firstname}} token', whenMissing: 'a raw token is stripped from the drawn text, and approval is blocked by the token gate' },
  { field: 'headline', draws: 'headline layer (falls back to product/service, then name)', whenMissing: 'layer hidden; never drawn twice with the name' },
  { field: 'subheadline / tagline', draws: 'tagline layer (falls back to the headline)', whenMissing: 'layer hidden; a repeat of the headline is not drawn' },
  { field: 'offer / prices', draws: 'offer layer (multi-line kept)', whenMissing: 'layer hidden; an offer that repeats the headline or name is not drawn' },
  { field: 'cta', draws: 'CTA pill; end-card pill', whenMissing: 'pill hidden; a CTA that lost its object ("Call") is hidden' },
  { field: 'website', draws: 'end-card contact line (host only, no tracking); default CTA "Visit <site>"', whenMissing: 'omitted; omitted from the contact line when the CTA already says it' },
  { field: 'phone', draws: 'end-card contact line; default CTA "Call <phone>"', whenMissing: 'omitted; a value with no digits is treated as missing' },
  { field: 'email / social handle', draws: 'end-card extra line (validated, deduplicated against the CTA)', whenMissing: 'line omitted' },
  { field: 'address / opening hours', draws: 'end-card extra line or a CTA suggestion when the business publishes them', whenMissing: 'nothing drawn' },
  { field: 'products / services / testimonial', draws: 'not drawn by a fixed layer: product/service pictures use the image layers; text only through design slots the customer fills', whenMissing: 'image layers hidden (no empty frames)' },
  { field: 'logo', draws: 'logo layer; end-card logo box that follows the logo aspect', whenMissing: 'layer and end-card logo hidden' },
])
