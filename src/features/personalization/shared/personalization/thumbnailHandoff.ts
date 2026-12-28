/**
 * What the Personalization Modal hands to the free Thumbnail Designer ("Design a thumbnail" on a personalized picture): the business
 * being personalized (name, website, offer, call to action, headline, brand colour) and its own approved logo and product photos,
 * so the designer opens with that business's branding and not with a blank sample. Pure; nothing invented: a value the profile
 * does not have is left out, and a picture that is not a public https address (the designer cannot load it) is dropped.
 */
import type { AssetLibrary, ClientProfile } from './types'

const clean = (v: unknown, n = 120) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '')
const https = (u: unknown) => { const s = typeof u === 'string' ? u.trim() : ''; return /^https:\/\/[^\s"'<>()\\]+$/i.test(s) ? s : '' }
const HEX6 = /^#[0-9a-f]{6}$/i

type Asset = { url?: string; uploadedUrl?: string } | null | undefined
const assetUrl = (a: Asset) => https(a?.uploadedUrl) || https(a?.url)

export interface ThumbnailHandoff { personalization: Record<string, unknown>; headline: string; contactId: string }

export function thumbnailHandoff(client: Partial<ClientProfile> | null | undefined, assets?: Partial<AssetLibrary> | null): ThumbnailHandoff {
  const c = client ?? {}
  const p: Record<string, unknown> = {}
  const put = (k: string, v: string) => { if (v) p[k] = v }
  put('businessName', clean(c.businessName || c.name, 80))
  put('website', clean(c.website, 200))
  put('industry', clean(c.industry, 60))
  put('location', clean(c.location, 60))
  put('offer', clean(c.offer, 120))
  put('cta', clean(c.callToAction, 60))
  const headline = clean(c.ctaHeadline, 80)
  if (headline && headline !== p.cta) p.headline = headline
  const color = clean(c.brandColors?.primary, 7)
  if (HEX6.test(color)) p.brandColor = color
  const accent = clean(c.brandColors?.accent, 7)
  if (HEX6.test(accent)) p.accentColor = accent
  // Only the approved logo and product photos of THIS business's library.
  const logo = assetUrl(assets?.primaryLogo)
  if (logo) p.logoUrl = logo
  const products = (assets?.products ?? []).map(assetUrl).filter(Boolean).slice(0, 3)
  if (products.length) p.productUrls = products
  return { personalization: p, headline, contactId: clean(c.id, 64).replace(/[^\w.:-]/g, '') }
}
