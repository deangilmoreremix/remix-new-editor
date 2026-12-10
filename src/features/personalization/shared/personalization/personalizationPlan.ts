/**
 * The personalization plan: everything the business's website offers, turned into proposed changes to the real
 * personalization fields, grouped so a person can review them and apply the ones they want in one click.
 *
 * Pure, deterministic and credit-free: the same input gives the same plan, and nothing here changes anything.
 * Each item carries the action the panel runs only when it is ticked and applied.
 *
 * Rules (the same as roleSuggestions.ts, which this builds on):
 *  - Every proposal is the business's own wording, a photo from its site, or a plain template filled with facts
 *    the site published (`Explore {product}`). A template with a missing variable is not produced.
 *  - A value the user already set is never replaced by default: the item reads "conflict", is unticked, and shows
 *    both values. Ticking it is an explicit choice.
 *  - A person is never chosen. The spokesperson stays manual (see roleSuggestions.ts).
 *  - Expired offers are not proposed. Prices, stock and variants appear only when the page published them.
 *  - Script, caption and voiceover lines are text to review and copy. Nothing here starts a paid generation.
 */
import { recommendFonts } from './fontRecommend'
import type { BeamBusinessProfile, ProfileProduct } from './beamProfileContent'
import { recommendAssets, suggestText, voiceoverVariables, type SuggestedSection } from './profileSuggestions'
import { scoreLogoCandidate } from './logoScoring'
import type { VideoRole } from './roleSuggestions'
import type { DiscoveredAsset } from './types'

export type PlanGroup = 'brand' | 'products' | 'services' | 'backgrounds' | 'text' | 'cta' | 'opening' | 'closing' | 'script'

export type PlanField = 'businessName' | 'phone' | 'website' | 'email' | 'location' | 'productService' | 'offer' | 'callToAction' | 'ctaHeadline' | 'brandDescription'

export type PlanAction =
  | { type: 'asset'; assetId: string; section: SuggestedSection }
  | { type: 'client'; patch: Partial<Record<PlanField, string>>; layer?: 'headline' | 'offer' | 'cta' | 'tagline' }
  | { type: 'brandColors'; primary?: string; accent?: string }
  | { type: 'endCard' }
  /** Reviewable text only: copied, never applied or spoken. */
  | { type: 'copy'; text: string }
  | { type: 'none' }

export type PlanStatus = 'ready' | 'conflict' | 'nothing-found' | 'info'

export interface PlanAlternative { label: string; assetId?: string; text?: string; sourceUrl?: string }

export interface PlanItem {
  id: string
  group: PlanGroup
  label: string
  /** The proposed value as readable text (a name, a line, a colour pair). */
  proposed?: string
  /** What the video has now, when it has something. */
  current?: string
  status: PlanStatus
  /** Ticked in the panel to begin with: sourced, non-conflicting, and applicable. */
  selectedByDefault: boolean
  sourceUrl?: string
  reason: string
  alternatives: PlanAlternative[]
  action: PlanAction
  assetId?: string
  /** For product and service photos: which scene (1-based) the photo is proposed for. */
  scene?: number
  /** Why nothing is proposed, or a limit the user should know. */
  note?: string
}

export interface PlanClient {
  businessName?: string; location?: string; productService?: string; phone?: string; website?: string; email?: string
  offer?: string; callToAction?: string; ctaHeadline?: string; brandDescription?: string
}

export interface PlanContext {
  assets: readonly DiscoveredAsset[]
  profile: BeamBusinessProfile | null | undefined
  client: PlanClient
  roles: readonly VideoRole[]
  /** How many product and service photo slots the video has (visible layers). At least 1 when the role exists. */
  slots: { product: number; service: number }
  placed: Partial<Record<SuggestedSection, boolean>>
  showEndCard: boolean
  /** The colours on the video now, and the ones found on the website. */
  brandColors?: { primary?: string; accent?: string } | null
  discoveredColors?: { primary?: string; accent?: string } | null
  selection: { products: readonly string[]; services: readonly string[] }
  now?: Date
}

