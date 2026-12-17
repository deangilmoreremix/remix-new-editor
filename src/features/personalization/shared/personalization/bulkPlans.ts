/**
 * One plan per business, from one approved source video. For each business that was read in a bulk run, the
 * same plan engine the single-business panel uses proposes a headline, call to action, offer and contact line
 * from that business's own saved profile and nothing else, so a profile never borrows another business's facts.
 *
 * Preparation only: nothing is applied, no video is rendered, no paid generation starts. Photos are proposed from
 * the photos that business's own profile names (its logo, each product's and service's own picture); the person still
 * approves them when the business is opened.
 */
import type { BeamBusinessProfile } from './beamProfileContent'
import { bulkReadiness, type BulkReadiness } from './bulkDiscovery'
import { STATUS_LABEL, type BusinessPrep } from './bulkPrep'
import { recommendFonts } from './fontRecommend'
import { recommendTemplates, templateSignal, type TemplateCandidate } from './guided/templateMatch'
import { buildPlan, catalogChoices, siteTypography, type PlanItem } from './personalizationPlan'
import { discoveredVariables, voiceoverVariables } from './profileSuggestions'
import { recommendVideo, type VideoRecommendation } from './discoveredVideos'
import type { VideoRole } from './roleSuggestions'
import type { DiscoveredAsset } from './types'

export interface BusinessPlanSummary {
  name: string
  website: string
  readiness: BulkReadiness
  headline?: string
  support?: string
  cta?: string
  offer?: string
  phone?: string
  product?: string
  service?: string
  /** Products whose own page or listing gave a photo. */
  productsWithPhoto: number
  /** Photos chosen for this business from its own profile only: a logo, one photo per proposed product scene, one for the service. Each keeps its source page. */
  picks: PhotoPick[]
  /** What stops this business being ready, in plain words. Empty when nothing is missing. */
  problems: string[]
  /** What a landing page for this business could start with. Nothing is created here. Quotes and hours are held back until someone confirms each one. */
  landingPage: LandingPagePrep
  sources: string[]
  /** Photo choices from this business's own saved photo references, with their status. Absent for a profile saved before photos were kept. */
  prep?: BusinessPrep
  /** Colors, closest embedded fonts and tone read from this business's own site. Only what was found; nothing is applied until the business is approved and opened. */
  brand: BusinessBrandPrep
  /** The spoken variables this business's own profile supports, each with its source. Prepared text only: no speech is generated and no credits are used. */
  speech: SpeechVariable[]
  /** Up to three videos from the existing library that suit this kind of business. Empty when nothing in the library is made for it, or when no library was given. */
  videos: VideoSuggestion[]
  /** The featured item's published price, where its call to action goes, and its own listed benefits: this business only, never another's. */
  price?: string
  link?: string
  benefits: string[]
  /** This business's own published footage for the featured item (metadata only, nothing downloaded), or why there is none. */
  footage: VideoRecommendation
}

/** One video the library suggests for this business, with the plain-words reason. Suggested only: nothing is chosen for the customer. */
export interface VideoSuggestion { id: string; title: string; level: string; reason: string; missing: string[] }

export interface BusinessBrandPrep {
  colors: string[]
  /** Nearest embedded font for headings and for text, with the discovered family when it differs ("Closest to Gotham"). */
  headingFont?: string
  bodyFont?: string
  /** The weight and style the site states for each, as they will be drawn ("700", "700 italic"); a weight or style the embedded font lacks is said so. Absent when the site states none. */
  headingLook?: string
  bodyLook?: string
  /** Inferred from the wording of the site, not stated by the business. */
  tone?: string
}

export interface SpeechVariable { key: string; label: string; value: string; sourceUrl?: string }

export interface LandingPagePrep {
  /** Enough published detail to start a draft page: a headline or offer, and a way to contact them. */
  ready: boolean
  includes: string[]
  /** Published but not used until a person confirms it: customer quotes (permission) and opening hours (still current). */
  heldBack: string[]
}

export interface PhotoPick { role: 'logo' | 'product' | 'service'; label: string; url: string; sourceUrl: string }

