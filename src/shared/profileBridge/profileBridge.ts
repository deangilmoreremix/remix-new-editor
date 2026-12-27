/**
 * Profile bridge: one business, read once, reusable by Video Pages, the Personalization Modal and Video Outreach
 * without crawling it again. Pure and deterministic (no storage, no network, no AI):
 *
 *   beamToVideoPages(beam, opts)     Personalization/Outreach profile  ->  Video Pages businessProfile (to be reviewed)
 *   videoPagesToBeam(profile, opts)  Video Pages businessProfile       ->  Personalization profile (+ brand extension)
 *   mergeBeamProfiles(old, next)     what a hand-off writes onto a client that already has a profile
 *   brandKitFromBeam(beam, opts)     the brand kit (colours, fonts, logo, tagline) of a profile
 *
 * Rules, enforced on EVERY crossing (nothing is trusted, whichever side wrote it):
 *  - https only, no credentials or secrets in addresses, text clipped, private items dropped.
 *  - Imported data is never approved: every item arrives unapproved, every picture `unreviewed` (a rejection is kept),
 *    every quote `unconfirmed`. The owner approves facts and rights in the normal review.
 *  - Customer quotes leave Video Pages only when the owner approved them AND confirmed permission.
 *  - Provenance (source page, method, confidence, time) is kept per fact. Ids are derived from content, so importing
 *    the same profile twice gives the same ids and the same result (idempotent, de-duplicated).
 * Approval, rights and permission decisions travel on the Personalization side inside `video_pages` (an extension the
 * Personalization code ignores) so they are not lost, but they are never trusted as a decision on the way back in.
 */
import {
  PROFILE_SCHEMA_VERSION, PROFILE_LIMITS, ASSET_CATEGORIES, RIGHTS, FACT_METHODS,
  makeFact, hashId, normalizeWebsite, clipText as clip, cleanHex, cleanPhone, cleanEmail, cleanIsoDate,
} from '../../lib/landingPages/enhance/businessProfile.js'
import { sanitizeSavedProfile, safeProfileUrl } from '../../lib/landingPages/enhance/savedProfile.js'
import { buildSharedPayload } from './sharedProfile'
import { describeProfileHours, type BeamBusinessProfile } from '../../features/personalization/shared/personalization/beamProfileContent'

export const BRIDGE_VERSION = 1
const MAX_ASSETS = 60
const MAX_LIST = 60

type Rec = Record<string, any>
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {})
const list = (v: unknown): any[] => (Array.isArray(v) ? v : [])
const str = (v: unknown, n: number): string => (typeof v === 'string' ? clip(v, n) : '')
const safeUrl = (v: unknown): string => safeProfileUrl(typeof v === 'string' ? v : '')
const idToken = (v: unknown): string => str(v, 80).replace(/[^A-Za-z0-9_.:-]/g, '')

/** Host without scheme/path/www, '' when not a public website. Same rule as the Personalization saved profile. */
export function hostOfWebsite(website: unknown): string {
  const w = normalizeWebsite(typeof website === 'string' ? website : '')
  return w.ok ? w.host : ''
}

/** The Personalization sections carry a method as free text; keep it when it is one we know, otherwise say the reader did it. */
const methodOf = (m: unknown): string => (typeof m === 'string' && (FACT_METHODS as readonly string[]).includes(m) && m !== 'manual' ? m : 'worker')
const confidenceOf = (c: unknown): number | null => (typeof c === 'number' && Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : null)

/** A price is carried only when it is a plain amount ("49", "$49.90"); ranges and prose stay out of the number. */
const priceOf = (v: unknown): number | null => {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : ''
  const m = /^[$€£]?\s*(\d{1,7}(?:\.\d{1,2})?)$/.exec(s)
  return m ? Number(m[1]) : null
}

// ---------------------------------------------------------------------------------------------------------------
// Personalization -> Video Pages

export interface ToVideoPagesOptions {
  /** The website the profile belongs to (the saved client's website). Required: a profile with no website is not imported. */
  website: string
  /** ISO time the profile was saved (kept as the time it was discovered); defaults to now. */
  savedAt?: string
  /** Revision of a profile already on the page, so the import never goes backwards. */
  previousRevision?: number
  scope?: 'deep' | 'complete_profile'
}

