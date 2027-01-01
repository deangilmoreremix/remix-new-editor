import type { BeamBusinessProfile, ProfileProduct } from './beamProfileContent'
import { isExpired } from './beamProfileContent'
import type { DiscoveredAsset } from './types'

/**
 * Website facts, flattened for Smart Speech's "From the website" mode. Every fact keeps where it was read from (`sourceUrl`, `method`).
 * Nothing here is approved: the window lists them unticked, and only facts the person ticks (and that have a source page) can reach a
 * script. The text is untrusted: the script generator sanitizes it and the window escapes it.
 */
export type FactKind = 'business' | 'product' | 'service' | 'offer' | 'testimonial' | 'cta' | 'logo' | 'owner'
export interface ProfileFact {
  key: string
  kind: FactKind
  name?: string
  text?: string
  author?: string
  imageUrl?: string
  sourceUrl?: string
  method?: string
  validUntil?: string
  /** An image that was matched to this product or service by name from the discovered photos. */
  imageFrom?: 'profile' | 'discovered-photo'
}

/** Only a person the site calls its owner or founder is offered as the owner; a receptionist or a team member is not. */
export const OWNER_ROLE = /\b(owner|founder|co-?founder|proprietor|proprietress)\b/i
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
const norm = (s: string | null | undefined): string => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const https = (u: string | null | undefined): string | undefined => (u && /^https?:\/\//i.test(u) ? u : undefined)

/** The discovered photo shown with this product or service on the website, matched by the name the page gave it. */
export function matchImage(name: string, assets: readonly DiscoveredAsset[], kind: 'product' | 'service'): DiscoveredAsset | undefined {
  const n = norm(name)
  if (!n) return undefined
  return assets.filter((a) => !a.rejected && (a.category === kind || a.category === 'completed_work' || a.category === 'product' || a.category === 'service') && a.relatedName)
    .find((a) => { const r = norm(a.relatedName); return r === n || (r.length > 3 && (r.includes(n) || n.includes(r))) })
}

export function factsFromProfile(profile: BeamBusinessProfile | null | undefined, assets: readonly DiscoveredAsset[] = [], now: Date = new Date()): ProfileFact[] {
  if (!profile) return []
  const out: ProfileFact[] = []
  const seen = new Set<string>()
  const add = (f: ProfileFact) => { if (!seen.has(f.key)) { seen.add(f.key); out.push(f) } }
  const item = (kind: 'product' | 'service', p: ProfileProduct) => {
    const name = (p.name ?? '').trim()
    if (!name) return
    const fromPage = https(p.image_url) ?? https(p.image_urls?.[0])
    const photo = fromPage ? undefined : matchImage(name, assets, kind)
    const imageUrl = fromPage ?? photo?.previewUrl ?? photo?.sourceUrl
    add({ key: `${kind}:${slug(name)}`, kind, name, text: p.description ?? undefined, imageUrl: imageUrl || undefined, imageFrom: fromPage ? 'profile' : photo ? 'discovered-photo' : undefined, sourceUrl: p.item_url || p.source_url, method: p.method })
  }
  for (const p of profile.products ?? []) item('product', p)
  for (const p of profile.services ?? []) item('service', p)
  for (const o of profile.offers ?? []) {
    const text = (o.text ?? '').trim()
    if (text && !isExpired(o.valid_until, now)) add({ key: `offer:${slug(text)}`, kind: 'offer', text, sourceUrl: o.source_url, method: o.method, validUntil: o.valid_until ?? undefined })
  }
  for (const t of profile.testimonials ?? []) {
    const text = (t.text ?? '').trim()
    if (text) add({ key: `testimonial:${slug(text).slice(0, 40)}`, kind: 'testimonial', text, author: t.author ?? undefined, sourceUrl: t.source_url, method: t.method })
  }
  // The owner or founder the website itself names (JSON-LD Person, a team page): offered, never ticked. Other team members are not offered.
  for (const p of profile.people ?? []) {
    const name = (p.name ?? '').trim(), role = (p.role ?? '').trim()
    if (name && role && OWNER_ROLE.test(role)) add({ key: `owner:${slug(name)}`, kind: 'owner', name, text: role, sourceUrl: p.source_url, method: p.method })
  }
  // the logo the site publishes (its own brand section, or a photo the discovery sorted as a logo): shown while the business name is spoken
  const logoUrl = https(profile.brand?.logo_variants?.find((u) => https(u))) ?? https(assets.find((a) => !a.rejected && a.category === 'logo')?.previewUrl) ?? https(assets.find((a) => !a.rejected && a.category === 'logo')?.sourceUrl)
  if (logoUrl) add({ key: `logo:${slug(logoUrl).slice(-40)}`, kind: 'logo', name: 'Logo', imageUrl: logoUrl, sourceUrl: https(profile.about_source_url) ?? logoUrl, method: profile.brand?.logo_variants?.length ? 'brand.logo_variants' : 'discovered-photo' })
  for (const c of profile.ctas ?? []) {
    const text = (c.text ?? '').trim()
    if (text) add({ key: `cta:${slug(text)}`, kind: 'cta', text, sourceUrl: c.source_url, method: c.method })
  }
  return out
}
