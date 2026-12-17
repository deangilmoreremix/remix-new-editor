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
import { brandFontId, brandFontName } from './templates/brandFont'
import { MAX_BRAND_WEIGHT, isCssWeight, snapTypography, type BrandFontStyle } from './templates/fontFaces'
import { captionFontByName } from './captions/capiteFonts'
import type { BeamBusinessProfile, ProfileProduct } from './beamProfileContent'
import { recommendAssets, suggestText, voiceoverVariables, type SuggestedSection } from './profileSuggestions'
import { scoreLogoCandidate } from './logoScoring'
import { toneContent, toneLabel, type ToneId } from './brandTone'
import { permissionLabel, ratingLine, reviewLine, reviewRecords, reviewsAbout } from './reviewIntel'
import type { VideoRole } from './roleSuggestions'
import type { DiscoveredAsset } from './types'

export type PlanGroup = 'brand' | 'products' | 'services' | 'backgrounds' | 'text' | 'cta' | 'opening' | 'closing' | 'script' | 'landing' | 'proof'

export type PlanField = 'businessName' | 'phone' | 'website' | 'email' | 'location' | 'productService' | 'offer' | 'callToAction' | 'ctaHeadline' | 'brandDescription'

export type PlanAction =
  /** `person` is the slot the face and person replacement tools read; it is only ever used after a person confirms permission. */
  | { type: 'asset'; assetId: string; section: SuggestedSection | 'person' }
  | { type: 'client'; patch: Partial<Record<PlanField, string>>; layer?: 'headline' | 'offer' | 'cta' | 'tagline' }
  | { type: 'brandColors'; primary?: string; accent?: string }
  | { type: 'endCard' }
  /** Heading and body fonts (embedded `brand:` ids) and, when captions are on and the body font can be a caption font, that font's name. */
  | { type: 'brandFont'; heading?: string; body?: string; caption?: string; headingWeight?: number; bodyWeight?: number; headingStyle?: BrandFontStyle; bodyStyle?: BrandFontStyle }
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
  /** A customer's words need a person's confirmation before they can be applied. */
  permission?: { key: string; label: string; granted: boolean }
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
  /** The kinds of the video's visible layers. When given and the video has no supporting-line ('tagline') layer, a chosen item's published price goes on the promotional-message ('offer') layer instead, so it is shown. Absent: unchanged behavior. */
  layerKinds?: readonly string[]
  /** How many product and service photo slots the video has (visible layers). At least 1 when the role exists. */
  slots: { product: number; service: number }
  placed: Partial<Record<SuggestedSection, boolean>>
  showEndCard: boolean
  /** The colours on the video now, and the ones found on the website. */
  brandColors?: { primary?: string; accent?: string } | null
  discoveredColors?: { primary?: string; accent?: string } | null
  /** The brand fonts already on the video, and whether captions are on (and their font). */
  brandFonts?: { heading?: string; body?: string; headingWeight?: number; bodyWeight?: number; headingStyle?: BrandFontStyle; bodyStyle?: BrandFontStyle } | null
  captions?: { enabled: boolean; font?: string } | null
  selection: { products: readonly string[]; services: readonly string[] }
  /** The video's width / height, so frame photos are judged against its shape. Absent means 16:9. */
  videoAspect?: number
  /** The tone a person approved (or chose). Until one is set the plan stays plain and no tone is assumed. */
  tone?: ToneId | null
  /** Reviews a person confirmed they may quote, by review id. A customer's words are never applied without one. */
  reviewPermissions?: Readonly<Record<string, boolean>>
  now?: Date
}

