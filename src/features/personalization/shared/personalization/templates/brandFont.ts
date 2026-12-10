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

/** The brand's heading and body fonts, as stored ids (`brand:<Name>`). */
export interface BrandFonts { heading?: string; body?: string }

/** Keeps only ids that name an embedded font, so a saved or pasted value can never name a font the editor cannot draw. */
export function normalizeBrandFonts(raw: unknown): BrandFonts | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const r = raw as Record<string, unknown>
  const out: BrandFonts = {}
  const heading = typeof r.heading === 'string' ? brandFontId(brandFontName(r.heading)) : null
  const body = typeof r.body === 'string' ? brandFontId(brandFontName(r.body)) : null
  if (heading) out.heading = heading
  if (body) out.body = body
  return out.heading || out.body ? out : undefined
}

const HEADING_KINDS = new Set(['headline', 'businessName', 'offer', 'cta', 'design', 'endCard'])

/** The font a layer is drawn with: its own choice, else the brand's heading font (titles, offer, call to action) or body font (tagline). */
export function effectiveLayerFont(layer: { kind: string; fontFamily?: string }, brandFonts?: BrandFonts): string | undefined {
  if (layer.fontFamily) return layer.fontFamily
  if (layer.kind === 'tagline') return brandFonts?.body
  return HEADING_KINDS.has(layer.kind) ? brandFonts?.heading : undefined
}

const SAMPLE = 'AaBbCc 0123 Open now'
const WEIGHTS = [400, 700, 800]

/** Makes a brand font drawable and waits for it. Never rejects; resolves false when it could not load. */
export async function loadBrandFont(id: string | null | undefined): Promise<boolean> {
  const name = brandFontName(id)
  if (!name) return false
  const results = await Promise.all(WEIGHTS.map((weight) => loadEmbeddedFont(name, { weight, text: SAMPLE })))
  return results.some(Boolean)
}

/**
 * Holds a render (the live preview's frame and the in-browser export's frame capture) until every brand font in `ids` is loaded, so a frame
 * is never captured with the fallback face. A no-op when none of them is a brand font.
 */
export function useBrandFonts(ids: ReadonlyArray<string | null | undefined>): void {
  const { delayRender, continueRender } = useDelayRender()
  const wanted = [...new Set(ids.map(brandFontName).filter((n): n is string => Boolean(n)))].sort().join('|')
  const [first] = useState(() => (wanted ? delayRender(`Loading the brand font ${wanted}`) : null))
  const pending = useRef<number | null>(first)

  useEffect(() => {
    const handle = pending.current ?? (wanted ? delayRender(`Loading the brand font ${wanted}`) : null)
    pending.current = null
    let released = false
    const done = () => { if (handle !== null && !released) { released = true; continueRender(handle) } }
    if (!wanted) { done(); return done }
    Promise.all(wanted.split('|').map((name) => loadBrandFont(`${BRAND_FONT_PREFIX}${name}`))).then(done, done)
    return done
  }, [wanted, delayRender, continueRender])
}
