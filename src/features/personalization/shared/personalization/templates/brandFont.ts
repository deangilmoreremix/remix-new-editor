/**
 * A customer's brand font, applied to the personalized video's text.
 *
 * The editor draws every text layer with one bundled face so a preview and an export always match (see `typography.ts`). A brand font
 * keeps that guarantee: it is only ever one of the fonts the Caption Studio already embeds (licensed OFL, Latin subset, a data-URI
 * `@font-face`, so no font request), it is loaded before a frame is captured, and when it cannot load the text falls back to the bundled
 * face. A layer asks for one with `fontFamily: "brand:<Name>"`; every other id keeps resolving to the bundled face.
 *
 * Nothing here downloads or redistributes a website's own font: a site's font is only ever used to pick the nearest embedded one.
 */
import { useEffect, useRef, useState } from 'react'
import { useDelayRender } from 'remotion'
import { embeddedFont, fontStack, loadEmbeddedFont } from '../captions/studioFonts'
import { fontWidthFactor } from './fontWidth'
import { invalidateTextLayoutCache } from '../preview/textLayout'
import { MAX_BRAND_WEIGHT, ROLE_DEFAULT_WEIGHTS, isBrandStyle, isCssWeight, snapTypography, type BrandFontStyle } from './fontFaces'

export const BRAND_FONT_PREFIX = 'brand:'

/** The id a layer stores for an embedded font, or null for a name that is not embedded. */
export function brandFontId(name: string | null | undefined): string | null {
  const font = embeddedFont(name)
  return font ? `${BRAND_FONT_PREFIX}${font.name}` : null
}

/** The embedded font a stored id names, or null (not a brand id, or a font that is not embedded). */
export function brandFontName(id: string | null | undefined): string | null {
  if (typeof id !== 'string' || !id.startsWith(BRAND_FONT_PREFIX)) return null
  return embeddedFont(id.slice(BRAND_FONT_PREFIX.length))?.name ?? null
}

/** The CSS stack of a brand font id, ending in the bundled stack; null when the id is not a brand font. */
export function brandFontStack(id: string | null | undefined, bundledStack: string): string | null {
  const name = brandFontName(id)
  return name ? fontStack(name, bundledStack) : null
}

/**
 * The brand's heading and body fonts, as stored ids (`brand:<Name>`), and the weight and style the website draws them in. A weight or style
 * is only kept next to the font it belongs to, is never above MAX_BRAND_WEIGHT, and is snapped to a face the font really ships when drawn
 * (see `fontFaces.ts`). Projects saved before these existed have none and draw exactly as before.
 */
export interface BrandFonts {
  heading?: string
  body?: string
  headingWeight?: number
  bodyWeight?: number
  headingStyle?: BrandFontStyle
  bodyStyle?: BrandFontStyle
}

/** Keeps only ids that name an embedded font, so a saved or pasted value can never name a font the editor cannot draw. */
export function normalizeBrandFonts(raw: unknown): BrandFonts | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const r = raw as Record<string, unknown>
  const out: BrandFonts = {}
  const heading = typeof r.heading === 'string' ? brandFontId(brandFontName(r.heading)) : null
  const body = typeof r.body === 'string' ? brandFontId(brandFontName(r.body)) : null
  if (heading) {
    out.heading = heading
    if (isCssWeight(r.headingWeight)) out.headingWeight = Math.min(r.headingWeight, MAX_BRAND_WEIGHT)
    if (isBrandStyle(r.headingStyle)) out.headingStyle = r.headingStyle
  }
  if (body) {
    out.body = body
    if (isCssWeight(r.bodyWeight)) out.bodyWeight = Math.min(r.bodyWeight, MAX_BRAND_WEIGHT)
    if (isBrandStyle(r.bodyStyle)) out.bodyStyle = r.bodyStyle
  }
  return out.heading || out.body ? out : undefined
}

const HEADING_KINDS = new Set(['headline', 'businessName', 'offer', 'cta', 'design', 'endCard'])

/** The font a layer is drawn with: its own choice, else the brand's heading font (titles, offer, call to action) or body font (tagline). */
export function effectiveLayerFont(layer: { kind: string; fontFamily?: string }, brandFonts?: BrandFonts): string | undefined {
  if (layer.fontFamily) return layer.fontFamily
  if (layer.kind === 'tagline') return brandFonts?.body
  return HEADING_KINDS.has(layer.kind) ? brandFonts?.heading : undefined
}

export type BrandRole = 'heading' | 'body'

/** The weight and style to add to a text style. Both are absent when the brand sets neither, so the role's own look is untouched. */
export interface BrandTypography { fontWeight?: number; fontStyle?: BrandFontStyle }

/**
 * The weight and style the website draws a brand role in, snapped to a face the role's font ships. `defaultWeight` is the weight the text
 * role is drawn at when the site gave none (used only to pick the face of an italic). Empty when the brand sets neither, or the role has no
 * embedded font.
 */
export function brandRoleTypography(brandFonts: BrandFonts | undefined, role: BrandRole, defaultWeight: number): BrandTypography {
  if (!brandFonts) return {}
  const name = brandFontName(role === 'heading' ? brandFonts.heading : brandFonts.body)
  const weight = role === 'heading' ? brandFonts.headingWeight : brandFonts.bodyWeight
  const style = role === 'heading' ? brandFonts.headingStyle : brandFonts.bodyStyle
  if (!name || (weight === undefined && style !== 'italic')) return {}
  const snapped = snapTypography(name, weight ?? defaultWeight, style ?? 'normal')
  if (!snapped) return {}
  const out: BrandTypography = { fontWeight: snapped.weight }
  if (snapped.style === 'italic') out.fontStyle = 'italic'
  return out
}