const norm = (v: string | undefined | null): string => (typeof v === 'string' ? v : '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const clean = (v: string | undefined | null): string => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim()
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
/**
 * The weight and style a website draws a role in, snapped to a face the matched embedded font really ships. Nothing is returned for a
 * weight or style the site did not give, so the role keeps its own look. `notes` says, in plain words, anything that is drawn differently.
 */
export function siteTypography(fontName: string | null | undefined, weight: unknown, style: unknown, role: string): { weight?: number; style?: BrandFontStyle; notes: string[] } {
  const wantedWeight = isCssWeight(weight) ? weight : undefined
  const wantedStyle: BrandFontStyle | undefined = typeof style === 'string' && /italic|oblique/i.test(style) ? 'italic' : undefined
  if (!fontName || (wantedWeight === undefined && !wantedStyle)) return { notes: [] }
  const snapped = snapTypography(fontName, wantedWeight ?? 800, wantedStyle)
  if (!snapped) return { notes: [] }
  const notes: string[] = []
  if (wantedWeight !== undefined && snapped.weightAdjusted) {
    notes.push(wantedWeight > MAX_BRAND_WEIGHT && snapped.weight === MAX_BRAND_WEIGHT
      ? `${role} ${wantedWeight} shown as ${snapped.weight} to keep text inside its box`
      : `${role} ${wantedWeight} is not available in ${fontName}, drawn at ${snapped.weight}`)
  }
  if (snapped.styleAdjusted) notes.push(`${role} italic is not available in ${fontName}, drawn upright`)
  return { ...(wantedWeight !== undefined ? { weight: snapped.weight } : {}), ...(snapped.style === 'italic' ? { style: 'italic' as const } : {}), notes }
}

export function rankLogos(assets: readonly DiscoveredAsset[]): DiscoveredAsset[] {
  const SUBTYPE_BONUS: Record<string, number> = { primary: 6, horizontal: 5, light_on_dark: -3, dark_on_light: 3, vertical: 2, secondary: 1, icon: 1, favicon: -20 }
  const alpha = (a: DiscoveredAsset) => (a.transparencyHint === 'likely' ? 4 : a.transparencyHint === 'possible' ? 1 : 0)
  return assets.filter((a) => !a.rejected && !a.similarTo && a.category === 'logo' && a.previewUrl)
    .map((a) => ({ a, score: scoreLogoCandidate(a) + (SUBTYPE_BONUS[a.subtype ?? ''] ?? 0) + alpha(a) }))
    .sort((x, y) => y.score - x.score || x.a.id.localeCompare(y.a.id))
    .map((x) => x.a)
}

/** The chosen items in the order the customer chose them (scene 1 is the first one picked), each once. */
const pickByName = (list: readonly ProfileProduct[] | null | undefined, names: readonly string[]): ProfileProduct[] => {
  const out: ProfileProduct[] = []
  for (const n of names.map(norm).filter(Boolean)) {
    const hit = (list ?? []).find((p) => norm(p.name) === n)
    if (hit && !out.includes(hit)) out.push(hit)
  }
  return out
}

function priceLine(p: ProfileProduct): string | undefined {
  // Only a price the page published, shown as the page showed it.
  const shown = clean(p.price)
  return shown || undefined
}

// ── Published events and questions ─────────────────────────────────────────
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}/
const dayOf = (v: string | null | undefined): number | null => {
  const t = clean(v)
  if (!t) return null
  const ms = Date.parse(DATE_ONLY.test(t) ? `${t.slice(0, 10)}T00:00:00Z` : t)
  return Number.isNaN(ms) ? null : ms
}
const showDate = (v: string | null | undefined): string => {
  const ms = dayOf(v)
  return ms === null ? '' : new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}
/** Events that have not finished. An event with no date the page gave is kept (and said to be undated), never dropped or guessed. */
export function upcomingEvents(profile: BeamBusinessProfile | null | undefined, now: Date): Array<{ name: string; line: string; dated: boolean; sourceUrl?: string }> {
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const out: Array<{ name: string; line: string; dated: boolean; sourceUrl?: string; sort: number }> = []
  for (const e of profile?.events ?? []) {
    const name = clean(e.name)
    if (!name) continue
    const end = dayOf(e.end_date) ?? dayOf(e.start_date)
    if (end !== null && end < startOfToday) continue
    const when = [showDate(e.start_date), showDate(e.end_date)].filter(Boolean)
    const date = when.length === 2 && when[0] !== when[1] ? `${when[0]} to ${when[1]}` : when[0] ?? ''
    const where = clean(e.location)
    out.push({ name, line: `${name}${date ? `, ${date}` : ''}${where ? `, ${where}` : ''}`, dated: end !== null, sourceUrl: e.source_url ?? e.url ?? undefined, sort: dayOf(e.start_date) ?? Number.MAX_SAFE_INTEGER })
  }
  return out.sort((a, b) => a.sort - b.sort).map(({ sort: _s, ...rest }) => { void _s; return rest })
}