/**
 * A reviewable Video Pages profile from a Personalization profile (or the whole saved snapshot's `profile`).
 * Returns null when there is no usable website or nothing to import. The result is already clean (sanitizeSavedProfile).
 */
export function beamToVideoPages(beamIn: unknown, opts: ToVideoPagesOptions): Rec | null {
  const site = normalizeWebsite(opts?.website || '')
  const beam = rec(beamIn) as BeamBusinessProfile & Rec
  if (!site.ok || !Object.keys(beam).length) return null
  const at = (typeof opts.savedAt === 'string' && Number.isFinite(Date.parse(opts.savedAt)) ? opts.savedAt : new Date().toISOString())
  const ext = rec(beam.video_pages)
  const fact = (value: string, src: Rec = {}) => makeFact(value, { sourceUrl: safeUrl(src.source_url) || site.url, method: methodOf(src.method), observedAt: at, confidence: confidenceOf(src.confidence) as any, kind: 'observed' })
  const field = (value: unknown, max: number, src: Rec = {}) => { const v = str(value, max); return v ? fact(v, src) : null }

  const hoursLine = describeProfileHours(beam.opening_hours as any).join('; ')
  const aboutSrc = { source_url: beam.about_source_url }
  const business = {
    name: field(beam.name, 120),
    tagline: field(rec(beam.brand).slogan || rec(beam.brand).headline, 160),
    description: field(beam.about_text || rec(beam.brand).messaging, 600, aboutSrc),
    industry: field(beam.category, 80),
    phone: ((): any => { const p = cleanPhone(rec(beam.phone).value); return p ? fact(p, rec(beam.phone)) : null })(),
    email: ((): any => { const e = cleanEmail(rec(beam.email).value); return e ? fact(e, rec(beam.email)) : null })(),
    address: field(beam.address, 200),
    hours: field(hoursLine, 240, rec(list(beam.opening_hours)[0])),
  }

  const entity = (prefix: string, raw: Rec) => {
    const name = str(raw.name, 120)
    if (!name) return null
    return { id: `${prefix}-${hashId(`${prefix}:${name.toLowerCase()}`)}`, name, approved: false, provenance: fact(name, raw), description: str(raw.description, 400), image: safeUrl(raw.image_url), url: '' }
  }
  const products = list(beam.products).slice(0, PROFILE_LIMITS.products * 2).map((p) => {
    const r = rec(p); const e = entity('prod', r); if (!e) return null
    const price = priceOf(r.price)
    // A price that is not a plain amount ("from $10 to $20") is kept as words, not turned into a number.
    const description = price == null && str(r.price, 40) ? [e.description, `Price: ${str(r.price, 40)}`].filter(Boolean).join(' ').slice(0, 400) : e.description
    return { ...e, description, price, currency: '', buyUrl: '' }
  }).filter(Boolean)
  const services = list(beam.services).slice(0, PROFILE_LIMITS.services * 2).map((s) => entity('svc', rec(s))).filter(Boolean)
  const offers = list(beam.offers).slice(0, PROFILE_LIMITS.offers * 2).map((o) => {
    const r = rec(o); const text = str(r.text, 120); if (!text) return null
    const endsAt = cleanIsoDate(r.valid_until)
    return { id: `offer-${hashId(`offer:${text.toLowerCase()}`)}`, name: text, approved: false, provenance: fact(text, r), description: str(r.text, 400), image: '', url: '', terms: '', startsAt: '', endsAt, validity: endsAt ? 'dated' : 'unknown' }
  }).filter(Boolean)
  // Quotes never carry permission across: the owner confirms it again in the review.
  const testimonials = list(beam.testimonials).slice(0, PROFILE_LIMITS.testimonials * 2).map((t) => {
    const r = rec(t); const quote = str(r.text, 400); if (!quote) return null
    return {
      id: `quote-${hashId(quote)}`, quote, by: str(r.author, 120), authorRole: str(r.author_role, 100), authorCompany: str(r.author_company, 100),
      rating: typeof r.rating === 'number' ? r.rating : null, bestRating: typeof r.best_rating === 'number' ? r.best_rating : undefined, date: str(r.date, 10), platform: str(r.platform, 30), publishedBy: r.published_by === 'third_party' ? 'third_party' : undefined,
      sourceName: str(r.source_name, 60), permission: 'unconfirmed', platformPermission: 'unconfirmed', approved: false, provenance: fact(quote, r),
    }
  }).filter(Boolean)
  const locations = list(beam.locations).slice(0, PROFILE_LIMITS.locations * 2).map((l) => {
    const r = rec(l)
    const label = str(r.name, 120) || [str(r.address, 120), str(r.city, 60)].filter(Boolean).join(', ').slice(0, 120)
    if (!label) return null
    const address = str(r.address, 200) || str(r.city, 200)
    return {
      id: `loc-${hashId(`${label.toLowerCase()}|${address.toLowerCase()}`)}`, name: label, address, city: str(r.city, 80), region: str(r.region, 80), postalCode: str(r.postal_code, 20), country: str(r.country, 2).toUpperCase(),
      phone: cleanPhone(r.phone), email: cleanEmail(r.email), hours: str(r.hours, 240), mapUrl: safeUrl(r.map_url), pageUrl: safeUrl(r.page_url), timezone: str(r.timezone, 60),
      ...(typeof r.latitude === 'number' && typeof r.longitude === 'number' ? { geo: { lat: r.latitude, lng: r.longitude } } : {}),
      sourceUrl: safeUrl(r.source_url), approved: false, provenance: fact(label, r),
    }
  }).filter(Boolean)

  // Pictures: the ones a previous Video Pages hand-off kept (extension) plus the videos the Personalization reader found.
  const rights = (r: unknown) => (r === 'rejected' ? 'rejected' : 'unreviewed')   // a rejection is kept; nothing else is trusted
  const assets: Rec[] = []
  list(ext.assets).slice(0, MAX_ASSETS).forEach((a) => {
    const r = rec(a); const url = safeUrl(r.url); if (!url) return
    const rejected = r.rejected === true || r.rights === 'rejected'
    assets.push({
      id: idToken(r.id) || `a-${hashId(url)}`, url, previewUrl: rejected ? '' : safeUrl(r.previewUrl), category: ASSET_CATEGORIES.includes(r.category) ? r.category : 'other', isSiteLogo: r.isSiteLogo === true,
      alt: str(r.alt, 160), rights: rights(r.rights), rejected, approved: false, sourcePage: safeUrl(r.sourcePage),
      provenance: { sourceUrl: safeUrl(r.sourceUrl) || site.url, method: methodOf(r.method), confidence: confidenceOf(r.confidence) },
    })
  })
  list(beam.videos).slice(0, MAX_ASSETS).forEach((v) => {
    const url = safeUrl(v); if (!url) return
    assets.push({ id: `a-${hashId(url)}`, url, previewUrl: '', category: 'video', rights: 'unreviewed', approved: false, provenance: { sourceUrl: site.url, method: 'worker', confidence: null } })
  })

  const brandExt = rec(ext.brand)
  const logoUrl = safeUrl(brandExt.logoUrl)
  const logoAsset = logoUrl ? assets.find((a) => a.url === logoUrl) : null
  const brand = {
    colors: list(brandExt.colors).map((c) => cleanHex(c)).filter(Boolean).slice(0, PROFILE_LIMITS.colors),
    fonts: list(brandExt.fonts).map((f) => str(f, 60)).filter(Boolean).slice(0, PROFILE_LIMITS.fonts),
    logoId: logoAsset?.id || '',
    tone: typeof brandExt.tone === 'string' ? str(brandExt.tone, 40) || null : null,
  }

  const raw = {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    id: `bp-${hashId(`bridge:${site.host}`)}`,
    revision: Math.max(0, Math.floor(Number(opts.previousRevision)) || 0) + 1,
    website: site.url,
    scope: opts.scope === 'complete_profile' ? 'complete_profile' : 'deep',
    discoveredAt: at,
    business, products, services, offers, testimonials, locations,
    faqs: [], assets: assets.map((a) => a), brand, manual: {}, approvedFields: [],
    warnings: [],
  }
  // Rebuilt through the one validator every saved profile passes (https only, clipped, no secrets, de-duplicated by id).
  const clean = sanitizeSavedProfile(raw, { minRevision: raw.revision })
  if (!clean) return null
  return forceUnreviewed(clean)
}

