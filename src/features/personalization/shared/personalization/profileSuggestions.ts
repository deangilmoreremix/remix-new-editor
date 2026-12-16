/**
 * Deterministic, credit-free suggestions built from discovered assets and the
 * reviewed business profile. Pure: same input, same output. Nothing here applies
 * anything — the UI shows suggestions and the user accepts them one by one.
 *
 * Honesty rules:
 *  - `extracted` text is the business's own wording with its source page.
 *  - `composed` text is assembled by a template from extracted facts and is
 *    labelled as such. Missing facts produce no suggestion (never a placeholder).
 *  - People are never recommended for a slot (likeness needs explicit consent).
 *  - Discovered assets carry no pixel size here, so aspect ratio is NOT scored.
 */
import { toneContent, type ToneId } from './brandTone'
import { assessFit, slotNeed, type AssetFit, type SlotKind } from './assetFit'
import { scoreLogoCandidate } from './logoScoring'
import type { BeamBusinessProfile, ProfileCta } from './beamProfileContent'
import { isExpired } from './beamProfileContent'
import type { AssignedSection, DiscoveredAsset } from './types'

export type SuggestedSection = Exclude<AssignedSection, null | 'person'>

export interface AssetRecommendation {
  assetId: string
  section: SuggestedSection
  score: number
  /** Plain-language reasons, each from a fact on the asset record. */
  reasons: string[]
  /** How well the photo's shape and size suit the place it is recommended for (from the size the website declared). */
  fit?: AssetFit
}