/** Questions the site itself answers, as short reviewable lines. An answer is cut at a sentence end, never reworded. */
export function faqLines(profile: BeamBusinessProfile | null | undefined, limit = 3): Array<{ line: string; sourceUrl?: string }> {
  const out: Array<{ line: string; sourceUrl?: string }> = []
  for (const f of profile?.faqs ?? []) {
    const q = clean(f.question).replace(/\?*$/, '?')
    let a = clean(f.answer)
    if (!q || q === '?' || !a) continue
    if (a.length > 220) { const cut = a.slice(0, 220); const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? ')); a = end > 60 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…` }
    out.push({ line: `${q} ${a}`, sourceUrl: f.source_url ?? undefined })
    if (out.length >= limit) break
  }
  return out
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

  // `alternatives` may arrive as an explicit undefined (fieldItem passes its option straight through), which a spread would let override the empty default.
  const push = (it: Omit<PlanItem, 'alternatives'> & { alternatives?: PlanAlternative[] }) => items.push({ ...it, alternatives: it.alternatives ?? [] })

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
    // The best logo is placed on the video automatically after a search, which takes it out of the found list: a logo already on the video was still found.
    if (logos.length === 0) push(ctx.placed.logo
      ? { id: 'brand.logo', group: 'brand', label: 'Logo', status: 'info', selectedByDefault: false, reason: 'The logo found on the website is already on your video.', action: { type: 'none' } }
      : { id: 'brand.logo', group: 'brand', label: 'Logo', status: 'nothing-found', selectedByDefault: false, reason: 'No logo was found on the website.', action: { type: 'none' } })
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
  if (!clean(ctx.client.businessName) && clean(profile?.name)) fieldItem('brand.name', 'brand', 'Business name', 'businessName', profile?.name ?? '', profile?.about_source_url ?? (website || undefined), 'Name published on the website.')
  const fonts = clean(profile?.brand?.typography)
  const headingFont = clean(profile?.brand?.heading_font)
  const bodyFont = clean(profile?.brand?.body_font)
  if (fonts || headingFont || bodyFont) {
    const rec = recommendFonts(fonts, { heading: headingFont, body: bodyFont })
    const hId = brandFontId(rec.heading?.nearest)
    const bId = brandFontId(rec.body?.nearest ?? rec.heading?.nearest)
    if (hId || bId) {
      const now = ctx.brandFonts
      const hType = siteTypography(brandFontName(hId), profile?.brand?.heading_weight, profile?.brand?.heading_style, 'Headings')
      const bType = siteTypography(brandFontName(bId), profile?.brand?.body_weight, profile?.brand?.body_style, 'Text')
      const look = (t: { weight?: number; style?: BrandFontStyle }) => (t.weight || t.style ? ` ${[t.weight, t.style === 'italic' ? 'italic' : ''].filter(Boolean).join(' ')}` : '')
      const proposed = [
        rec.heading ? `Headings: ${rec.heading.nearest}${look(hType)}${rec.heading.exact ? '' : ` (closest to ${rec.heading.found})`}` : '',
        rec.body ? `Text: ${rec.body.nearest}${look(bType)}${rec.body.exact ? '' : ` (closest to ${rec.body.found})`}` : '',
      ].filter(Boolean).join(' · ')
      const already = Boolean(now?.heading || now?.body)
      // Weight and style only count when the website gave one. A site that names no weight leaves the video's own weight alone, so a video that
      // already has one is not "different" and must not be offered as a replacement (applying it would clear that weight).
      const unchanged = now?.heading === hId && now?.body === bId
        && (hType.weight === undefined || now?.headingWeight === hType.weight) && (bType.weight === undefined || now?.bodyWeight === bType.weight)
        && (hType.style === undefined || now?.headingStyle === hType.style) && (bType.style === undefined || now?.bodyStyle === bType.style)
      const adjusted = [...hType.notes, ...bType.notes]
      const caption = ctx.captions?.enabled && captionFontByName(brandFontName(bId))?.name
      if (!unchanged) {
        push({
          id: 'brand.fonts', group: 'brand', label: 'Brand fonts', proposed, sourceUrl: website || undefined,
          status: already ? 'conflict' : 'ready', selectedByDefault: !already,
          current: already ? [now?.heading && brandFontName(now.heading), now?.body && brandFontName(now.body)].filter(Boolean).join(' / ') || undefined : undefined,
          reason: `Read from the website's styling${fonts ? ` (${fonts})` : ''}. The editor can only draw fonts it embeds, so each is matched to the nearest embedded font (${[...new Set([rec.heading?.nearest, rec.body?.nearest].filter(Boolean))].join(', ')}); the website's own font files are not used. The same font is drawn in the preview and the exported video.${hType.weight || bType.weight || hType.style || bType.style ? ' The weight and style follow the website where the font ships them.' : ''}${adjusted.length ? ` ${adjusted.join('; ')}.` : ''}${caption ? ` Captions will use ${caption}.` : ''}`,
          ...(already ? { note: 'The video already has brand fonts. Tick to replace them.' } : {}),
          action: {
            type: 'brandFont', heading: hId ?? undefined, body: bId ?? undefined, ...(caption ? { caption } : {}),
            ...(hId && hType.weight ? { headingWeight: hType.weight } : {}), ...(bId && bType.weight ? { bodyWeight: bType.weight } : {}),
            ...(hId && hType.style ? { headingStyle: hType.style } : {}), ...(bId && bType.style ? { bodyStyle: bType.style } : {}),
          },
        })
      }
    }
  }
  const tone = clean(profile?.brand?.tone_of_voice) || clean(profile?.brand?.personality)
  if (tone) push({ id: 'brand.tone', group: 'brand', label: 'Tone of voice (inferred)', proposed: tone, status: 'info', selectedByDefault: false, reason: 'Inferred from the wording of the site, not stated by the business. Pick a tone in the Tone box above to have the lines below written in it.', action: { type: 'copy', text: tone } })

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
  // The featured item steers which benefits come first and whether a purchase or a booking action leads: the person's own list when they
  // typed one, else the product or service this plan features.
  const chosenFirst = [...chosenProducts, ...chosenServices].map((i) => i.name).filter(Boolean).slice(0, 1).join(', ')
  // The item the customer featured wins over the form's product/service (often an auto-filled list of everything the site sells); with none featured the form's value is used.
  const featuredNames = chosenFirst || ((ctx.client.productService ?? '').trim() ? ctx.client.productService : '')
  const own = suggestText(profile, { ...ctx.client, productService: featuredNames || undefined }, now)
  const ownText = (field: 'headline' | 'callToAction' | 'offer') => own.find((t) => t.field === field)
  const first = chosenProducts[0] ?? chosenServices[0]
  const isService = !chosenProducts[0] && Boolean(chosenServices[0])
  const itemName = first ? clean(first.name) : ''
  const templates: PlanAlternative[] = []
  if (itemName) templates.push({ label: isService ? `Learn more about ${itemName}` : `Explore ${itemName}`, text: isService ? `Learn more about ${itemName}` : `Explore ${itemName}`, sourceUrl: first?.source_url })
  if (businessName) templates.push({ label: `Discover ${businessName}`, text: `Discover ${businessName}` })
  const oh = ownText('headline')
  const offerNow = clean(ctx.client.offer) || ownText('offer')?.text
  const tc = ctx.tone
    ? toneContent(ctx.tone, { business: businessName, item: itemName, isService, offer: offerNow, website, location: ctx.client.location })
    : null
  const toneWhy = tc ? `Written in the ${toneLabel(tc.tone).toLowerCase()} tone you chose, using only facts from the website. Edit it freely.` : ''
  if (roleIds.has('headline') || roleIds.has('product') || roleIds.has('service')) {
    const toneLead = tc?.headline[0] ? { label: tc.headline[0], text: tc.headline[0], sourceUrl: first?.source_url } : undefined
    const lead = toneLead ?? templates[0]
    const proposed = lead?.text ?? oh?.text
    const slogan = clean(profile?.brand?.slogan)
    const sloganAlt: PlanAlternative[] = slogan && slogan !== proposed && slogan !== oh?.text ? [{ label: `Their slogan: ${slogan}`, text: slogan, sourceUrl: profile?.about_source_url ?? undefined }] : []
    const toneAlts: PlanAlternative[] = (tc?.headline ?? []).slice(1).map((t) => ({ label: t, text: t }))
    const alts: PlanAlternative[] = [...(oh && oh.text !== proposed ? [{ label: oh.text, text: oh.text, sourceUrl: oh.sourceUrl }] : []), ...sloganAlt, ...toneAlts, ...templates.filter((t) => t.text !== proposed)]
    fieldItem('text.headline', 'text', 'Headline', 'ctaHeadline', proposed, lead?.sourceUrl ?? oh?.sourceUrl ?? profile?.about_source_url ?? undefined, toneLead ? toneWhy : lead ? 'A plain line built from the item you chose.' : 'The business’s own wording.', { layer: 'headline', alternatives: alts.filter((a, i, all) => all.findIndex((b) => b.text === a.text) === i) })
  }
  if (roleIds.has('offer')) {
    const o = ownText('offer')
    const toned = o?.text && tc?.promo[0] ? tc.promo[0] : undefined
    // A video with no supporting-line layer (a product showcase) has nowhere else to show what the chosen item costs: its own published price leads this
    // layer, and the business's offer is the first alternative. A page that published no price for the item changes nothing.
    const pl = first ? priceLine(first) : ''
    const noTagline = Boolean(ctx.layerKinds) && !ctx.layerKinds!.includes('tagline')
    if (noTagline && first && pl) {
      const wide = toned ?? o?.text
      const itemPrice = `${itemName} from ${pl}`
      fieldItem('text.offer', 'text', 'Promotional message', 'offer', itemPrice, first.source_url, `${itemName}’s own published price. The business’s offer is listed as an alternative.`, { layer: 'offer', alternatives: wide ? [{ label: `The business’s offer: ${o?.text ?? wide}`, text: toned ? (o?.text ?? wide) : wide, sourceUrl: o?.sourceUrl }] : undefined })
    } else {
    fieldItem('text.offer', 'text', 'Promotional message', 'offer', toned ?? o?.text, o?.sourceUrl, toned ? `${toneWhy} The offer itself is the business’s published wording.` : 'A published offer that has not expired.', { layer: 'offer', alternatives: toned && o?.text ? [{ label: `As published: ${o.text}`, text: o.text, sourceUrl: o.sourceUrl }] : undefined })
    }
  }
  if (first && (priceLine(first) || clean(first.description))) {
    const line = [itemName, priceLine(first) ? `from ${priceLine(first)}` : ''].filter(Boolean).join(' ')
    // The chosen item's own price rides along with its description, so a product or service video shows what it costs. A page that published
    // no price adds nothing. The business-wide offer keeps the promotional line.
    const pl = priceLine(first)
    const priceTail = pl ? ` From ${pl}` : ''
    const support = clean(first.description) ? `${clean(first.description).slice(0, Math.max(40, 140 - priceTail.length)).trim()}${priceTail}` : line
    fieldItem('text.support', 'text', 'Supporting line', 'brandDescription', support, first.source_url, clean(first.description) ? 'The item’s own description.' : 'The item’s published price.', { layer: 'tagline' })
  } else if (!clean(ctx.client.brandDescription) && clean(profile?.brand?.messaging)) {
    fieldItem('text.support', 'text', 'Supporting line', 'brandDescription', profile?.brand?.messaging ?? '', profile?.about_source_url ?? undefined, 'The business’s own description.', { layer: 'tagline', alternatives: (tc?.subheadline ?? []).map((t) => ({ label: t, text: t })) })
  } else if (tc?.subheadline[0]) {
    fieldItem('text.support', 'text', 'Supporting line', 'brandDescription', tc.subheadline[0], profile?.about_source_url ?? (website || undefined), toneWhy, { layer: 'tagline', alternatives: tc.subheadline.slice(1).map((t) => ({ label: t, text: t })) })
  }
  if (roleIds.has('cta') || roleIds.has('closingScene')) {
    const c = ownText('callToAction')
    const altCtas: PlanAlternative[] = []
    if (website) altCtas.push({ label: `Visit ${website.replace(/^https?:\/\//, '').replace(/\/$/, '')}`, text: `Visit ${website.replace(/^https?:\/\//, '').replace(/\/$/, '')}` })
    if (businessName) altCtas.push({ label: `Contact ${businessName}`, text: `Contact ${businessName}` })
    const toneCtas: PlanAlternative[] = (tc?.cta ?? []).map((t) => ({ label: t, text: t }))
    const proposed = c?.text ?? toneCtas[0]?.text ?? altCtas[0]?.text
    fieldItem('cta.text', 'cta', 'Call to action', 'callToAction', proposed, c?.sourceUrl ?? (toneCtas[0] ? website || profile?.about_source_url || undefined : undefined), c ? 'The business’s own booking, shop or contact link text.' : toneCtas[0] ? toneWhy : 'A plain line from the website address.', { layer: 'cta', alternatives: [...toneCtas, ...altCtas].filter((a, i, all) => a.text !== proposed && all.findIndex((b) => b.text === a.text) === i) })
  }
  if (roleIds.has('phone')) {
    const found2 = clean(profile?.phone?.value)
    if (found2 && digits(found2) !== digits(ctx.client.phone)) fieldItem('cta.phone', 'cta', 'Phone number', 'phone', found2, profile?.about_source_url ?? undefined, 'Published on the website.', { compare: (a, b) => digits(a) === digits(b) })
  }

  // ── Backgrounds and the opening and closing frames, from the existing slot recommender ──────
  const wantSections: SuggestedSection[] = []
  if (roleIds.has('background')) wantSections.push('brand', 'firstFrame')
  if (roleIds.has('closingScene')) wantSections.push('lastFrame')
  // The call to action can carry a brand graphic (the logo or a brand image) beside its text.
  if (roleIds.has('cta')) wantSections.push('ctaGraphic')
  const recs = recommendAssets(ctx.assets, { productService: chosenNames.join(', ') || ctx.client.productService, sections: wantSections, perSection: 3, videoAspect: ctx.videoAspect })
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
      reason: a ? [readableReason(a, top.reasons.slice(0, 1)), top.fit?.note].filter(Boolean).join('. ') : reasonFallback,
      alternatives: rest.slice(0, 2).map((r) => { const b = byId.get(r.assetId); return { label: b ? readableReason(b, r.reasons.slice(0, 1)) : 'Other photo', assetId: r.assetId, sourceUrl: b?.sourcePage || b?.sourceUrl } }),
      action: { type: 'asset', assetId: top.assetId, section },
      ...(conflict ? { note: 'This slot already has a photo. Tick to add this one too.' } : {}),
    })
  }
  frameItem('brand', 'backgrounds', 'Background photo', 'Storefront, interior or work photo')
  frameItem('firstFrame', 'opening', 'Opening scene', 'Suits an opening scene')
  frameItem('lastFrame', 'closing', 'Closing scene', 'Suits a closing scene')
  frameItem('ctaGraphic', 'cta', 'Call-to-action graphic', 'Brand graphic for the call to action')
  if (roleIds.has('closingScene') && !ctx.showEndCard) push({ id: 'closing.endcard', group: 'closing', label: 'End screen', proposed: 'Turn on', current: 'Off', status: 'ready', selectedByDefault: true, reason: 'Shows the logo, name, call to action, phone and website at the end.', action: { type: 'endCard' } })

  // ── Customer proof: published reviews, quotes and success stories, only with permission and credit ──────
  const records = reviewRecords(profile)
  if (records.length > 0) {
    const aboutChosen = reviewsAbout(records, [...chosenProducts, ...chosenServices].map((p) => p.name ?? ''))
    const pool = [...aboutChosen, ...records.filter((r) => !aboutChosen.includes(r))].filter((r) => r.attributed)
    const unnamed = records.length - records.filter((r) => r.attributed).length
    for (const r of pool.slice(0, 3)) {
      const line = reviewLine(r)
      if (!line) continue
      const granted = Boolean(ctx.reviewPermissions?.[r.id])
      const current = clean(ctx.client.brandDescription)
      const conflict = granted && Boolean(current) && !same(current, line)
      push({
        id: `proof.review.${r.id}`, group: 'proof', label: r.kind === 'success_story' ? 'Customer story' : 'Customer review',
        proposed: line, sourceUrl: r.sourceUrl, current: conflict ? current : undefined,
        status: granted ? (conflict ? 'conflict' : 'ready') : 'info', selectedByDefault: false,
        reason: `${r.about ? `About ${r.about}. ` : ''}${r.date ? `Published ${r.date}. ` : ''}Their words, credited to ${r.author ?? 'the page they came from'}${typeof r.rating === 'number' ? `, with the rating the page showed (${r.rating})` : ''}. ${granted ? 'Permission confirmed; tick to put it on the video.' : 'Confirm permission to use it, then tick it.'}`,
        permission: { key: r.id, label: permissionLabel(r), granted },
        action: granted ? { type: 'client', patch: { brandDescription: line }, layer: 'tagline' } : { type: 'none' },
        ...(conflict ? { note: 'The video already has a supporting line. Tick to replace it.' } : {}),
      })
    }
    if (pool.length === 0 && unnamed > 0) push({ id: 'proof.unnamed', group: 'proof', label: 'Customer quotes', status: 'info', selectedByDefault: false, reason: `${unnamed} quote${unnamed === 1 ? ' was' : 's were'} found, but none says who said it, so they are not offered. A quote with no name is not used.`, action: { type: 'none' } })
  }
  const rating = ratingLine(profile)
  if (rating && profile?.rating_summary) {
    const current = clean(ctx.client.brandDescription)
    const conflict = Boolean(current) && !same(current, rating)
    push({
      id: 'proof.rating', group: 'proof', label: 'Published rating', proposed: rating, sourceUrl: profile.rating_summary.source_url, current: conflict ? current : undefined,
      status: conflict ? 'conflict' : 'ready', selectedByDefault: false,
      reason: 'The average the website itself publishes, worded as it states it. Not calculated or rounded here.',
      action: { type: 'client', patch: { brandDescription: rating }, layer: 'tagline' },
      ...(conflict ? { note: 'The video already has a supporting line. Tick to replace it.' } : {}),
    })
  }

  // ── Upcoming events and published questions: facts the site published, as text to review ─────────────────
  const events = upcomingEvents(profile, now)
  const hasOffer = items.some((i) => i.id === 'text.offer' && i.proposed)
  events.slice(0, 2).forEach((e, i) => {
    const current = clean(ctx.client.offer)
    // A promotional line can fill the video's offer slot only when it has one, nothing else is proposed for it, and it is empty.
    const fills = roleIds.has('offer') && !hasOffer && !current && i === 0
    push({
      id: `event.${i + 1}`, group: 'text', label: i === 0 ? 'Upcoming event' : 'Another upcoming event', proposed: e.line, sourceUrl: e.sourceUrl,
      status: fills ? 'ready' : 'info', selectedByDefault: false,
      reason: `${e.dated ? 'Listed on the website as not finished yet.' : 'The website gave no date for this event, so check it is still on before using it.'} ${fills ? 'Fills the promotional message, which has nothing else.' : 'Text to review; paste it into a promotional line, caption or the script.'}`,
      action: fills ? { type: 'client', patch: { offer: e.line }, layer: 'offer' } : { type: 'copy', text: e.line },
    })
  })
  const questions = faqLines(profile)
  if (questions.length > 0) {
    const text = questions.map((q) => q.line).join('\n')
    push({
      id: 'script.faq', group: 'script', label: 'Questions the website answers', proposed: questions.map((q) => q.line).join(' · '), sourceUrl: questions[0].sourceUrl,
      status: 'info', selectedByDefault: false,
      reason: 'The website’s own questions and answers, cut at a sentence end and never reworded. Text to review for a script, captions or the landing page; it is not spoken or generated here.',
      action: { type: 'copy', text },
    })
  }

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
  const scriptText = tc?.script || lines.join(' ')
  if (scriptText) {
    push({ id: 'script.lines', group: 'script', label: 'Script and caption lines', proposed: scriptText, status: 'info', selectedByDefault: false, reason: `${tc ? `${toneWhy} ` : ''}Built only from facts above. Edit it, then paste it into your script or captions. Creating speech or dubbing it uses credits and is never started from here.`, action: { type: 'copy', text: scriptText } })
  }
  if (tc) {
    if (tc.openingTitle) push({ id: 'opening.title', group: 'opening', label: 'Opening title', proposed: tc.openingTitle, status: 'info', selectedByDefault: false, reason: `${toneWhy} Text to review; paste it into the opening scene or headline.`, alternatives: tc.headline.slice(1, 3).map((t) => ({ label: t, text: t })), action: { type: 'copy', text: tc.openingTitle } })
    if (tc.closingMessage) push({ id: 'closing.message', group: 'closing', label: 'Closing message', proposed: tc.closingMessage, status: 'info', selectedByDefault: false, reason: `${toneWhy} Text to review; paste it into the closing scene or end screen.`, alternatives: tc.closing.slice(1, 3).map((t) => ({ label: t, text: t })), action: { type: 'copy', text: tc.closingMessage } })
    if (tc.caption.length) push({ id: 'script.captions', group: 'script', label: 'Caption suggestions', proposed: tc.caption.join(' · '), status: 'info', selectedByDefault: false, reason: `${toneWhy} Short lines for captions or text overlays.`, action: { type: 'copy', text: tc.caption.join('\n') } })
    if (tc.landing.headline) push({ id: 'landing.copy', group: 'landing', label: 'Landing-page messaging', proposed: [tc.landing.headline, tc.landing.subheadline].filter(Boolean).join(' — '), status: 'info', selectedByDefault: false, reason: `${toneWhy} Starting text for the landing page you create after the video is ready.`, action: { type: 'copy', text: [tc.landing.headline, tc.landing.subheadline].filter(Boolean).join('\n') } })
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
    // A photo can be prepared for the existing face-replacement and person-replacement tools only after a person says the one
    // pictured has agreed to appear. Until then it is information only; after it, ticking puts the photo in the "person" slot those
    // tools read. Nothing is replaced, generated or charged by doing so.
    for (const c of people.slice(0, 3)) {
      const key = `likeness:${c.assetId}`
      const granted = Boolean(ctx.reviewPermissions?.[key])
      push({
        id: `presenter.photo.${c.assetId}`, group: 'script', label: 'Photo for face or person replacement', proposed: c.label, sourceUrl: c.sourceUrl, assetId: c.assetId,
        status: granted ? 'ready' : 'info', selectedByDefault: false,
        reason: `${granted ? 'Permission confirmed. Tick to put this photo where the face and person replacement tools look for the person.' : 'Confirm that the person pictured has agreed to appear in this video, then tick it.'} For person replacement, check that the photo shows the whole person. Starting the replacement itself stays your choice and uses AI credits.${c.quality === 'small' ? ' This photo is small, so the result may look soft.' : ''}`,
        permission: { key, label: 'The person in this photo has agreed to appear in this video', granted },
        action: granted ? { type: 'asset', assetId: c.assetId, section: 'person' } : { type: 'none' },
      })
    }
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
  opening: 'Opening scene', closing: 'Closing scene', script: 'Script and voiceover', landing: 'Landing page', proof: 'Customer proof',
}
export const GROUP_ORDER: PlanGroup[] = ['brand', 'products', 'services', 'backgrounds', 'opening', 'text', 'cta', 'closing', 'proof', 'script', 'landing']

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