/** Belt and braces: nothing that crossed in is approved, granted or rights-cleared. */
function forceUnreviewed(p: Rec): Rec {
  const un = (it: Rec) => ({ ...it, approved: false })
  return {
    ...p,
    approvedFields: [],
    products: list(p.products).map(un), services: list(p.services).map(un), offers: list(p.offers).map(un), faqs: list(p.faqs).map(un), locations: list(p.locations).map(un),
    testimonials: list(p.testimonials).map((t) => ({ ...t, approved: false, permission: 'unconfirmed', platformPermission: 'unconfirmed' })),
    assets: list(p.assets).map((a) => ({ ...a, approved: false, rights: a.rights === 'rejected' || a.rejected ? 'rejected' : 'unreviewed' })),
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Video Pages -> Personalization

/** Social links the owner ticked in the review (`social.<network>` in approvedExtras). */
const approvedSocial = (p: Rec): Record<string, string> => {
  const ok = new Set<string>(list(p.approvedExtras))
  return Object.fromEntries(Object.entries(rec(p.socialProfiles)).filter(([k, v]) => ok.has(`social.${k}`) && safeUrl(v)).slice(0, 12))
}

export interface ToBeamOptions {
  /** ISO time of this hand-off (recorded as the Video Pages side's last write). Defaults to now. */
  now?: string
  /** Keep what an existing profile of the same business already holds (offers, calls to action, social links ...). */
  existing?: BeamBusinessProfile | null
}

/**
 * A Personalization profile from a Video Pages one. Only facts the owner approved are handed over, quotes only with
 * permission, and nothing the owner rejected. Every item names its source page (the website when none is known), so
 * it passes the Personalization saved-profile check.
 */
export function videoPagesToBeam(profileIn: unknown, opts: ToBeamOptions = {}): BeamBusinessProfile | null {
  const p = sanitizeSavedProfile(profileIn)
  if (!p || !p.website) return null
  const site = normalizeWebsite(p.website)
  if (!site.ok) return null
  const ok = new Set<string>(p.approvedFields || [])
  const biz = (k: string) => (ok.has(`business.${k}`) && p.business?.[k]?.value ? p.business[k] : null)
  const src = (prov: Rec | null | undefined) => ({ source_url: safeUrl(prov?.sourceUrl) || site.url, method: methodOf(prov?.method), ...(typeof prov?.confidence === 'number' ? { confidence: prov.confidence } : {}) })
  const approved = (it: Rec) => it.approved === true && !it.rejected && !it.broken

  const price = (it: Rec) => (it.price == null ? undefined : `${it.currency ? `${it.currency} ` : ''}${it.price}`)
  const prod = (it: Rec) => ({ name: it.name, ...(it.description ? { description: it.description } : {}), ...(price(it) ? { price: price(it) } : {}), ...(it.image ? { image_url: it.image } : {}), ...src(it.provenance) })
  const out: Rec = {
    ...(biz('name') ? { name: biz('name').value } : {}),
    ...(biz('industry') ? { category: biz('industry').value } : {}),
    ...(biz('address') ? { address: biz('address').value } : {}),
    ...(biz('phone') ? { phone: { value: biz('phone').value } } : {}),
    ...(biz('email') ? { email: { value: biz('email').value } } : {}),
    ...(biz('description') ? { about_text: biz('description').value, about_source_url: src(biz('description')).source_url } : {}),
    ...((biz('tagline') || biz('description'))
      ? { brand: { ...(biz('tagline') ? { slogan: biz('tagline').value } : {}), ...(biz('description') ? { messaging: biz('description').value } : {}) } }
      : {}),
    products: list(p.products).filter(approved).map(prod),
    services: list(p.services).filter(approved).map(prod),
    offers: list(p.offers).filter(approved).map((o) => ({ text: o.name, ...(o.endsAt ? { valid_until: o.endsAt } : {}), ...src(o.provenance) })),
    // A quote leaves only when approved AND permitted (and, for a review platform, the platform's and the reviewer's permission too).
    testimonials: list(p.testimonials).filter((t) => approved(t) && t.permission === 'granted' && (!t.platform || t.platformPermission === 'granted')).map((t) => ({
      text: t.quote, ...(t.by ? { author: t.by } : {}), ...(t.authorRole ? { author_role: t.authorRole } : {}), ...(t.authorCompany ? { author_company: t.authorCompany } : {}),
      ...(t.rating ? { rating: t.rating.value, best_rating: t.rating.best } : {}), ...(t.date ? { date: t.date } : {}), ...(t.platform ? { platform: t.platform, published_by: 'third_party' } : {}), ...src(t.provenance),
    })),
    locations: list(p.locations).filter(approved).map((l) => ({
      location_id: l.id, name: l.name, ...(l.address ? { address: l.address } : {}), ...(l.phone ? { phone: l.phone } : {}), ...(l.city ? { city: l.city } : {}), ...(l.region ? { region: l.region } : {}),
      ...(l.postalCode ? { postal_code: l.postalCode } : {}), ...(l.country ? { country: l.country } : {}), ...(l.email ? { email: l.email } : {}), ...(l.hours ? { hours: l.hours } : {}),
      ...(l.mapUrl ? { map_url: l.mapUrl } : {}), ...(l.pageUrl ? { page_url: l.pageUrl } : {}), ...(l.timezone ? { timezone: l.timezone } : {}), ...(l.geo ? { latitude: l.geo.lat, longitude: l.geo.lng } : {}), ...src(l.provenance),
    })),
    videos: [...new Set([
      ...list(p.assets).filter((a) => approved(a) && a.type === 'video' && ['owned', 'licensed'].includes(a.rights)).map((a) => a.url),
      ...list(p.videos).filter((v) => approved(v) && ['owned', 'licensed'].includes(v.rights)).map((v) => v.url),
    ])].slice(0, MAX_LIST),
    // Facts the website reader found: only the ones the owner ticked, each with the page it came from.
    ...(list(p.sellingPoints).some(approved) ? { selling_points: list(p.sellingPoints).filter(approved).map((x) => ({ text: x.text, kind: x.kind || 'other', ...src(x.provenance) })) } : {}),
    ...(list(p.ctas).some(approved) ? { ctas: list(p.ctas).filter(approved).map((x) => ({ url: x.url, text: x.text || '', intent: x.intent || 'other', ...src(x.provenance) })) } : {}),
    ...(Object.keys(approvedSocial(p)).length ? { social_profiles: approvedSocial(p) } : {}),
  }

  // Pictures and brand ride in the extension. Approval, rights and permission are kept so nothing is lost for the
  // owner, but the way back in (beamToVideoPages) never treats them as a decision.
  const logo = list(p.assets).find((a) => a.id === p.brand?.logoId && !a.rejected)
  const kept = [...list(p.assets).filter((a) => !a.rejected), ...list(p.assets).filter((a) => a.rejected)].slice(0, MAX_ASSETS)
  out.video_pages = {
    v: BRIDGE_VERSION, revision: p.revision, discoveredAt: p.discoveredAt,
    assets: kept.map((a) => ({
      id: a.id, url: a.url, ...(a.rejected ? {} : { previewUrl: a.previewUrl, alt: a.alt, sourcePage: a.sourcePage }), category: a.category, isSiteLogo: a.isSiteLogo === true,
      rights: a.rights, approved: approved(a), rejected: a.rejected === true, sourceUrl: safeUrl(a.provenance?.sourceUrl) || site.url, method: a.provenance?.method, confidence: a.provenance?.confidence,
    })),
    brand: { colors: p.brand?.colors || [], fonts: p.brand?.fonts || [], logoUrl: logo?.url || '', tone: typeof p.brand?.tone === 'string' ? p.brand.tone : p.brand?.tone?.tone || null },
    approvedFields: [...ok],
    updatedAt: opts.now ?? new Date().toISOString(),
    shared: buildSharedPayload(p, { now: opts.now }),
    approvedItems: ['products', 'services', 'offers', 'locations', 'sellingPoints', 'ctas'].flatMap((c) => list(p[c]).filter(approved).map((i) => i.id)).slice(0, 200),
  }
  // Nothing the owner approved changed since the last hand-off: keep that hand-off's time, so saving twice is a no-op (and is never a "newer" write).
  const was: any = (opts.existing as any)?.video_pages
  const stamp = (x: any) => JSON.stringify({ ...x, updatedAt: 0, shared: x?.shared ? { ...x.shared, updatedAt: 0 } : null })
  if (was?.updatedAt && stamp(was) === stamp(out.video_pages)) {
    (out.video_pages as any).updatedAt = was.updatedAt
    if ((out.video_pages as any).shared && was.shared?.updatedAt) (out.video_pages as any).shared.updatedAt = was.shared.updatedAt
  }
  return mergeBeamProfiles(opts.existing ?? null, out as BeamBusinessProfile)
}

// ---------------------------------------------------------------------------------------------------------------
// merge (a hand-off onto a client that already has a profile)

const keyOf = (kind: string, it: Rec): string => {
  const l = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '')
  if (kind === 'locations') return l(it.location_id) || l(it.address)
  if (kind === 'offers' || kind === 'testimonials' || kind === 'selling_points') return l(it.text)
  if (kind === 'ctas') return l(it.url)
  return l(it.name)
}

/**
 * `next` (the owner's fresh hand-off) over `existing`: lists are unioned by content key with the existing entry kept
 * when both have it; scalar fields take `next` when it has a value. What only `existing` knows (calls to action,
 * selling points, social links, opening hours) is kept. Idempotent: merge(merge(a, b), b) equals merge(a, b).
 */
export function mergeBeamProfiles(existing: BeamBusinessProfile | null | undefined, next: BeamBusinessProfile | null | undefined): BeamBusinessProfile | null {
  if (!next && !existing) return null
  if (!existing) return next ?? null
  if (!next) return existing
  const a = existing as Rec; const b = next as Rec
  const out: Rec = { ...a }
  for (const k of ['name', 'category', 'address', 'about_text', 'about_source_url']) if (b[k]) out[k] = b[k]
  for (const k of ['phone', 'email']) if (rec(b[k]).value) out[k] = b[k]
  if (b.brand) out.brand = { ...rec(a.brand), ...rec(b.brand) }
  if (b.social_profiles) out.social_profiles = { ...rec(a.social_profiles), ...rec(b.social_profiles) }
  for (const k of ['products', 'services', 'offers', 'testimonials', 'locations', 'selling_points', 'ctas'] as const) {
    const have = list(a[k]); const seen = new Set(have.map((it) => keyOf(k, rec(it))))
    const add = list(b[k]).filter((it) => { const key = keyOf(k, rec(it)); return key && !seen.has(key) && seen.add(key) })
    if (have.length || add.length) out[k] = [...have, ...add].slice(0, MAX_LIST)
  }
  const vids = [...new Set([...list(a.videos), ...list(b.videos)])].slice(0, MAX_LIST)
  if (vids.length) out.videos = vids
  if (b.video_pages) out.video_pages = b.video_pages
  return out as BeamBusinessProfile
}

// ---------------------------------------------------------------------------------------------------------------
// brand

export interface BridgeBrandKit { version: 1; name: string; website: string; colors: string[]; fonts: string[]; logoUrl: string; tagline: string; tone: string | null; sourceProfileRevision: number }

/** The brand a Personalization profile carries (name, tagline, and the colours/fonts/logo a Video Pages hand-off added). */
export function brandKitFromBeam(beamIn: unknown, opts: { website: string }): BridgeBrandKit | null {
  const site = normalizeWebsite(opts?.website || '')
  const beam = rec(beamIn)
  if (!site.ok || !Object.keys(beam).length) return null
  const ext = rec(beam.video_pages); const bx = rec(ext.brand)
  return {
    version: 1, name: str(beam.name, 120), website: site.url,
    colors: list(bx.colors).map((c) => cleanHex(c)).filter(Boolean).slice(0, PROFILE_LIMITS.colors),
    fonts: list(bx.fonts).map((f) => str(f, 60)).filter(Boolean).slice(0, 2),
    logoUrl: safeUrl(bx.logoUrl), tagline: str(rec(beam.brand).slogan || rec(beam.brand).headline, 160),
    tone: typeof bx.tone === 'string' ? str(bx.tone, 40) || null : null, sourceProfileRevision: 0,
  }
}

export { RIGHTS as BRIDGE_RIGHTS }
