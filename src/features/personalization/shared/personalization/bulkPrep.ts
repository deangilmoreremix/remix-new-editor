/**
 * Per-business photo preparation for a bulk run.
 *
 * For one business, from ITS OWN saved photo references only, choose a photo for each slot a personalized video has
 * (logo, up to three product scenes, a service, a background, an opening and a closing frame), keep alternatives so a
 * person can swap one, say how sure each choice is, and say whether the business is ready to review. It reuses the
 * same ranking the single-business panel uses (`recommendAssets`) and adds only what a bulk run needs on top: shape
 * and size fit, no photo used twice, and a signature so an approval cannot silently outlive a changed plan.
 *
 * Preparation only. Nothing is applied, no video is made, no AI credit is used. People are never chosen: presenter
 * candidates are listed for a person to look at, and a video with a presenter always asks for approval.
 */
import type { BeamBusinessProfile } from './beamProfileContent'
import { catalogChoices } from './personalizationPlan'
import { recommendAssets, type AssetRecommendation } from './profileSuggestions'
import type { VideoRole } from './roleSuggestions'
import { assetsFromRefs, hostOf, type SavedAssetRef } from './savedProfile'
import type { DiscoveredAsset } from './types'

export type CampaignStrategy = 'best_product' | 'selected_service' | 'general' | 'offer'

export const STRATEGIES: ReadonlyArray<{ id: CampaignStrategy; label: string; help: string }> = [
  { id: 'best_product', label: 'Feature the most relevant product', help: 'Each business’s own featured product, with its own photo.' },
  { id: 'selected_service', label: 'Feature its first service', help: 'Each business’s own first service, with its own photo.' },
  { id: 'offer', label: 'Promote a published offer', help: 'The offer the website published, if it is still valid, with a product photo when there is one.' },
  { id: 'general', label: 'Promote the business generally', help: 'Logo, background and frames only. No product or service is featured.' },
]

/** The names a business can be in while a campaign prepares it. Only the reachable ones are ever assigned. */
export type PrepStatus =
  | 'awaiting_discovery' | 'discovering' | 'discovery_complete' | 'preparing' | 'recommendations_available'
  | 'ready_for_review' | 'missing_assets' | 'needs_approval' | 'approved' | 'failed' | 'cancelled'

export const STATUS_LABEL: Record<PrepStatus, string> = {
  awaiting_discovery: 'Awaiting discovery', discovering: 'Discovering', discovery_complete: 'Discovery complete', preparing: 'Preparing personalization',
  recommendations_available: 'Recommendations available', ready_for_review: 'Ready for review', missing_assets: 'Missing required assets',
  needs_approval: 'Requires manual approval', approved: 'Approved', failed: 'Failed', cancelled: 'Cancelled',
}

export type Confidence = 'high' | 'medium' | 'low'
export type SlotKey = 'logo' | 'product-1' | 'product-2' | 'product-3' | 'service' | 'background' | 'opening' | 'closing'

/** One photo, with where it came from. `refId` is the stable reference id (not prefixed by the business). */
export interface PhotoView { refId: string; url: string; sourcePage: string; label: string; reasons: string[]; category: string }

export interface SlotChoice {
  key: SlotKey
  label: string
  /** The video cannot be prepared without it. */
  required: boolean
  pick: PhotoView | null
  alternatives: PhotoView[]
  confidence: Confidence | null
  /** A person chose this, not the ranking. */
  fromReview: boolean
  note?: string
}

/** What a person decided for one business. Kept in the browser; a rerun never overwrites it. */
export interface BusinessReview {
  approvedSig?: string
  approvedAt?: string
  /** slot → the photo the person chose, or null for "use none". Stored whole so it survives a rerun that no longer finds it. */
  overrides?: Partial<Record<SlotKey, PhotoView | null>>
}

export interface BusinessPrep {
  host: string
  strategy: CampaignStrategy
  slots: SlotChoice[]
  /** People found on the site, shown for a person to look at. Never chosen for them. */
  presenterCandidates: PhotoView[]
  status: PrepStatus
  statusWhy: string
  /** Changes whenever the proposed photos or strategy change; an approval is only valid for the signature it was given on. */
  signature: string
  missing: string[]
  lowConfidence: string[]
  photosFound: number
}

