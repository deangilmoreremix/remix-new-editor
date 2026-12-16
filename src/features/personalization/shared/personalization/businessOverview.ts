/**
 * One organised overview of what the business's website told us: identity, brand, products, services, locations,
 * marketing proof, assets and how ready the video is. Pure and deterministic. Every value keeps its source page, and
 * nothing here applies anything: `applicableInfo` lists what a person could choose to put in the form.
 */
import { describeProfileHours, fontLook, isExpired, type BeamBusinessProfile } from './beamProfileContent'
import { rankLogos } from './personalizationPlan'
import { reviewRecords } from './reviewIntel'
import type { DiscoveredAsset } from './types'

export interface OverviewValue { label: string; value: string; sourceUrl?: string }
export interface OverviewSection { id: 'identity' | 'brand' | 'products' | 'services' | 'locations' | 'marketing' | 'assets' | 'readiness'; title: string; rows: OverviewValue[]; empty?: string }

export interface InfoChoice {
  key: string
  label: string
  value: string
  sourceUrl?: string
  patch: Record<string, string>
  /** The form already has a different value here: applying replaces it, so it is never ticked for you. */
  conflict: boolean
  current?: string
}

const clean = (v: string | null | undefined): string => (v ?? '').replace(/\s+/g, ' ').trim()
const norm = (v: string | null | undefined): string => clean(v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const digits = (v: string | null | undefined): string => (v ?? '').replace(/\D+/g, '')
const host = (u: string): string => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }
const list = (names: ReadonlyArray<string | null | undefined>, max = 6): string => {
  const n = names.map((x) => clean(x)).filter(Boolean)
  return n.length > max ? `${n.slice(0, max).join(', ')} and ${n.length - max} more` : n.join(', ')
}

export interface OverviewInput {
  profile: BeamBusinessProfile | null | undefined
  assets: readonly DiscoveredAsset[]
  client?: { businessName?: string; phone?: string; email?: string; website?: string; location?: string; brandDescription?: string }
  now?: Date
}

/** What a person could put in the business form from the profile. Existing values are never replaced silently. */
export function applicableInfo({ profile, client = {} }: Pick<OverviewInput, 'profile' | 'client'>): InfoChoice[] {
  if (!profile) return []
  const out: InfoChoice[] = []
  const add = (key: string, label: string, value: string, field: string, current: string | undefined, sourceUrl?: string, same: (a: string, b: string) => boolean = (a, b) => norm(a) === norm(b)) => {
    const v = clean(value)
    if (!v) return
    const cur = clean(current)
    if (cur && same(v, cur)) return // already what the form has
    out.push({ key, label, value: v, sourceUrl, patch: { [field]: v }, conflict: Boolean(cur), current: cur || undefined })
  }
  add('name', 'Business name', profile.name ?? '', 'businessName', client.businessName, profile.about_source_url ?? undefined)
  add('about', 'Description', profile.about_text ?? '', 'brandDescription', client.brandDescription, profile.about_source_url ?? undefined)
  add('phone', 'Phone', profile.phone?.value ?? '', 'phone', client.phone, profile.phone?.source_url, (a, b) => digits(a) === digits(b))
  add('email', 'Email', profile.email?.value ?? '', 'email', client.email, profile.email?.source_url)
  const first = (profile.locations ?? []).find((l) => clean(l.address)) ?? null
  add('location', 'Address', clean(profile.address) || clean(first?.address), 'location', client.location, first?.source_url ?? profile.about_source_url ?? undefined)
  return out
}