const norm = (v: string | undefined | null): string => (v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const clean = (v: string | undefined | null): string => (v ?? '').replace(/\s+/g, ' ').trim()
const same = (a?: string, b?: string) => norm(a) === norm(b)
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const digits = (v?: string) => (v ?? '').replace(/\D+/g, '')

/** Whether an asset belongs to a named product or service: the site said so, or its address says so. */
function belongsTo(a: DiscoveredAsset, item: ProfileProduct): boolean {
  const name = norm(item.name)
  if (!name) return false
  if (a.relatedName && (norm(a.relatedName) === name)) return true
  const imgs = [item.image_url, ...(item.image_urls ?? [])].filter(Boolean) as string[]
  return imgs.some((u) => u === a.sourceUrl || u === a.previewUrl)
}

const PRODUCT_SUBTYPE_SCORE: Record<string, number> = { main: 6, gallery: 3, detail: 2, lifestyle: 4, packaging: 1 }

function photoScore(a: DiscoveredAsset): number {
  const base = (a.recommended ? 30 : 0) + (a.relevanceScore ?? 0) + (a.qualityScore ?? 0) + (a.confidence ?? 0)
  const shape = a.orientation === 'landscape' ? 2 : a.orientation === 'square' ? 1 : 0
  const res = a.width && a.height ? Math.min(3, (a.width * a.height) / 400_000) : 0
  return base + (PRODUCT_SUBTYPE_SCORE[a.subtype ?? ''] ?? 0) + shape + res + (a.hasTransparency ? 2 : 0)
}

function readableReason(a: DiscoveredAsset, extra: string[] = []): string {
  const bits = [...extra]
  if (a.subtype) bits.push(a.subtype.replace(/_/g, ' '))
  if (a.width && a.height) bits.push(`${a.width}×${a.height}`)
  if (a.orientation) bits.push(a.orientation)
  return bits.join(' · ')
}

function bestPhotos(pool: readonly DiscoveredAsset[], item: ProfileProduct): DiscoveredAsset[] {
  return pool.filter((a) => !a.rejected && a.previewUrl && belongsTo(a, item))
    .sort((x, y) => photoScore(y) - photoScore(x) || x.id.localeCompare(y.id))
}

/** The one logo to propose, and the others as alternatives. Prefers a vector or transparent main logo. */
export function rankLogos(assets: readonly DiscoveredAsset[]): DiscoveredAsset[] {
  const SUBTYPE_BONUS: Record<string, number> = { primary: 6, horizontal: 5, light_on_dark: 3, dark_on_light: 3, vertical: 2, secondary: 1, icon: 1, favicon: -20 }
  const alpha = (a: DiscoveredAsset) => (a.transparencyHint === 'likely' ? 4 : a.transparencyHint === 'possible' ? 1 : 0)
  return assets.filter((a) => !a.rejected && a.category === 'logo' && a.previewUrl)
    .map((a) => ({ a, score: scoreLogoCandidate(a) + (SUBTYPE_BONUS[a.subtype ?? ''] ?? 0) + alpha(a) }))
    .sort((x, y) => y.score - x.score || x.a.id.localeCompare(y.a.id))
    .map((x) => x.a)
}

const pickByName = (list: readonly ProfileProduct[] | null | undefined, names: readonly string[]): ProfileProduct[] => {
  const want = names.map(norm).filter(Boolean)
  return (list ?? []).filter((p) => want.includes(norm(p.name)))
}

function priceLine(p: ProfileProduct): string | undefined {
  // Only a price the page published, shown as the page showed it.
  const shown = clean(p.price)
  return shown || undefined
}

export function buildPlan(ctx: PlanContext): PlanItem[] {
  const now = ctx.now ?? new Date()
  const profile = ctx.profile
  const items: PlanItem[] = []
  const roleIds = new Set(ctx.roles.map((r) => r.id))
  const businessName = clean(ctx.client.businessName) || clean(profile?.name)
  const website = clean(ctx.client.website)
  const chosenProducts = pickByName(profile?.products, ctx.selection.products)
  const chosenServices = pickByName(profile?.services, ctx.selection.services)

  const push = (it: Omit<PlanItem, 'alternatives'> & { alternatives?: PlanAlternative[] }) => items.push({ alternatives: [], ...it })

  /** A client-field item: ready when empty, conflict when the user already has a different value. */
  const fieldItem = (id: string, group: PlanGroup, label: string, field: PlanField, proposed: string | undefined, sourceUrl: string | undefined, reason: string, opts: { layer?: 'headline' | 'offer' | 'cta' | 'tagline'; alternatives?: PlanAlternative[]; compare?: (a: string, b: string) => boolean } = {}) => {
    const value = clean(proposed)
    const current = clean(ctx.client[field])
    if (!value) { push({ id, group, label, status: 'nothing-found', selectedByDefault: false, reason: 'Nothing usable was found on the website.', current: current || undefined, action: { type: 'none' } }); return }
    const eq = (opts.compare ?? same)(value, current)
    if (eq) return // already what the video has: nothing to do, so no row
    const conflict = Boolean(current)
    push({
      id, group, label, proposed: value, current: current || undefined, sourceUrl, reason,
      status: conflict ? 'conflict' : 'ready', selectedByDefault: !conflict && Boolean(sourceUrl),
      alternatives: opts.alternatives, action: { type: 'client', patch: { [field]: value }, ...(opts.layer ? { layer: opts.layer } : {}) },
      ...(conflict ? { note: 'You already set this. Tick it to replace yours.' } : {}),
    })
  }

  // ── Brand ────────────────────────────────────────────────────────────────
  if (roleIds.has('logo') || roleIds.has('closingScene')) {
    const logos = rankLogos(ctx.assets)
    if (logos.length === 0) push({ id: 'brand.logo', group: 'brand', label: 'Logo', status: 'nothing-found', selectedByDefault: false, reason: 'No logo was found on the website.', action: { type: 'none' } })
    else {
      const [top, ...rest] = logos
      const conflict = Boolean(ctx.placed.logo)
      push({
        id: 'brand.logo', group: 'brand', label: 'Logo', proposed: top.altText || top.relatedName || 'Logo from the website', assetId: top.id,
        status: conflict ? 'conflict' : 'ready', selectedByDefault: !conflict, sourceUrl: top.sourcePage || top.sourceUrl,
        reason: readableReason(top, ['best logo found']), current: conflict ? 'A logo is already set' : undefined,
        alternatives: rest.slice(0, 3).map((a) => ({ label: readableReason(a) || 'Other logo', assetId: a.id, sourceUrl: a.sourcePage || a.sourceUrl })),
        action: { type: 'asset', assetId: top.id, section: 'logo' },
        ...(conflict ? { note: 'A logo is already on this video. Tick to add this one too.' } : {}),
      })
    }
  }
  const found = ctx.discoveredColors
  if (found && (HEX.test(found.primary ?? '') || HEX.test(found.accent ?? ''))) {
    const cur = ctx.brandColors
    const curText = cur?.primary || cur?.accent ? [cur.primary, cur.accent].filter(Boolean).join(' · ') : undefined
    const nextText = [HEX.test(found.primary ?? '') ? found.primary : '', HEX.test(found.accent ?? '') ? found.accent : ''].filter(Boolean).join(' · ')
    if (nextText && !same(curText, nextText)) {
      push({
        id: 'brand.colors', group: 'brand', label: 'Brand colors', proposed: nextText, current: curText, reason: 'Colors found in the website’s own styling.',
        status: curText ? 'conflict' : 'ready', selectedByDefault: !curText, sourceUrl: website || undefined,
        action: { type: 'brandColors', primary: HEX.test(found.primary ?? '') ? found.primary : undefined, accent: HEX.test(found.accent ?? '') ? found.accent : undefined },
        ...(curText ? { note: 'The video already has colors. Tick to replace them.' } : {}),
      })
    }
  }
  if (!clean(ctx.client.businessName) && clean(profile?.name)) fieldItem('brand.name', 'brand', 'Business name', 'businessName', profile?.name ?? '', profile?.about_source_url ?? undefined, 'Name published on the website.')
  const fonts = clean(profile?.brand?.typography)
  if (fonts) {
    const rec = recommendFonts(fonts)
    const nearest = [rec.heading, rec.body].filter((r): r is NonNullable<typeof r> => Boolean(r))
    const hint = nearest.length ? ` Closest fonts the editor already has: ${[...new Set(nearest.map((r) => r.nearest))].join(' and ')}.` : ''
    push({ id: 'brand.fonts', group: 'brand', label: 'Brand fonts', proposed: fonts, status: 'info', selectedByDefault: false, reason: `Fonts named in the website’s styling. The editor offers only its own bundled fonts so exports look the same everywhere, so these are shown for reference and not applied.${hint}`, action: { type: 'copy', text: fonts } })
  }
  const tone = clean(profile?.brand?.tone_of_voice) || clean(profile?.brand?.personality)
  if (tone) push({ id: 'brand.tone', group: 'brand', label: 'Tone of voice (inferred)', proposed: tone, status: 'info', selectedByDefault: false, reason: 'Inferred from the wording of the site, not stated by the business. Use it as a hint for your script.', action: { type: 'copy', text: tone } })

  // ── Products and services: one proposed photo per scene, in the order chosen ─────────
  const sceneRows = (kind: 'product' | 'service', chosen: ProfileProduct[], slots: number) => {
    const pool = ctx.assets.filter((a) => a.category === kind || (kind === 'product' && a.category === 'completed_work'))
    chosen.slice(0, Math.max(slots, 0)).forEach((item, i) => {
      const photos = bestPhotos(pool.length ? pool : ctx.assets, item)
      const group: PlanGroup = kind === 'product' ? 'products' : 'services'
      if (photos.length === 0) {
        push({ id: `${group}.scene${i + 1}`, group, label: `Scene ${i + 1}: ${clean(item.name)}`, status: 'nothing-found', selectedByDefault: false, scene: i + 1, sourceUrl: item.source_url, reason: 'No photo on the website is tied to this item. An unrelated photo is not used.', action: { type: 'none' } })
        return
      }
      const [top, ...rest] = photos
      push({
        id: `${group}.scene${i + 1}`, group, label: `Scene ${i + 1}: ${clean(item.name)}`, proposed: clean(item.name), assetId: top.id, scene: i + 1,
        status: 'ready', selectedByDefault: true, sourceUrl: top.sourcePage || item.source_url,
        reason: readableReason(top, [top.relatedName && norm(top.relatedName) === norm(item.name) ? 'the site shows it with this item' : 'matches this item’s own photo']),
        alternatives: rest.slice(0, 3).map((a) => ({ label: readableReason(a) || 'Other photo', assetId: a.id, sourceUrl: a.sourcePage || a.sourceUrl })),
        action: { type: 'asset', assetId: top.id, section: 'products' },
      })
    })
    if (chosen.length > slots && slots > 0) push({ id: `${kind}s.limit`, group: kind === 'product' ? 'products' : 'services', label: 'More than this video has room for', status: 'info', selectedByDefault: false, reason: `This video has ${slots} ${kind} photo ${slots === 1 ? 'slot' : 'slots'}. ${chosen.length - slots} selected ${kind === 'product' ? 'product' : 'service'}${chosen.length - slots === 1 ? '' : 's'} will not get a photo here.`, action: { type: 'none' } })
  }
  if (chosenProducts.length > 0) {
    if (ctx.slots.product > 0) sceneRows('product', chosenProducts, ctx.slots.product)
    else push({ id: 'products.noslot', group: 'products', label: 'Product photos', status: 'info', selectedByDefault: false, reason: 'This video has no product photo slot, so no product photos are placed. Names and lines below still apply.', action: { type: 'none' } })
  }
  if (chosenServices.length > 0) {
    if (ctx.slots.service > 0) sceneRows('service', chosenServices, ctx.slots.service)
    else push({ id: 'services.noslot', group: 'services', label: 'Service photos', status: 'info', selectedByDefault: false, reason: 'This video has no service photo slot, so no service photos are placed.', action: { type: 'none' } })
  }
  const chosenNames = [...chosenProducts, ...chosenServices].map((p) => clean(p.name)).filter(Boolean)
  if (chosenNames.length > 0) {
    fieldItem(chosenProducts.length ? 'products.names' : 'services.names', chosenProducts.length ? 'products' : 'services', chosenProducts.length ? 'Products shown' : 'Services shown', 'productService', chosenNames.join(', '), (chosenProducts[0] ?? chosenServices[0])?.source_url, 'The ones you selected.')
  }

  // ── Text: the business's own words first, then plain templates over verified facts ──────
  const own = suggestText(profile, ctx.client, now)
  const ownText = (field: 'headline' | 'callToAction' | 'offer') => own.find((t) => t.field === field)
  const first = chosenProducts[0] ?? chosenServices[0]
  const isService = !chosenProducts[0] && Boolean(chosenServices[0])
  const itemName = first ? clean(first.name) : ''
  const templates: PlanAlternative[] = []
  if (itemName) templates.push({ label: isService ? `Learn more about ${itemName}` : `Explore ${itemName}`, text: isService ? `Learn more about ${itemName}` : `Explore ${itemName}`, sourceUrl: first?.source_url })
  if (businessName) templates.push({ label: `Discover ${businessName}`, text: `Discover ${businessName}` })
  const oh = ownText('headline')
  if (roleIds.has('headline') || roleIds.has('product') || roleIds.has('service')) {
    const lead = templates[0]
    const proposed = lead?.text ?? oh?.text
    const slogan = clean(profile?.brand?.slogan)
    const sloganAlt: PlanAlternative[] = slogan && slogan !== proposed && slogan !== oh?.text ? [{ label: `Their slogan: ${slogan}`, text: slogan, sourceUrl: profile?.about_source_url ?? undefined }] : []
    const alts: PlanAlternative[] = [...(oh && oh.text !== proposed ? [{ label: oh.text, text: oh.text, sourceUrl: oh.sourceUrl }] : []), ...sloganAlt, ...templates.filter((t) => t.text !== proposed)]
    fieldItem('text.headline', 'text', 'Headline', 'ctaHeadline', proposed, lead?.sourceUrl ?? oh?.sourceUrl ?? profile?.about_source_url ?? undefined, lead ? 'A plain line built from the item you chose.' : 'The business’s own wording.', { layer: 'headline', alternatives: alts })
  }
  if (roleIds.has('offer')) {
    const o = ownText('offer')
    fieldItem('text.offer', 'text', 'Promotional message', 'offer', o?.text, o?.sourceUrl, 'A published offer that has not expired.', { layer: 'offer' })
  }
  if (first && (priceLine(first) || clean(first.description))) {
    const line = [itemName, priceLine(first) ? `from ${priceLine(first)}` : ''].filter(Boolean).join(' ')
    const support = clean(first.description) ? clean(first.description).slice(0, 140) : line
    fieldItem('text.support', 'text', 'Supporting line', 'brandDescription', support, first.source_url, clean(first.description) ? 'The item’s own description.' : 'The item’s published price.', { layer: 'tagline' })
  } else if (!clean(ctx.client.brandDescription) && clean(profile?.brand?.messaging)) {
    fieldItem('text.support', 'text', 'Supporting line', 'brandDescription', profile?.brand?.messaging ?? '', profile?.about_source_url ?? undefined, 'The business’s own description.', { layer: 'tagline' })
  }
  if (roleIds.has('cta') || roleIds.has('closingScene')) {
    const c = ownText('callToAction')
    const altCtas: PlanAlternative[] = []
    if (website) altCtas.push({ label: `Visit ${website.replace(/^https?:\/\//, '').replace(/\/$/, '')}`, text: `Visit ${website.replace(/^https?:\/\//, '').replace(/\/$/, '')}` })
    if (businessName) altCtas.push({ label: `Contact ${businessName}`, text: `Contact ${businessName}` })
    const proposed = c?.text ?? altCtas[0]?.text
    fieldItem('cta.text', 'cta', 'Call to action', 'callToAction', proposed, c?.sourceUrl, c ? 'The business’s own booking, shop or contact link text.' : 'A plain line from the website address.', { layer: 'cta', alternatives: altCtas.filter((a) => a.text !== proposed) })
  }
  if (roleIds.has('phone')) {
    const found2 = clean(profile?.phone?.value)
    if (found2 && digits(found2) !== digits(ctx.client.phone)) fieldItem('cta.phone', 'cta', 'Phone number', 'phone', found2, profile?.about_source_url ?? undefined, 'Published on the website.', { compare: (a, b) => digits(a) === digits(b) })
  }

  // ── Backgrounds and the opening and closing frames, from the existing slot recommender ──────
  const wantSections: SuggestedSection[] = []
  if (roleIds.has('background')) wantSections.push('brand', 'firstFrame')
  if (roleIds.has('closingScene')) wantSections.push('lastFrame')
  const recs = recommendAssets(ctx.assets, { productService: chosenNames.join(', ') || ctx.client.productService, sections: wantSections, perSection: 3 })
  const byId = new Map(ctx.assets.map((a) => [a.id, a]))
  const frameItem = (section: SuggestedSection, group: PlanGroup, label: string, reasonFallback: string) => {
    const list = recs.filter((r) => r.section === section)
    if (!wantSections.includes(section)) return
    if (list.length === 0) { push({ id: `${group}.${section}`, group, label, status: 'nothing-found', selectedByDefault: false, reason: 'No suitable photo was found on the website.', action: { type: 'none' } }); return }
    const [top, ...rest] = list
    const a = byId.get(top.assetId)
    const conflict = Boolean(ctx.placed[section])
    push({
      id: `${group}.${section}`, group, label, proposed: a?.relatedName || a?.altText || 'Photo from the website', assetId: top.assetId,
      status: conflict ? 'conflict' : 'ready', selectedByDefault: !conflict, sourceUrl: a?.sourcePage || a?.sourceUrl,
      reason: a ? readableReason(a, top.reasons.slice(0, 1)) : reasonFallback,
      alternatives: rest.slice(0, 2).map((r) => { const b = byId.get(r.assetId); return { label: b ? readableReason(b, r.reasons.slice(0, 1)) : 'Other photo', assetId: r.assetId, sourceUrl: b?.sourcePage || b?.sourceUrl } }),
      action: { type: 'asset', assetId: top.assetId, section },
      ...(conflict ? { note: 'This slot already has a photo. Tick to add this one too.' } : {}),
    })
  }
  frameItem('brand', 'backgrounds', 'Background photo', 'Storefront, interior or work photo')
  frameItem('firstFrame', 'opening', 'Opening scene', 'Suits an opening scene')
  frameItem('lastFrame', 'closing', 'Closing scene', 'Suits a closing scene')
  if (roleIds.has('closingScene') && !ctx.showEndCard) push({ id: 'closing.endcard', group: 'closing', label: 'End screen', proposed: 'Turn on', current: 'Off', status: 'ready', selectedByDefault: true, reason: 'Shows the logo, name, call to action, phone and website at the end.', action: { type: 'endCard' } })

  // ── Script, voiceover and captions: text to review and copy. Nothing is spoken or generated here. ────────
  const vars = voiceoverVariables(profile, { ...ctx.client, productService: chosenNames.join(', ') || ctx.client.productService }, now)
  const lines: string[] = []
  if (businessName && itemName) lines.push(`${businessName} presents ${itemName}.`)
  else if (businessName) lines.push(`Meet ${businessName}.`)
  const offerText = clean(ctx.client.offer) || ownText('offer')?.text
  if (offerText) lines.push(offerText.replace(/\.$/, '') + '.')
  const where = clean(ctx.client.location)
  if (businessName && where) lines.push(`Find ${businessName} in ${where}.`)
  const callTo = website ? `Visit ${website.replace(/^https?:\/\//, '').replace(/\/$/, '')}` : ''
  if (callTo) lines.push(callTo + '.')
  if (lines.length > 0) {
    push({ id: 'script.lines', group: 'script', label: 'Script and caption lines', proposed: lines.join(' '), status: 'info', selectedByDefault: false, reason: 'Built only from facts above. Edit it, then paste it into your script or captions. Creating speech or dubbing it uses credits and is never started from here.', action: { type: 'copy', text: lines.join(' ') } })
  }
  const names: Record<string, string> = { business_name: 'business name', service: 'product or service', location: 'location', offer: 'offer', phone: 'phone', call_to_action: 'call to action' }
  const varList = Object.entries(vars).map(([k, v]) => `${names[k] ?? k}: ${v?.value ?? ''}`).filter((x) => !x.endsWith(': '))
  if (roleIds.has('voiceover') && varList.length) push({ id: 'script.variables', group: 'script', label: 'Voiceover details', proposed: varList.join(' · '), status: 'info', selectedByDefault: false, reason: 'Available to your script as variables.', action: { type: 'none' } })
  if (roleIds.has('spokesperson')) {
    const people = spokespersonCandidates(ctx.assets)
    push({
      id: 'script.spokesperson', group: 'script', label: 'Spokesperson', status: 'info', selectedByDefault: false,
      proposed: people.length ? `${people.length} public photo${people.length === 1 ? '' : 's'} found, for you to review` : undefined,
      reason: people.length
        ? 'Never chosen for you. Review them in the assets list; use one only if that person has agreed to appear, then pick it in the presenter or face-replacement controls.'
        : 'Choose a saved identity with permission on file. No public people photos were found.',
      sourceUrl: people[0]?.sourceUrl,
      alternatives: people.map((c) => ({ label: c.label, assetId: c.assetId, sourceUrl: c.sourceUrl })),
      action: { type: 'none' },
    })
  }

  return items
}

export interface SpokespersonCandidate { assetId: string; label: string; sourceUrl?: string; quality: string }

/** Public photos of people found on the site, best first, for review only. Nothing here selects or applies a person. */
export function spokespersonCandidates(assets: readonly DiscoveredAsset[], limit = 6): SpokespersonCandidate[] {
  const quality = (a: DiscoveredAsset): number => (a.width && a.height ? Math.min(a.width, a.height) : 0)
  return assets
    .filter((a) => !a.rejected && a.previewUrl && (a.category === 'person' || ['owner', 'spokesperson', 'staff'].includes(a.subtype ?? '')))
    .sort((x, y) => quality(y) - quality(x))
    .slice(0, limit)
    .map((a) => ({
      assetId: a.id,
      label: [a.subtype === 'owner' ? 'Owner' : a.subtype === 'spokesperson' ? 'Spokesperson' : 'Team', a.width && a.height ? `${a.width}×${a.height}` : 'size unknown'].join(' · '),
      sourceUrl: a.sourceUrl,
      quality: quality(a) >= 600 ? 'good' : quality(a) >= 300 ? 'ok' : 'small',
    }))
}

export const GROUP_LABEL: Record<PlanGroup, string> = {
  brand: 'Brand', products: 'Products', services: 'Services', backgrounds: 'Backgrounds', text: 'Headline and text', cta: 'Call to action and contact',
  opening: 'Opening scene', closing: 'Closing scene', script: 'Script and voiceover',
}
export const GROUP_ORDER: PlanGroup[] = ['brand', 'products', 'services', 'backgrounds', 'opening', 'text', 'cta', 'closing', 'script']

/** How ready the video is, from what the plan could fill. About available information, never about buying. */
export function planReadiness(items: readonly PlanItem[]): { score: number; ready: number; missing: string[]; conflicts: number } {
  const counted = items.filter((i) => i.status !== 'info')
  const ready = counted.filter((i) => i.status === 'ready' || i.status === 'conflict').length
  const missing = counted.filter((i) => i.status === 'nothing-found').map((i) => i.label)
  return { score: counted.length ? Math.round((ready / counted.length) * 100) : 0, ready, missing, conflicts: counted.filter((i) => i.status === 'conflict').length }
}

/** The product and service names the profile offers, for the picker. Newest facts first is not implied: site order. */
export function catalogChoices(profile: BeamBusinessProfile | null | undefined): { products: ProfileProduct[]; services: ProfileProduct[] } {
  const uniq = (list: ProfileProduct[] | null | undefined) => {
    const seen = new Set<string>()
    return (list ?? []).filter((p) => { const k = norm(p.name); if (!k || seen.has(k)) return false; seen.add(k); return true })
  }
  return { products: uniq(profile?.products), services: uniq(profile?.services) }
}