const SLOT_LABEL: Record<SlotKey, string> = {
  logo: 'Logo', 'product-1': 'Product scene 1', 'product-2': 'Product scene 2', 'product-3': 'Product scene 3',
  service: 'Service photo', background: 'Background', opening: 'Opening frame', closing: 'Closing frame',
}

const landscape = (a: DiscoveredAsset): boolean => (a.aspectRatio ?? (a.width && a.height ? a.width / a.height : 0)) >= 1.3
const minSide = (a: DiscoveredAsset): number => Math.min(a.width ?? Number.POSITIVE_INFINITY, a.height ?? Number.POSITIVE_INFINITY)
const transparent = (a: DiscoveredAsset): boolean => a.hasTransparency === true || a.transparencyHint === 'likely' || /\.svg(\?|$)/i.test(a.previewUrl)

/** Shape and size fit, on top of the shared ranking. Unknown sizes are neutral, never punished. */
function fit(a: DiscoveredAsset, section: AssetRecommendation['section']): number {
  let bonus = 0
  if (section === 'brand' || section === 'firstFrame' || section === 'lastFrame') {
    if (landscape(a)) bonus += 15
    if (minSide(a) < 400) bonus -= 10
  } else if (section === 'logo') {
    if (transparent(a)) bonus += 10
    if (a.subtype === 'favicon') bonus -= 40
  } else if (minSide(a) < 300) bonus -= 8
  if (Number.isFinite(minSide(a)) && minSide(a) >= 800) bonus += 4
  return bonus
}

function confidenceOf(rec: AssetRecommendation, a: DiscoveredAsset): Confidence {
  const signal = (a.relevanceScore ?? 0) + (a.qualityScore ?? 0)
  if (rec.reasons.some((r) => /Matches a product or service/i.test(r))) return 'high'
  if (rec.section === 'logo') {
    if (a.subtype === 'favicon') return 'low'
    return transparent(a) || a.subtype === 'primary' ? 'high' : 'medium'
  }
  if (a.relatedName && signal >= 1.2) return 'high'
  if (signal >= 1.2) return 'high'
  return signal >= 0.7 ? 'medium' : 'low'
}

const view = (a: DiscoveredAsset, rec: AssetRecommendation, host: string): PhotoView => ({
  refId: a.id.startsWith(`${host}:`) ? a.id.slice(host.length + 1) : a.id,
  url: a.previewUrl, sourcePage: a.sourcePage || a.sourceUrl,
  label: a.relatedName || a.altText || (a.category === 'logo' ? 'Logo' : 'Photo from the website'),
  reasons: rec.reasons.slice(0, 3), category: a.category,
})

interface Ranked { a: DiscoveredAsset; rec: AssetRecommendation; score: number }

function rank(pool: readonly DiscoveredAsset[], section: AssetRecommendation['section'], productService?: string): Ranked[] {
  const byId = new Map(pool.map((a) => [a.id, a]))
  return recommendAssets(pool, { productService, sections: [section], perSection: 12 })
    .map((rec) => ({ a: byId.get(rec.assetId)!, rec, score: rec.score + fit(byId.get(rec.assetId)!, section) }))
    .filter((r) => r.a)
    .sort((x, y) => y.score - x.score || x.a.id.localeCompare(y.a.id))
}

export interface PrepareInput {
  host?: string
  website: string
  profile: BeamBusinessProfile | null | undefined
  refs: readonly SavedAssetRef[] | null | undefined
  roles: readonly VideoRole[]
  strategy: CampaignStrategy
  review?: BusinessReview | null
  /** A stable id for the chosen source video. An approval is only valid for the video it was given on. */
  sourceVideoId?: string | null
  /** The run's own status for this business, when it is not finished yet. */
  runStatus?: 'queued' | 'running' | 'failed' | 'cancelled' | 'done' | 'cached' | 'skipped'
}