export function businessOverview({ profile, assets, client = {}, now = new Date() }: OverviewInput): OverviewSection[] {
  if (!profile) return []
  const src = profile.about_source_url ?? undefined
  const live = assets.filter((a) => !a.rejected)
  const sections: OverviewSection[] = []

  const identity: OverviewValue[] = []
  if (clean(profile.name)) identity.push({ label: 'Name', value: clean(profile.name), sourceUrl: src })
  if (clean(profile.category)) identity.push({ label: 'Kind of business', value: clean(profile.category) })
  if (clean(profile.about_text)) identity.push({ label: 'Description', value: clean(profile.about_text).slice(0, 200), sourceUrl: src })
  if (clean(client.website)) identity.push({ label: 'Website', value: clean(client.website) })
  // Where they work and what they say they specialise in are shown as their own lines; the rest are selling points.
  const points = profile.selling_points ?? []
  const areas = points.find((p) => p.kind === 'service_area')
  const specialties = points.find((p) => p.kind === 'specialty')
  if (areas) identity.push({ label: 'Where they work', value: clean(areas.text).replace(/^Serves\s+/i, ''), sourceUrl: areas.source_url })
  if (specialties) identity.push({ label: 'Specialties', value: clean(specialties.text), sourceUrl: specialties.source_url })
  for (const p of points.filter((x) => x.kind !== 'service_area' && x.kind !== 'specialty').slice(0, 3)) identity.push({ label: p.kind === 'guarantee' ? 'Guarantee they publish' : 'Selling point', value: clean(p.text), sourceUrl: p.source_url })
  for (const h of (profile.history ?? []).slice(0, 3)) identity.push({ label: 'History (their words)', value: clean(h.text), sourceUrl: h.source_url })
  const people = (profile.people ?? []).filter((x) => clean(x.name))
  if (people.length) identity.push({ label: 'People they publish', value: people.slice(0, 5).map((x) => (clean(x.role) ? `${clean(x.name)} (${clean(x.role)})` : clean(x.name))).join(' · '), sourceUrl: people[0].source_url })
  sections.push({ id: 'identity', title: 'Business', rows: identity, empty: 'The website did not describe the business in words we could read.' })

  const brand: OverviewValue[] = []
  const logos = rankLogos(live)
  if (logos[0]) brand.push({ label: 'Main logo', value: `${logos[0].subtype ? `${logos[0].subtype} · ` : ''}${logos.length > 1 ? `${logos.length - 1} other logo${logos.length === 2 ? '' : 's'} found` : 'only one found'}`, sourceUrl: logos[0].sourcePage || logos[0].sourceUrl })
  const colours = [profile.brand?.primary_color, profile.brand?.secondary_color, profile.brand?.accent_color, ...(profile.brand?.palette ?? [])].filter((c, i, all): c is string => Boolean(c) && all.indexOf(c) === i)
  if (colours.length) brand.push({ label: 'Colors', value: colours.slice(0, 5).join(' · ') })
  if (profile.brand?.heading_font || profile.brand?.body_font || profile.brand?.typography) brand.push({ label: 'Fonts on their site', value: [profile.brand?.heading_font && `headings ${[profile.brand.heading_font, fontLook(profile.brand.heading_weight, profile.brand.heading_style)].filter(Boolean).join(' ')}`, profile.brand?.body_font && `text ${[profile.brand.body_font, fontLook(profile.brand.body_weight, profile.brand.body_style)].filter(Boolean).join(' ')}`].filter(Boolean).join(' · ') || clean(profile.brand?.typography) })
  if (clean(profile.brand?.slogan)) brand.push({ label: 'Slogan (their words)', value: clean(profile.brand?.slogan), sourceUrl: src })
  if (clean(profile.brand?.tagline) && clean(profile.brand?.tagline) !== clean(profile.brand?.slogan)) brand.push({ label: 'Tagline (their words)', value: clean(profile.brand?.tagline), sourceUrl: src })
  if (clean(profile.brand?.headline)) brand.push({ label: 'Headline (their words)', value: clean(profile.brand?.headline), sourceUrl: src })
  if (clean(profile.brand?.messaging)) brand.push({ label: 'Messaging (their words)', value: clean(profile.brand?.messaging).slice(0, 160), sourceUrl: src })
  if (clean(profile.brand?.tone_of_voice) || clean(profile.brand?.personality)) brand.push({ label: 'Tone (our reading, a guess)', value: clean(profile.brand?.tone_of_voice) || clean(profile.brand?.personality) })
  sections.push({ id: 'brand', title: 'Brand', rows: brand, empty: 'No logo, colors or fonts were found.' })

  const item = (p: { name?: string | null; price?: string | null; source_url: string; featured?: boolean | null; availability?: string | null; features?: string[] | null; benefits?: string[] | null }): OverviewValue => ({
    label: p.featured ? 'Featured' : 'Item', value: [clean(p.name), clean(p.price), p.availability === 'out_of_stock' ? 'out of stock' : '', ...(p.features ?? p.benefits ?? []).slice(0, 3).map(clean)].filter(Boolean).join(' · '), sourceUrl: p.source_url,
  })
  const products = (profile.products ?? []).filter((p) => clean(p.name))
  sections.push({ id: 'products', title: `Products (${products.length})`, rows: products.slice(0, 6).map(item), empty: 'No products were published on the pages we read.' })
  const services = (profile.services ?? []).filter((p) => clean(p.name))
  sections.push({ id: 'services', title: `Services (${services.length})`, rows: services.slice(0, 6).map(item), empty: 'No services were published on the pages we read.' })

  const where: OverviewValue[] = []
  const locs = (profile.locations ?? []).filter((l) => clean(l.address) || clean(l.name))
  for (const l of locs.slice(0, 4)) where.push({ label: locs.length > 1 ? 'Branch' : 'Address', value: [clean(l.name), clean(l.address)].filter(Boolean).join(' — '), sourceUrl: l.source_url })
  if (!locs.length && clean(profile.address)) where.push({ label: 'Address', value: clean(profile.address), sourceUrl: src })
  if (profile.phone?.value) where.push({ label: 'Phone', value: profile.phone.value, sourceUrl: profile.phone.source_url })
  if (profile.email?.value) where.push({ label: 'Email', value: profile.email.value, sourceUrl: profile.email.source_url })
  const hours = describeProfileHours(profile.opening_hours)
  if (hours.length) where.push({ label: 'Opening hours (confirm they are current)', value: hours.join(' · '), sourceUrl: profile.opening_hours?.[0]?.source_url })
  for (const c of (profile.ctas ?? []).filter((x) => ['booking', 'contact', 'quote'].includes(x.intent)).slice(0, 3)) where.push({ label: `${c.intent[0].toUpperCase()}${c.intent.slice(1)} link`, value: `${clean(c.text)} → ${host(c.url)}`, sourceUrl: c.source_url })
  const socials = Object.entries(profile.social_profiles ?? {})
  if (socials.length) where.push({ label: 'Social profiles', value: list(socials.map(([k]) => k)) })
  sections.push({ id: 'locations', title: 'Where and how to reach them', rows: where, empty: 'No address, phone or booking link was found.' })

  const marketing: OverviewValue[] = []
  const offers = (profile.offers ?? []).filter((o) => !isExpired(o.valid_until, now))
  for (const o of offers.slice(0, 3)) marketing.push({ label: o.valid_until ? `Offer (until ${o.valid_until})` : 'Offer (no end date stated)', value: clean(o.text), sourceUrl: o.source_url })
  const reviews = reviewRecords(profile)
  if (reviews.length) marketing.push({ label: 'Customer words', value: `${reviews.filter((r) => r.attributed).length} credited, ${reviews.filter((r) => !r.attributed).length} unsigned. Permission is needed to use any.` })
  if (profile.rating_summary) marketing.push({ label: 'Rating they publish', value: `${profile.rating_summary.value}${profile.rating_summary.best ? ` out of ${profile.rating_summary.best}` : ''}${profile.rating_summary.count ? ` from ${profile.rating_summary.count} reviews` : ''}`, sourceUrl: profile.rating_summary.source_url })
  if ((profile.faqs ?? []).length) marketing.push({ label: 'Questions answered', value: list((profile.faqs ?? []).map((f) => f.question), 3) })
  if ((profile.events ?? []).length) marketing.push({ label: 'Events', value: list((profile.events ?? []).map((e) => e.name), 3) })
  sections.push({ id: 'marketing', title: 'Offers and proof', rows: marketing, empty: 'No current offers, reviews or events were published.' })

  const byCat = new Map<string, number>()
  for (const a of live) byCat.set(a.category, (byCat.get(a.category) ?? 0) + 1)
  const assetRows: OverviewValue[] = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([cat, n]) => ({ label: cat.replace(/_/g, ' '), value: String(n) }))
  const recommended = live.filter((a) => a.recommended).length
  if (assetRows.length) assetRows.push({ label: 'Marked as good fits', value: String(recommended) })
  if ((profile.videos ?? []).length) assetRows.push({ label: 'Published videos', value: String((profile.videos ?? []).length) })
  sections.push({ id: 'assets', title: `Photos and media (${live.length})`, rows: assetRows, empty: 'No usable photos were found.' })

  // Readiness: what is available to fill the video, what is missing and what a person must still approve.
  const have: string[] = [], missing: string[] = [], approve: string[] = []
  const check = (ok: boolean, label: string) => (ok ? have : missing).push(label)
  check(Boolean(clean(profile.name) || clean(client.businessName)), 'business name')
  check(logos.length > 0, 'logo')
  check(colours.length > 0, 'brand colors')
  check(products.length + services.length > 0, 'something to promote')
  check(live.some((a) => a.category === 'product' || a.category === 'service'), 'product or service photos')
  check(live.some((a) => ['storefront', 'interior', 'exterior', 'office', 'facility', 'background'].includes(a.category)), 'background photos')
  check(Boolean(profile.phone?.value || profile.email?.value || (profile.ctas ?? []).length), 'a way to contact them')
  check(offers.length > 0, 'a current offer')
  if (reviews.some((r) => r.attributed)) approve.push('permission to use a customer’s words')
  if (hours.length) approve.push('confirmation that opening hours are current')
  if (live.some((a) => a.category === 'person' || ['owner', 'staff', 'spokesperson'].includes(a.subtype ?? ''))) approve.push('a person’s consent before anyone’s likeness is used')
  const readiness: OverviewValue[] = [{ label: 'Available', value: have.join(', ') || 'nothing yet' }]
  if (missing.length) readiness.push({ label: 'Not found', value: missing.join(', ') })
  if (approve.length) readiness.push({ label: 'Needs your approval', value: approve.join('; ') })
  sections.push({ id: 'readiness', title: 'Ready to personalize', rows: readiness })
  return sections
}