const norm = (v: string | undefined | null): string => (v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const BACKGROUND_CATEGORIES = new Set(['storefront', 'office', 'completed_work', 'branded_vehicle'])

/** Best candidates per video slot. `wanted` limits slots; `perSection` caps how many are suggested. */
export function recommendAssets(
  assets: readonly DiscoveredAsset[],
  context: { productService?: string; sections?: readonly SuggestedSection[]; perSection?: number; /** The video's width / height, so frame photos are judged against its shape. Defaults to 16:9. */ videoAspect?: number } = {},
): AssetRecommendation[] {
  const usable = assets.filter((a) => !a.rejected && !a.similarTo && a.previewUrl && a.category !== 'person' && a.category !== 'irrelevant')
  const wanted = new Set<SuggestedSection>(context.sections ?? ['logo', 'products', 'brand', 'firstFrame', 'lastFrame', 'ctaGraphic'])
  const perSection = context.perSection ?? 3
  const named = (context.productService ?? '').split(',').map(norm).filter(Boolean)
  const out: AssetRecommendation[] = []

  const base = (a: DiscoveredAsset) => (a.recommended ? 30 : 0) + (a.relevanceScore ?? 0) + (a.qualityScore ?? 0) + (a.confidence ?? 0)

  // Each place has its own needs: a frame fills the video, a product photo is roughly square, a logo or brand graphic can be any shape.
  const SLOT_OF: Record<SuggestedSection, SlotKind> = { logo: 'logo', products: 'product', brand: 'frame', firstFrame: 'frame', lastFrame: 'frame', ctaGraphic: 'graphic' }
  const push = (section: SuggestedSection, list: Array<{ a: DiscoveredAsset; score: number; reasons: string[] }>) => {
    if (!wanted.has(section)) return
    const need = slotNeed(SLOT_OF[section], context.videoAspect)
    const fitted = list.map((item) => { const fit = assessFit(item.a, need); return { ...item, fit, score: item.score + fit.score } })
    fitted.sort((x, y) => y.score - x.score || x.a.id.localeCompare(y.a.id))
    for (const { a, score, reasons, fit } of fitted.slice(0, perSection)) out.push({ assetId: a.id, section, score, reasons: fit.note ? [...reasons, fit.note] : reasons, fit })
  }

  push('logo', usable.filter((a) => a.category === 'logo').map((a) => ({
    a, score: scoreLogoCandidate(a),
    reasons: ['Looks like a logo', ...(a.hasTransparency ? ['Transparent background'] : []), ...(/\.svg(\?|$)/i.test(a.sourceUrl) ? ['Vector (SVG)'] : [])],
  })))

  const productish = usable.filter((a) => a.category === 'product' || a.category === 'service')
  push('products', productish.map((a) => {
    const reasons = [a.category === 'product' ? 'Product photo' : 'Service photo']
    let score = base(a)
    if (a.relatedName) {
      reasons.push(`Shown with “${a.relatedName}” on the website`)
      score += 20
      if (named.some((n) => n === norm(a.relatedName) || norm(a.relatedName).includes(n) || n.includes(norm(a.relatedName)))) {
        reasons.push('Matches a product or service you listed')
        score += 40
      }
    }
    if (a.hasTransparency) { reasons.push('Transparent background'); score += 5 }
    return { a, score, reasons }
  }))

  const scenic = usable.filter((a) => BACKGROUND_CATEGORIES.has(a.category))
  push('brand', scenic.map((a) => ({
    a, score: base(a),
    reasons: [a.category === 'storefront' ? 'Storefront photo' : a.category === 'office' ? 'Interior photo' : a.category === 'branded_vehicle' ? 'Branded vehicle' : 'Completed work'],
  })))
  // Opening / closing frames prefer scenic or brand imagery; the closing frame also accepts a logo.
  const frameSource = [...scenic, ...usable.filter((a) => a.category === 'brand')]
  push('firstFrame', frameSource.map((a) => ({ a, score: base(a), reasons: ['Suits an opening scene'] })))
  push('lastFrame', [...frameSource, ...usable.filter((a) => a.category === 'logo')].map((a) => ({
    a, score: base(a) + (a.category === 'logo' ? 10 : 0), reasons: [a.category === 'logo' ? 'Logo for the end screen' : 'Suits a closing scene'],
  })))
  push('ctaGraphic', usable.filter((a) => a.category === 'logo' || a.category === 'brand').map((a) => ({
    a, score: base(a), reasons: ['Brand graphic for the call to action'],
  })))
  return out
}

// ── Text suggestions ─────────────────────────────────────────────────────────

export interface TextSuggestion {
  text: string
  /** extracted = the business's own words; composed = our template around extracted facts. */
  origin: 'extracted' | 'composed'
  sourceUrl?: string
  field: 'headline' | 'callToAction' | 'offer'
}

const CTA_ORDER: ProfileCta['intent'][] = ['booking', 'purchase', 'quote', 'contact', 'other']
const PRODUCT_CTA_ORDER: ProfileCta['intent'][] = ['purchase', 'booking', 'quote', 'contact', 'other']

/** What the customer chose to feature: a product (a sale), a service (a booking), or nothing (the business as a whole). */
export function selectionKind(profile: BeamBusinessProfile | null | undefined, productService: string | undefined | null): 'product' | 'service' | null {
  const chosen = (productService ?? '').split(',').map((n) => norm(n)).filter(Boolean)
  if (!profile || chosen.length === 0) return null
  if ((profile.products ?? []).some((p) => chosen.includes(norm(p.name)))) return 'product'
  if ((profile.services ?? []).some((x) => chosen.includes(norm(x.name)))) return 'service'
  return null
}
/** A product being sold puts a purchase action first; a service or the business as a whole puts booking first. */
const ctaOrder = (kind: 'product' | 'service' | null) => (kind === 'product' ? PRODUCT_CTA_ORDER : CTA_ORDER)

export function suggestText(
  profile: BeamBusinessProfile | null | undefined,
  client: { businessName?: string; location?: string; productService?: string } = {},
  now: Date = new Date(),
): TextSuggestion[] {
  if (!profile) return []
  const out: TextSuggestion[] = []
  const name = (client.businessName || profile.name || '').trim()
  const srcOf = profile.about_source_url ?? undefined

  const slogan = profile.brand?.slogan?.trim()
  if (slogan) out.push({ text: slogan, origin: 'extracted', sourceUrl: srcOf, field: 'headline' })
  const headline = profile.brand?.headline?.trim()
  if (headline && headline !== slogan) out.push({ text: headline, origin: 'extracted', sourceUrl: srcOf, field: 'headline' })
  for (const p of (profile.selling_points ?? []).slice(0, 3)) out.push({ text: p.text, origin: 'extracted', sourceUrl: p.source_url, field: 'headline' })
  // What a product or service's own page lists as its benefits (the featured item's first), word for word, with that page as the source.
  const featured = (client.productService ?? '').split(',').map((n) => norm(n)).filter(Boolean)
  const items = [...(profile.products ?? []), ...(profile.services ?? [])]
  items.sort((a, b) => Number(featured.includes(norm(b.name))) - Number(featured.includes(norm(a.name))))
  let benefitCount = 0
  for (const it of items) {
    for (const b of (it.benefits ?? []).slice(0, 2)) {
      const text = (b ?? '').trim()
      if (!text || text.length > 90 || benefitCount >= 4) continue
      out.push({ text, origin: 'extracted', sourceUrl: it.item_url ?? it.source_url ?? srcOf, field: 'headline' }); benefitCount++
    }
  }

  const offers = (profile.offers ?? []).filter((o) => !isExpired(o.valid_until, now))
  for (const o of offers.slice(0, 3)) {
    out.push({ text: o.text, origin: 'extracted', sourceUrl: o.source_url, field: 'offer' })
    if (name) out.push({ text: `${name}: ${o.text}`, origin: 'composed', sourceUrl: o.source_url, field: 'headline' })
  }
  const order = ctaOrder(selectionKind(profile, client.productService))
  const ctas = [...(profile.ctas ?? [])].sort((a, b) => order.indexOf(a.intent) - order.indexOf(b.intent))
  for (const c of ctas.slice(0, 3)) out.push({ text: c.text, origin: 'extracted', sourceUrl: c.url, field: 'callToAction' })
  // De-duplicate by field + text, keeping the first (extracted before composed for equal text).
  const seen = new Set<string>()
  return out.filter((s) => { const k = `${s.field}|${s.text.toLowerCase()}`; if (seen.has(k)) return false; seen.add(k); return true })
}

// ── Voiceover variables and intro/outro data (items 21, 22) ──────────────────

export interface VariableValue { value: string; sourceUrl?: string }
export type VoiceVariables = Partial<Record<'business_name' | 'service' | 'location' | 'offer' | 'phone' | 'call_to_action', VariableValue>>

/** Only variables with a real value are returned, so a script can never print an empty token. */
export function voiceoverVariables(
  profile: BeamBusinessProfile | null | undefined,
  client: { businessName?: string; location?: string; productService?: string; phone?: string; offer?: string; callToAction?: string } = {},
  now: Date = new Date(),
): VoiceVariables {
  const v: VoiceVariables = {}
  const set = (k: keyof VoiceVariables, value: string | undefined | null, sourceUrl?: string) => { const t = (value ?? '').trim(); if (t) v[k] = { value: t, sourceUrl } }
  set('business_name', client.businessName || profile?.name)
  // The chosen product or service, with its own page as the source; with no choice, the first service (else product) the site lists.
  const chosenName = (client.productService ?? '').split(',')[0]?.trim()
  const chosenItem = chosenName ? [...(profile?.services ?? []), ...(profile?.products ?? [])].find((i) => norm(i.name) === norm(chosenName)) : undefined
  set('service', chosenName || profile?.services?.[0]?.name || profile?.products?.[0]?.name,
    chosenItem?.source_url ?? profile?.services?.[0]?.source_url ?? profile?.products?.[0]?.source_url)
  set('location', client.location || profile?.address)
  const offer = (profile?.offers ?? []).find((o) => !isExpired(o.valid_until, now))
  set('offer', client.offer || offer?.text, client.offer ? undefined : offer?.source_url)
  set('phone', client.phone || profile?.phone?.value)
  const order = ctaOrder(selectionKind(profile, client.productService))
  const cta = [...(profile?.ctas ?? [])].sort((a, b) => order.indexOf(a.intent) - order.indexOf(b.intent))[0]
  set('call_to_action', client.callToAction || cta?.text, client.callToAction ? undefined : cta?.url)
  return v
}

export interface IntroOutroData {
  logoAssetId?: string
  lines: string[]
  callToAction?: string
  hours?: string
}

export function introOutroData(
  assets: readonly DiscoveredAsset[],
  profile: BeamBusinessProfile | null | undefined,
  hoursLine?: string,
): IntroOutroData {
  const logo = recommendAssets(assets, { sections: ['logo'], perSection: 1 })[0]
  const lines = [profile?.phone?.value, profile?.email?.value, profile?.address].map((x) => (x ?? '').trim()).filter(Boolean)
  const cta = [...(profile?.ctas ?? [])].sort((a, b) => CTA_ORDER.indexOf(a.intent) - CTA_ORDER.indexOf(b.intent))[0]
  return { logoAssetId: logo?.assetId, lines, callToAction: cta?.text, hours: hoursLine || undefined }
}

/**
 * Name for an imported discovered image. A product or service photo keeps the name the website gave it
 * ("Faucet"), so the existing product/service overlay picker lists something recognisable instead of a
 * timestamp. Anything else keeps the previous naming.
 */
export function importedAssetName(
  item: Pick<DiscoveredAsset, 'relatedName'>,
  fallback: string,
): string {
  const name = (item.relatedName ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
  return name || fallback
}

/**
 * Variables the speech/translate/caption panels can use, taken from the discovered business profile.
 * Keys are the shared registry's own (serviceName, productName, offer, callToAction, bookingUrl). A value the
 * user has typed on the client always wins, so this only fills gaps, never overwrites. Expired offers are skipped.
 */
export function discoveredVariables(
  profile: BeamBusinessProfile | null | undefined,
  client: { productService?: string; offer?: string; callToAction?: string; businessName?: string; website?: string; location?: string; industry?: string; brandDescription?: string } = {},
  now: Date = new Date(),
  /** A tone a person chose. Only then are the opening and closing messages written, in that tone, from facts the site published. */
  tone?: ToneId | null,
): Record<string, string> {
  if (!profile) return {}
  const out: Record<string, string> = {}
  const put = (k: string, v: string | null | undefined) => { const t = (v ?? '').trim(); if (t) out[k] = t }
  // The item the customer chose to feature ("Feature in video" fills productService) steers the spoken facts; with no
  // choice the first one the site lists is used, as before. Only what the page published is ever read.
  const chosen = (client.productService ?? '').split(',').map((n) => norm(n)).filter(Boolean)
  const pick = <T extends { name?: string | null }>(list: readonly T[] | null | undefined): T | undefined => (list ?? []).find((i) => chosen.includes(norm(i.name))) ?? (list ?? [])[0]
  const svc = pick(profile.services)
  const prod = pick(profile.products)
  const useProduct = chosen.length > 0 && !!(profile.products ?? []).find((i) => chosen.includes(norm(i.name)))
  const useService = chosen.length > 0 && !!(profile.services ?? []).find((i) => chosen.includes(norm(i.name)))
  const item = useProduct ? prod : useService ? svc : undefined
  // A video that features a product must not carry the site's first service as if it were being sold too.
  if (!useProduct) put('serviceName', svc?.name)
  put('location', profile.locations?.[0]?.city || profile.locations?.[0]?.name)
  if (!(client.productService ?? '').trim()) put('productName', prod?.name)
  if (!(client.offer ?? '').trim()) put('offer', (profile.offers ?? []).find((o) => !isExpired(o.valid_until, now))?.text)
  const kind = useProduct ? 'product' : useService ? 'service' : null
  const order = ctaOrder(kind)
  const ctas = [...(profile.ctas ?? [])].sort((a, b) => order.indexOf(a.intent) - order.indexOf(b.intent))
  if (!(client.callToAction ?? '').trim()) put('callToAction', ctas[0]?.text)
  const https = (u: string | null | undefined) => (u && /^https:\/\//i.test(u) ? u : undefined)
  const siteLink = (intent: ProfileCta['intent']) => https(ctas.find((c) => c.intent === intent && /^https:\/\//i.test(c.url))?.url)
  // Where the call to action goes follows what is being featured: a chosen product's own purchase link, then the site's purchase link;
  // a chosen service's own booking link, then the site's booking link; the business as a whole uses its booking link. The business-wide
  // booking link is only a last resort for a product that published no purchase destination, never ahead of it.
  const own = kind === 'product' ? https((item as { purchase_url?: string | null })?.purchase_url) : kind === 'service' ? https((item as { booking_url?: string | null })?.booking_url) : undefined
  put('bookingUrl', own ?? (kind === 'product' ? siteLink('purchase') ?? siteLink('booking') : siteLink('booking')))
  put('slogan', profile.brand?.slogan)
  const liveOffer = (profile.offers ?? []).find((o) => !isExpired(o.valid_until, now))
  put('discount', liveOffer?.discount)
  put('price', item ? item.price : (prod?.price ?? svc?.price))
  if (!(client.industry ?? '').trim()) put('industry', profile.category)
  if (!(client.brandDescription ?? '').trim()) put('brandDescription', profile.about_text)
  if (tone) {
    const item = (client.productService ?? '').split(',')[0]?.trim() || profile.services?.[0]?.name || profile.products?.[0]?.name || ''
    const tc = toneContent(tone, { business: client.businessName || profile.name || '', item: item || undefined, offer: client.offer || out.offer, website: client.website, location: client.location })
    put('openingMessage', tc.intro[0])
    put('closingMessage', tc.closing[0])
  }
  return out
}

/** What the website publishes that should steer which design is suggested. A published offer counts only while it is current. */
export function publishedSignals(profile: BeamBusinessProfile | null | undefined, now: Date = new Date()): { offer: boolean; event: boolean; products: boolean } {
  return {
    offer: (profile?.offers ?? []).some((o) => !isExpired(o.valid_until, now)),
    event: (profile?.events ?? []).some((e) => !isExpired(e.end_date ?? e.start_date, now)),
    products: (profile?.products ?? []).length > 0,
  }
}