/**
 * A short fingerprint of the profile values the plan shows and exports besides the photos: the name, contact details, the offers and
 * calls to action, the headline, slogan and messaging, the brand colors, fonts and tone, and the product and service names. An approval is
 * only valid for the values it was given on, so a refreshed profile that changes any of them asks for another review.
 */
export function approvalDigest(profile: BeamBusinessProfile | null | undefined): string {
  if (!profile) return '-'
  const b = profile.brand
  const parts: unknown[] = [
    profile.name, profile.category, profile.address, profile.phone?.value, profile.email?.value,
    (profile.offers ?? []).map((o) => [o.text, o.valid_until]),
    (profile.ctas ?? []).map((c) => [c.text, c.url, c.intent]),
    (profile.selling_points ?? []).map((x) => x.text),
    (profile.products ?? []).map((x) => x.name), (profile.services ?? []).map((x) => x.name),
    b && [b.headline, b.slogan, b.messaging, b.primary_color, b.accent_color, b.palette, b.typography, b.heading_font, b.body_font, b.heading_weight, b.body_weight, b.heading_style, b.body_style, b.tone_of_voice, b.personality],
  ]
  const text = JSON.stringify(parts)
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h.toString(36)
}

export function prepareBusiness(input: PrepareInput): BusinessPrep {
  const host = input.host || hostOf(input.website)
  const assets = assetsFromRefs(input.refs, host)
  const { products, services } = catalogChoices(input.profile)
  const has = (id: VideoRole['id']) => input.roles.some((r) => r.id === id)
  const used = new Set<string>()
  const slots: SlotChoice[] = []

  const add = (key: SlotKey, ranked: Ranked[], required: boolean, note?: string) => {
    const free = ranked.filter((r) => !used.has(r.a.id))
    const top = free[0]
    const slot: SlotChoice = {
      key, label: SLOT_LABEL[key], required, fromReview: false, note,
      pick: top ? view(top.a, top.rec, host) : null,
      alternatives: free.slice(1, 5).map((r) => view(r.a, r.rec, host)),
      confidence: top ? confidenceOf(top.rec, top.a) : null,
    }
    if (top) used.add(top.a.id)
    slots.push(slot)
  }

  // The logo: every video has room for one.
  if (has('logo') || has('closingScene')) add('logo', rank(assets.filter((a) => a.category === 'logo'), 'logo'), true)

  const wantsProduct = has('product') && (input.strategy === 'best_product' || input.strategy === 'offer')
  if (wantsProduct) {
    const productPhotos = assets.filter((a) => a.category === 'product')
    const names = products.slice(0, 3).map((p) => p.name)
    // One scene per product, each ranked for THAT product's name, so a photo of one product never fills another's scene.
    for (let i = 0; i < Math.max(1, names.length); i += 1) {
      add(`product-${i + 1}` as SlotKey, rank(productPhotos, 'products', names[i]), i === 0, names[i] ? `For “${names[i]}”` : undefined)
    }
  }
  if (has('service') && input.strategy === 'selected_service') {
    const name = services[0]?.name
    add('service', rank(assets.filter((a) => a.category === 'service'), 'products', name), true, name ? `For “${name}”` : undefined)
  }
  if (has('background')) add('background', rank(assets, 'brand'), false)
  add('opening', rank(assets, 'firstFrame'), false)
  if (has('closingScene')) add('closing', rank(assets, 'lastFrame'), false)

  // A person's earlier choices win over a rerun, and are kept whole even when the rerun no longer finds the photo.
  for (const slot of slots) {
    if (!input.review?.overrides || !(slot.key in input.review.overrides)) continue
    const chosen = input.review.overrides[slot.key]
    slot.fromReview = true
    slot.pick = chosen ?? null
    slot.confidence = chosen ? 'high' : null
    slot.alternatives = slot.alternatives.filter((alt) => alt.refId !== chosen?.refId)
  }

  const presenterCandidates = assets
    .filter((a) => a.category === 'person' || a.category === 'team')
    .sort((x, y) => ((y.qualityScore ?? 0) + (y.relevanceScore ?? 0)) - ((x.qualityScore ?? 0) + (x.relevanceScore ?? 0)) || x.id.localeCompare(y.id))
    .slice(0, 4)
    .map((a) => view(a, { assetId: a.id, section: 'brand', score: 0, reasons: [a.subtype ? `${a.subtype.replace(/_/g, ' ')} photo` : 'Person on the website'] }, host))

  const missing = slots.filter((s) => s.required && !s.pick).map((s) => s.label)
  const lowConfidence = slots.filter((s) => s.pick && s.confidence === 'low').map((s) => s.label)
  // The video and the roles it supports are part of what was approved: changing the video (or its presenter role) lapses the approval.
  const roleIds = input.roles.map((r) => r.id).sort().join(',')
  const signature = [input.strategy, `video=${input.sourceVideoId ?? '-'}`, `roles=${roleIds}`, `content=${approvalDigest(input.profile)}`, ...slots.map((s) => `${s.key}=${s.pick?.refId ?? '-'}`)].join('|')
  const { status, why } = deriveStatus(input, { missing, lowConfidence, signature })
  return { host, strategy: input.strategy, slots, presenterCandidates, status, statusWhy: why, signature, missing, lowConfidence, photosFound: assets.length }
}