const https = (u: unknown): string | undefined => (typeof u === 'string' && /^https:\/\//i.test(u.trim()) ? u.trim() : undefined)
const photoOf = (p: { image_url?: string | null; image_urls?: string[] | null }): string | undefined => https(p.image_url) ?? (p.image_urls ?? []).map(https).find(Boolean)

/** Picks use only photos this business's own profile names. They are proposals: the person still approves them. */
function choosePhotos(profile: BeamBusinessProfile | null | undefined, products: ReadonlyArray<ProfileProductLike>, service: ProfileProductLike | undefined): PhotoPick[] {
  const picks: PhotoPick[] = []
  const logo = (profile?.brand?.logo_variants ?? []).map(https).find(Boolean)
  if (logo) picks.push({ role: 'logo', label: 'Logo', url: logo, sourceUrl: profile?.about_source_url || logo })
  for (const p of products.slice(0, 3)) {
    const url = photoOf(p)
    if (url) picks.push({ role: 'product', label: p.name, url, sourceUrl: p.source_url })
  }
  if (service) {
    const url = photoOf(service)
    if (url) picks.push({ role: 'service', label: service.name, url, sourceUrl: service.source_url })
  }
  return picks
}
type ProfileProductLike = NonNullable<BeamBusinessProfile['products']>[number]

function findProblems(profile: BeamBusinessProfile | null | undefined, picks: readonly PhotoPick[], plan: { cta?: string; headline?: string }, wantsProduct: boolean, prep?: BusinessPrep): string[] {
  const out: string[] = []
  if (!picks.some((p) => p.role === 'logo')) out.push('No logo found')
  // With a strategy chosen, only the product the strategy features is wanted; without one, any product with a photo is.
  const productNeeded = prep ? prep.slots.some((s) => s.key === 'product-1' && s.required) : wantsProduct
  if (productNeeded && !picks.some((p) => p.role === 'product')) out.push('No product photo found')
  if (prep?.slots.some((s) => s.key === 'service' && s.required && !s.pick)) out.push('No service photo found')
  if (!plan.headline) out.push('No headline found')
  if (!plan.cta) out.push('No call to action found')
  if (!profile?.phone?.value && !(profile?.ctas ?? []).length) out.push('No contact found')
  return out
}

/** Campaign-level exception list: only businesses with something missing, with what to fix first. */
export function campaignExceptions(plans: readonly BusinessPlanSummary[]): Array<{ name: string; website: string; problems: string[] }> {
  return plans.filter((p) => p.problems.length > 0).map((p) => ({ name: p.name, website: p.website, problems: p.problems }))
}

function prepareLandingPage(profile: BeamBusinessProfile | null | undefined, plan: { offer?: string; phone?: string }, picks: readonly PhotoPick[]): LandingPagePrep {
  // Only what the site published counts. Template headlines and call-to-action text are not facts about the business.
  const hasProducts = (profile?.products ?? []).length > 0
  const hasServices = (profile?.services ?? []).length > 0
  const hasCtas = (profile?.ctas ?? []).length > 0
  const includes = [plan.offer && 'offer', hasProducts && 'products', hasServices && 'services', hasCtas && 'call to action', plan.phone && 'phone', picks.some((p) => p.role === 'logo') && 'logo'].filter(Boolean) as string[]
  const heldBack = [(profile?.testimonials ?? []).length > 0 && 'customer quotes (need permission)', (profile?.opening_hours ?? []).length > 0 && 'opening hours (need to be confirmed current)'].filter(Boolean) as string[]
  return { ready: Boolean(plan.offer || hasProducts || hasServices) && Boolean(plan.phone || hasCtas), includes, heldBack }
}

const text = (items: readonly PlanItem[], id: string): PlanItem | undefined => items.find((i) => i.id === id && i.proposed)

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const SPEECH_LABELS: Record<string, string> = { business_name: 'Business name', service: 'Product or service', location: 'Location', offer: 'Offer', phone: 'Phone', call_to_action: 'Call to action' }

/** Brand details for review. Colors keep the site's own order (primary, accent, then the rest); fonts are the nearest embedded ones. */
function prepareBrand(profile: BeamBusinessProfile | null | undefined): BusinessBrandPrep {
  const b = profile?.brand
  const colors = [b?.primary_color, b?.accent_color, ...(b?.palette ?? [])].filter((c): c is string => typeof c === 'string' && HEX.test(c.trim())).map((c) => c.trim()).filter((c, i, all) => all.findIndex((x) => x.toLowerCase() === c.toLowerCase()) === i).slice(0, 6)
  const fonts = (b?.typography ?? '').trim()
  const rec = fonts || b?.heading_font || b?.body_font ? recommendFonts(fonts, { heading: b?.heading_font, body: b?.body_font }) : null
  const describe = (r: { nearest: string; exact: boolean; found: string } | null | undefined): string | undefined => (r?.nearest ? `${r.nearest}${r.exact || !r.found ? '' : ` (closest to ${r.found})`}` : undefined)
  const tone = (b?.tone_of_voice ?? b?.personality ?? '').trim()
  const look = (nearest: string | undefined, weight: unknown, style: unknown, role: string): string | undefined => {
    if (!nearest) return undefined
    const t = siteTypography(nearest, weight, style, role)
    const shown = [t.weight, t.style === 'italic' ? 'italic' : ''].filter(Boolean).join(' ')
    return shown || t.notes.length ? [shown, ...t.notes.map((n) => `(${n})`)].filter(Boolean).join(' ') : undefined
  }
  const headingLook = look(rec?.heading?.nearest, b?.heading_weight, b?.heading_style, 'Headings')
  const bodyLook = look(rec?.body?.nearest, b?.body_weight, b?.body_style, 'Text')
  return {
    colors, ...(describe(rec?.heading) ? { headingFont: describe(rec?.heading) } : {}), ...(describe(rec?.body) ? { bodyFont: describe(rec?.body) } : {}),
    ...(headingLook ? { headingLook } : {}), ...(bodyLook ? { bodyLook } : {}), ...(tone ? { tone } : {}),
  }
}

/** The same variables the existing spoken-personalization controls read, filled from this business only. */
function prepareSpeech(profile: BeamBusinessProfile | null | undefined, name: string, now: Date, productService?: string): SpeechVariable[] {
  const vars = voiceoverVariables(profile, { businessName: name, productService }, now)
  return Object.entries(vars).flatMap(([key, v]) => (v?.value ? [{ key, label: SPEECH_LABELS[key] ?? key, value: v.value, ...(v.sourceUrl ? { sourceUrl: v.sourceUrl } : {}) }] : []))
}

/**
 * Last in the footage order (own demonstration, promotional, facility, other published footage): when the business published nothing importable, the
 * campaign's own source video is kept as it is. Said as such, never as footage found on the business's site. Without a source video the plan still says "missing".
 */
function withSourceFallback(rec: VideoRecommendation, sourceVideo?: { title?: string }): VideoRecommendation {
  if (rec.status !== 'missing' || !sourceVideo) return rec
  const name = sourceVideo.title?.trim() ? ` “${sourceVideo.title.trim()}”` : ''
  return { status: 'source', video: null, reason: `${rec.reason} The campaign’s source video${name} is used as it is.` }
}

/** The featured item's own price, destination, benefits and footage, read from this business's profile only. */
function featuredFacts(profile: BeamBusinessProfile | null | undefined, featured: string | undefined, name: string, now: Date, sourceVideo?: { title?: string }): { price?: string; link?: string; benefits: string[]; footage: VideoRecommendation } {
  const vars = discoveredVariables(profile, { businessName: name, productService: featured }, now)
  const item = featured ? [...(profile?.products ?? []), ...(profile?.services ?? [])].find((i) => (i.name ?? '').trim().toLowerCase() === featured.trim().toLowerCase()) : undefined
  const price = featured ? vars.price : undefined
  return {
    ...(price ? { price } : {}), ...(vars.bookingUrl ? { link: vars.bookingUrl } : {}),
    benefits: (item?.benefits ?? []).filter((b): b is string => typeof b === 'string' && b.trim().length > 0).slice(0, 2),
    footage: withSourceFallback(recommendVideo(profile, featured), sourceVideo),
  }
}

export function summarizeBusinessPlan(
  target: { name: string; website: string },
  profile: BeamBusinessProfile | null | undefined,
  roles: readonly VideoRole[],
  now: Date = new Date(),
  prep?: BusinessPrep,
  /** The demo library to suggest videos from, and this business's own pictures (for what each suggested video would still lack). */
  library?: { candidates: readonly TemplateCandidate[]; assets?: readonly DiscoveredAsset[]; /** The video this campaign personalizes; kept as the footage when a business published none of its own. */ sourceVideo?: { title?: string } },
): BusinessPlanSummary {
  const { products, services } = catalogChoices(profile)
  // With a strategy the copy follows the same choice as the photos: a product for "best product" and "offer", the first service for "selected service", neither for "general".
  // Without one (no photo preparation yet) the first product wins, else the first service.
  const strategy = prep?.strategy
  const product = strategy === undefined || strategy === 'best_product' || strategy === 'offer' ? products[0]?.name : undefined
  const service = strategy === undefined ? (!product ? services[0]?.name : undefined) : strategy === 'selected_service' ? services[0]?.name : undefined
  const items = buildPlan({
    assets: [], profile, client: { businessName: target.name }, roles,
    slots: { product: product ? Math.max(1, Math.min(3, products.length)) : 0, service: service ? 1 : 0 }, placed: {}, showEndCard: false,
    selection: { products: product ? [product] : [], services: service ? [service] : [] }, now,
  })
  const pick = (id: string) => text(items, id)
  const used = [pick('text.headline'), pick('text.support'), pick('cta.text'), pick('text.offer'), pick('cta.phone')].filter(Boolean) as PlanItem[]
  // With photo references the photos come from the classified, ranked ones; without them, only what the profile itself names.
  const picks = prep && prep.photosFound > 0 ? picksFromPrep(prep) : choosePhotos(profile, product ? products : [], service ? services[0] : undefined)
  const plan = { headline: pick('text.headline')?.proposed, cta: pick('cta.text')?.proposed }
  const landingPage = prepareLandingPage(profile, { offer: pick('text.offer')?.proposed, phone: pick('cta.phone')?.proposed }, picks)
  return {
    picks, landingPage, problems: findProblems(profile, picks, plan, products.length > 0, prep),
    name: target.name, website: target.website, readiness: bulkReadiness(profile),
    headline: pick('text.headline')?.proposed, support: pick('text.support')?.proposed,
    cta: pick('cta.text')?.proposed, offer: pick('text.offer')?.proposed, phone: pick('cta.phone')?.proposed,
    product, service, productsWithPhoto: products.filter((p) => p.image_url).length,
    sources: [...new Set(used.map((i) => i.sourceUrl).filter(Boolean) as string[])],
    brand: prepareBrand(profile), speech: prepareSpeech(profile, target.name, now, product ?? service),
    ...featuredFacts(profile, product ?? service, target.name, now, library?.sourceVideo),
    videos: library ? suggestVideos(target.name, profile, library) : [],
    ...(prep ? { prep } : {}),
  }
}

/**
 * The videos the library suggests for this business: the same matcher the Your Video step uses, run on this business's own profile only. Three at
 * most. A business the library has nothing for gets none, rather than an unrelated clip.
 */
export function suggestVideos(name: string, profile: BeamBusinessProfile | null | undefined, library: { candidates: readonly TemplateCandidate[]; assets?: readonly DiscoveredAsset[] }, limit = 3): VideoSuggestion[] {
  if (!profile) return []
  const signal = templateSignal({ client: { businessName: name, industry: profile.category ?? undefined }, profile, assets: library.assets ? [...library.assets] : undefined })
  return recommendTemplates(library.candidates, signal, limit).map((m) => ({ id: m.id, title: m.demo.title, level: m.level, reason: m.reasons[0] ?? '', missing: m.missing }))
}

/** The chosen logo, product and service photos as the simple pick list the rest of the panel and the CSV use. */
function picksFromPrep(prep: BusinessPrep): PhotoPick[] {
  const out: PhotoPick[] = []
  for (const slot of prep.slots) {
    if (!slot.pick) continue
    const role = slot.key === 'logo' ? 'logo' : slot.key === 'service' ? 'service' : slot.key.startsWith('product') ? 'product' : null
    if (role) out.push({ role, label: slot.pick.label, url: slot.pick.url, sourceUrl: slot.pick.sourcePage })
  }
  return out
}

/**
 * One CSV cell. These cells hold text taken from websites (business names, headlines, offers, product names), so a value that starts with
 * = + - @ (or a tab or carriage return) would run as a formula when the file is opened in Excel or Sheets. It is prefixed with a quote so it
 * opens as plain text; then quoted per RFC 4180 when it holds a comma, quote or line break.
 */
const cell = (v: unknown): string => {
  let s = String(v ?? '')
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function plansToCsv(plans: readonly BusinessPlanSummary[]): string {
  const head = ['business', 'website', 'status', 'strategy', 'details_found', 'headline', 'supporting_line', 'call_to_action', 'offer', 'phone', 'product', 'service', 'products_with_photo', 'logo', 'product_photos', 'service_photo', 'background_photo', 'opening_photo', 'closing_photo', 'brand_colors', 'heading_font', 'body_font', 'tone', 'spoken_variables', 'suggested_videos', 'price', 'link', 'benefits', 'footage', 'problems', 'landing_page', 'sources']
  const photo = (p: BusinessPlanSummary, key: string) => p.prep?.slots.find((s) => s.key === key)?.pick?.url
  const rows = plans.map((p) => [p.name, p.website, p.prep ? STATUS_LABEL[p.prep.status] : '', p.prep?.strategy ?? '', `${p.readiness.found}/${p.readiness.of}`, p.headline, p.support, p.cta, p.offer, p.phone, p.product, p.service, p.productsWithPhoto, p.picks.find((x) => x.role === 'logo')?.url, ['product-1', 'product-2', 'product-3'].map((k) => photo(p, k)).filter(Boolean).join(' '), photo(p, 'service'), photo(p, 'background'), photo(p, 'opening'), photo(p, 'closing'), p.brand.colors.join(' '), p.brand.headingFont, p.brand.bodyFont, p.brand.tone, p.speech.map((v) => `${v.label}: ${v.value}`).join('; '), p.videos.map((v) => v.title).join(' | '), p.price, p.link, p.benefits.join(' | '), p.footage.status === 'missing' || p.footage.status === 'source' ? `${p.footage.status === 'missing' ? 'none' : 'source video'}: ${p.footage.reason}` : `${p.footage.status}: ${p.footage.video?.url}`, p.problems.join('; '), p.landingPage.ready ? `ready: ${p.landingPage.includes.join(', ')}` : 'not enough yet', p.sources.join(' ')].map(cell).join(','))
  return [head.join(','), ...rows].join('\r\n') + '\r\n'
}