/** A layer's font family plus the brand weight and style, when the layer takes the brand font. A layer with its own font keeps it and gets nothing. */
export function effectiveLayerTypography(layer: { kind: string; fontFamily?: string; typography?: { fontWeight?: number; italic?: boolean } }, brandFonts: BrandFonts | undefined, defaultWeight: number): { fontFamily?: string } & BrandTypography {
  const fontFamily = effectiveLayerFont(layer, brandFonts)
  const role: BrandRole | null = layer.kind === 'tagline' ? 'body' : HEADING_KINDS.has(layer.kind) ? 'heading' : null
  const base: { fontFamily?: string } & BrandTypography = layer.fontFamily ? { fontFamily } : role ? { fontFamily, ...brandRoleTypography(brandFonts, role, defaultWeight) } : { fontFamily }
  // The layer's own weight / italic (Advanced typography) win over the role's and the brand's.
  const own = layer.typography
  if (own?.fontWeight !== undefined) base.fontWeight = own.fontWeight
  if (own?.italic) base.fontStyle = 'italic'
  return base
}

/**
 * How much wider than the bundled face the font a text layer is drawn in runs (1 when it is the bundled face or a font inside the box's
 * headroom). `toBox` and the editor's wrap estimate multiply their per-character width by it, so a wide brand font gets a wider box instead of
 * wrapping one line more than the box was sized for. A layer with no brand font gets exactly 1, so projects without one are unchanged.
 */
export function layerWidthFactor(layer: { kind: string; fontFamily?: string }, brandFonts: BrandFonts | undefined): number {
  return fontWidthFactor(brandFontName(effectiveLayerFont(layer, brandFonts)))
}

const SAMPLE = 'AaBbCc 0123 Open now'
const WEIGHTS = [400, 700, 800]

export interface BrandFontRequest { weights?: readonly number[]; italic?: boolean }

/** Makes a brand font drawable and waits for it. Never rejects; resolves false when it could not load. */
export async function loadBrandFont(id: string | null | undefined, request: BrandFontRequest = {}): Promise<boolean> {
  const name = brandFontName(id)
  if (!name) return false
  const weights = [...new Set([...WEIGHTS, ...(request.weights ?? [])])]
  const jobs = weights.map((weight) => loadEmbeddedFont(name, { weight, text: SAMPLE }))
  // The exact italic faces the video draws, so a frame is never captured with a slanted roman.
  if (request.italic) for (const weight of request.weights ?? [400]) jobs.push(loadEmbeddedFont(name, { weight, italic: true, text: SAMPLE }))
  const results = await Promise.all(jobs)
  return results.some(Boolean)
}

/** What each brand role needs loaded: the snapped weight and whether an italic face is drawn. */
function roleRequests(brandFonts: BrandFonts | undefined): Map<string, { weights: Set<number>; italic: boolean }> {
  const wanted = new Map<string, { weights: Set<number>; italic: boolean }>()
  for (const role of ['heading', 'body'] as const) {
    const name = brandFontName(role === 'heading' ? brandFonts?.heading : brandFonts?.body)
    if (!name) continue
    const entry = wanted.get(name) ?? { weights: new Set<number>(), italic: false }
    // The weights a role can be drawn at: its snapped value and each text role's default (tagline 500, end card 600), in roman and italic.
    for (const base of ROLE_DEFAULT_WEIGHTS) {
      const t = brandRoleTypography(brandFonts, role, base)
      if (t.fontWeight !== undefined) entry.weights.add(t.fontWeight)
      if (t.fontStyle === 'italic') entry.italic = true
    }
    wanted.set(name, entry)
  }
  return wanted
}

/**
 * Holds a render (the live preview's frame and the in-browser export's frame capture) until every brand font in `ids` is loaded, so a frame
 * is never captured with the fallback face. Pass the brand fonts as `brandFonts` so the exact weights and italics they draw are loaded too.
 * A no-op when none of them is a brand font.
 */
export function useBrandFonts(ids: ReadonlyArray<string | null | undefined>, brandFonts?: BrandFonts): void {
  const { delayRender, continueRender } = useDelayRender()
  const requests = roleRequests(brandFonts)
  const names = [...new Set([...ids.map(brandFontName).filter((n): n is string => Boolean(n)), ...requests.keys()])].sort()
  const wanted = names
    .map((name) => {
      const r = requests.get(name)
      return r ? `${name}@${[...r.weights].sort().join(',')}${r.italic ? 'i' : ''}` : name
    })
    .join('|')
  const [first] = useState(() => (wanted ? delayRender(`Loading the brand font ${wanted}`) : null))
  const pending = useRef<number | null>(first)
  const [, setLoadedTick] = useState(0)

  useEffect(() => {
    const handle = pending.current ?? (wanted ? delayRender(`Loading the brand font ${wanted}`) : null)
    pending.current = null
    let released = false
    const done = () => { if (handle !== null && !released) { released = true; continueRender(handle) } }
    if (!wanted) { done(); return done }
    Promise.all(
      wanted.split('|').map((entry) => {
        const [name, spec = ''] = entry.split('@')
        const italic = spec.endsWith('i')
        const weights = spec.replace(/i$/, '').split(',').filter(Boolean).map(Number)
        return loadBrandFont(`${BRAND_FONT_PREFIX}${name}`, { weights, italic })
      }),
    ).then(
      () => {
        // Widths measured before the face loaded used the fallback face: forget them and draw again with the real one.
        invalidateTextLayoutCache()
        if (wanted) setLoadedTick((n) => n + 1)
        done()
      },
      done,
    )
    return done
  }, [wanted, delayRender, continueRender])
}