function deriveStatus(input: PrepareInput, p: { missing: string[]; lowConfidence: string[]; signature: string }): { status: PrepStatus; why: string } {
  switch (input.runStatus) {
    case 'queued': return { status: 'awaiting_discovery', why: 'Waiting to be read' }
    case 'running': return { status: 'discovering', why: 'Reading the website' }
    case 'failed': return { status: 'failed', why: 'The website could not be read' }
    case 'cancelled': return { status: 'cancelled', why: 'Stopped before it finished' }
    case 'skipped': return { status: 'failed', why: 'No website to read' }
    default: break
  }
  if (!input.profile) return { status: 'discovery_complete', why: 'Read, but nothing usable was published' }
  const approved = input.review?.approvedSig
  if (approved && approved === p.signature && p.missing.length === 0) return { status: 'approved', why: 'You approved this plan' }
  if (approved && approved !== p.signature) return { status: 'needs_approval', why: 'The plan changed since you approved it. Check it again.' }
  if (p.missing.length > 0) return { status: 'missing_assets', why: `Missing: ${p.missing.join(', ')}` }
  if (input.roles.some((r) => r.id === 'spokesperson')) return { status: 'needs_approval', why: 'This video has a presenter. A person always chooses it, with permission.' }
  if (p.lowConfidence.length > 0) return { status: 'needs_approval', why: `Low-confidence photo: ${p.lowConfidence.join(', ')}` }
  return { status: 'ready_for_review', why: 'Every required photo has a choice' }
}

/** Replace what a slot proposes, as a person's own decision. `null` means "use none". Returns the new review. */
export function chooseForSlot(review: BusinessReview | null | undefined, slot: SlotKey, photo: PhotoView | null): BusinessReview {
  return { ...(review ?? {}), overrides: { ...(review?.overrides ?? {}), [slot]: photo }, approvedSig: undefined, approvedAt: undefined }
}

/** Approve exactly the plan on screen. Refused (returns the review unchanged) when something required is missing. */
export function approvePrep(review: BusinessReview | null | undefined, prep: BusinessPrep, now: Date = new Date()): BusinessReview {
  if (prep.missing.length > 0) return review ?? {}
  return { ...(review ?? {}), approvedSig: prep.signature, approvedAt: now.toISOString() }
}

/** The campaign view: which businesses to look at first. */
export type PrepFilter = 'all' | 'attention' | 'missing' | 'low_confidence' | 'approved' | 'ready'
export function matchesFilter(prep: BusinessPrep, filter: PrepFilter): boolean {
  switch (filter) {
    case 'missing': return prep.status === 'missing_assets'
    case 'low_confidence': return prep.lowConfidence.length > 0
    case 'approved': return prep.status === 'approved'
    case 'ready': return prep.status === 'ready_for_review'
    case 'attention': return prep.status === 'missing_assets' || prep.status === 'needs_approval' || prep.status === 'failed'
    default: return true
  }
}
