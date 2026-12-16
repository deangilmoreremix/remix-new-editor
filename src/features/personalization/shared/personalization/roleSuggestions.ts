/**
 * "For this video": what each part of the chosen video could be replaced with, taken from the business's own
 * website. Pure and credit-free: same input, same output. Nothing here applies anything; each row carries a plain
 * action the panel runs only when the user clicks Use.
 *
 * What the roles come from: the video's own layers (logo, product image, headline, offer, call to action, end card)
 * and the choices the user made (a spokesperson, a script). Nothing looks at the pixels of the original footage, so a
 * part of the video that is not a layer cannot be detected, and the panel says so.
 *
 * Honesty rules, the same as profileSuggestions.ts:
 *  - A suggestion is the business's own wording or an image from its site, with the page it came from.
 *  - A role with nothing found says so. It is never filled with a placeholder.
 *  - A person is never chosen for a spokesperson. Likeness needs consent, so that row is always manual.
 *  - A value the user already set is shown as "set" and is replaced only when they choose to.
 *  - Expired offers are not suggested.
 */
import type { BeamBusinessProfile } from './beamProfileContent'
import { introOutroData, recommendAssets, suggestText, voiceoverVariables, type SuggestedSection } from './profileSuggestions'
import type { DiscoveredAsset } from './types'

export type VideoRoleId =
  | 'logo' | 'product' | 'service' | 'background' | 'spokesperson' | 'headline' | 'offer' | 'cta'
  | 'closingScene' | 'phone' | 'website' | 'brandColors' | 'voiceover'

export interface VideoRole { id: VideoRoleId; label: string; why: string }

export interface RoleInput {
  /** The video's layers; only visible ones count. */
  layers: ReadonlyArray<{ kind: string; visible?: boolean }>
  showEndCard: boolean
  /** A person, recast or talking photo is part of this video. */
  hasSpokesperson?: boolean
  /** The video has a script or voiceover. */
  hasVoiceover?: boolean
}

const LABEL: Record<VideoRoleId, string> = {
  logo: 'Company logo', product: 'Product photo', service: 'Service photo', background: 'Background scene',
  spokesperson: 'Spokesperson', headline: 'Headline', offer: 'Promotional message', cta: 'Call to action',
  closingScene: 'Closing scene', phone: 'Phone number', website: 'Website', brandColors: 'Brand colors', voiceover: 'Voiceover details',
}
const ORDER: VideoRoleId[] = ['logo', 'product', 'service', 'background', 'spokesperson', 'headline', 'offer', 'cta', 'closingScene', 'phone', 'website', 'brandColors', 'voiceover']

/** The roles this video has, in a fixed order, each with the reason it is listed. */
export function deriveVideoRoles(input: RoleInput): VideoRole[] {
  const kinds = new Set(input.layers.filter((l) => l.visible !== false).map((l) => l.kind))
  const has = (...k: string[]) => k.some((x) => kinds.has(x))
  const endCard = input.showEndCard || has('endCard')
  const why: Partial<Record<VideoRoleId, string>> = {}
  const on = new Set<VideoRoleId>(['background', 'brandColors'])
  why.background = 'Footage can be replaced by a photo of the business'
  why.brandColors = 'Every layer and the end card use the brand colors'
  if (has('logo') || endCard) { on.add('logo'); why.logo = has('logo') ? 'The video has a logo layer' : 'The end card shows the logo' }
  if (has('productImage')) { on.add('product'); why.product = 'The video has a product image layer' }
  if (has('serviceImage')) { on.add('service'); why.service = 'The video has a service image layer' }
  if (has('headline', 'tagline')) { on.add('headline'); why.headline = 'The video has a headline' }
  if (has('offer')) { on.add('offer'); why.offer = 'The video has an offer line' }
  if (has('cta')) { on.add('cta'); why.cta = 'The video has a call-to-action button' }
  if (endCard) {
    on.add('closingScene'); why.closingScene = 'The video ends on an end card'
    on.add('phone'); why.phone = 'The end card shows a phone number'
    on.add('website'); why.website = 'The end card shows the website'
  }
  if (input.hasSpokesperson) { on.add('spokesperson'); why.spokesperson = 'A person speaks in this video' }
  if (input.hasVoiceover) { on.add('voiceover'); why.voiceover = 'The script can use the business details' }
  return ORDER.filter((id) => on.has(id)).map((id) => ({ id, label: LABEL[id], why: why[id] ?? '' }))
}

/**
 * The roles of the video on screen, from its preview settings. One place, so the Simple and Advanced bulk panels build the same plan for the
 * same video. Nothing while no video is chosen (the panel then falls back to a standard layout).
 */
export function rolesOfPreview(
  settings: { layers: RoleInput['layers']; showEndCard: boolean; audioTracks?: ReadonlyArray<{ kind: string }> } | null | undefined,
  video: { kind?: string } | null | undefined,
): VideoRole[] | undefined {
  if (!settings) return undefined
  return deriveVideoRoles({
    layers: settings.layers,
    showEndCard: settings.showEndCard,
    hasSpokesperson: video?.kind === 'recast',
    hasVoiceover: (settings.audioTracks ?? []).some((t) => t.kind === 'voiceover'),
  })
}

export type RoleAction =
  | { type: 'asset'; assetId: string; section: SuggestedSection }
  | { type: 'text'; field: 'ctaHeadline' | 'callToAction' | 'offer'; text: string }
  | { type: 'client'; patch: { phone?: string } }
  | { type: 'none' }

export type RoleStatus =
  /** Something sourced is ready to use. */
  | 'suggested'
  /** The user already has a value here; the suggestion (if any) would replace it. */
  | 'set'
  /** Nothing usable was found on the website. */
  | 'nothing-found'
  /** Needs the user's own choice (a person). Never filled automatically. */
  | 'manual'

export interface RoleSuggestion {
  role: VideoRoleId
  label: string
  why: string
  status: RoleStatus
  /** What the video has now, as text. */
  current?: string
  /** What is suggested, as text. */
  suggestion?: string
  assetId?: string
  origin?: 'extracted' | 'composed' | 'website'
  sourceUrl?: string
  reasons?: string[]
  note?: string
  /** Other photos that suit this part, best first, including the one suggested. A person can pick any of them instead. */
  alternatives?: Array<{ assetId: string; label: string }>
  action: RoleAction
}

export interface SuggestContext {
  assets: readonly DiscoveredAsset[]
  profile: BeamBusinessProfile | null | undefined
  client: { businessName?: string; location?: string; productService?: string; phone?: string; website?: string; offer?: string; callToAction?: string; ctaHeadline?: string }
  /** Slots that already hold an image, so the row reads "set" instead of "suggested". */
  placed?: Partial<Record<SuggestedSection, boolean>>
  brandColors?: { primary?: string; accent?: string } | null
  now?: Date
}

const same = (a: string | undefined, b: string | undefined) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
const digits = (v: string | undefined) => (v ?? '').replace(/\D+/g, '')

export function suggestForRoles(roles: readonly VideoRole[], ctx: SuggestContext): RoleSuggestion[] {
  const now = ctx.now ?? new Date()
  const texts = suggestText(ctx.profile, ctx.client, now)
  const firstText = (field: 'headline' | 'callToAction' | 'offer') => texts.find((t) => t.field === field)
  const intro = introOutroData(ctx.assets, ctx.profile)
  const byId = new Map(ctx.assets.map((a) => [a.id, a]))

  const imageRow = (role: VideoRole, pool: readonly DiscoveredAsset[], section: SuggestedSection): RoleSuggestion => {
    const recs = recommendAssets(pool, { productService: ctx.client.productService, sections: [section], perSection: 4 })
    const rec = recs[0]
    const base = { role: role.id, label: role.label, why: role.why }
    if (!rec) return { ...base, status: 'nothing-found', note: 'No suitable photo was found on the website.', action: { type: 'none' } }
    const a = byId.get(rec.assetId)
    return {
      ...base, status: ctx.placed?.[section] ? 'set' : 'suggested', assetId: rec.assetId,
      suggestion: a?.relatedName || a?.altText || 'Photo from the website', reasons: rec.reasons.slice(0, 2),
      origin: 'website', sourceUrl: a?.sourcePage || a?.sourceUrl, action: { type: 'asset', assetId: rec.assetId, section },
      ...(recs.length > 1 ? { alternatives: recs.map((r) => { const x = byId.get(r.assetId); return { assetId: r.assetId, label: x?.relatedName || x?.altText || 'Photo from the website' } }) } : {}),
    }
  }

  const textRow = (role: VideoRole, field: 'headline' | 'callToAction' | 'offer', target: 'ctaHeadline' | 'callToAction' | 'offer', current: string | undefined): RoleSuggestion => {
    const base = { role: role.id, label: role.label, why: role.why, current: (current ?? '').trim() || undefined }
    const t = firstText(field)
    if (!t) return { ...base, status: base.current ? 'set' : 'nothing-found', note: base.current ? undefined : 'Nothing usable was found on the website.', action: { type: 'none' } }
    const already = same(current, t.text)
    return {
      ...base, status: already || base.current ? 'set' : 'suggested', suggestion: t.text,
      origin: t.origin, sourceUrl: t.sourceUrl, action: already ? { type: 'none' } : { type: 'text', field: target, text: t.text },
    }
  }

  const out: RoleSuggestion[] = []
  for (const role of roles) {
    const base = { role: role.id, label: role.label, why: role.why }
    switch (role.id) {
      case 'logo': out.push(imageRow(role, ctx.assets, 'logo')); break
      case 'product': out.push(imageRow(role, ctx.assets.filter((a) => a.category === 'product'), 'products')); break
      case 'service': out.push(imageRow(role, ctx.assets.filter((a) => a.category === 'service'), 'products')); break
      case 'background': out.push(imageRow(role, ctx.assets, 'brand')); break
      case 'closingScene': {
        const row = imageRow(role, ctx.assets, 'lastFrame')
        out.push(row)
        break
      }
      case 'spokesperson':
        out.push({ ...base, status: 'manual', note: 'People are never picked automatically. Choose one of your saved identities (permission on file).', action: { type: 'none' } })
        break
      case 'headline': out.push(textRow(role, 'headline', 'ctaHeadline', ctx.client.ctaHeadline)); break
      case 'offer': out.push(textRow(role, 'offer', 'offer', ctx.client.offer)); break
      case 'cta': out.push(textRow(role, 'callToAction', 'callToAction', ctx.client.callToAction)); break
      case 'phone': {
        const found = (ctx.profile?.phone?.value ?? '').trim()
        const current = (ctx.client.phone ?? '').trim() || undefined
        if (!found) { out.push({ ...base, current, status: current ? 'set' : 'nothing-found', note: current ? undefined : 'No phone number was found on the website.', action: { type: 'none' } }); break }
        const already = digits(found) === digits(current)
        out.push({
          ...base, current, suggestion: found, origin: 'website', sourceUrl: ctx.profile?.about_source_url ?? undefined,
          status: already || current ? 'set' : 'suggested', action: already ? { type: 'none' } : { type: 'client', patch: { phone: found } },
          note: already ? undefined : current ? 'Your number differs from the one on the website. Check which is right.' : undefined,
        })
        break
      }
      case 'website': {
        const current = (ctx.client.website ?? '').trim() || undefined
        out.push({ ...base, current, status: current ? 'set' : 'nothing-found', note: current ? 'This is the address you searched from.' : 'No website is set.', action: { type: 'none' } })
        break
      }
      case 'brandColors': {
        const c = ctx.brandColors
        const current = c?.primary || c?.accent ? [c.primary, c.accent].filter(Boolean).join(' · ') : undefined
        out.push({ ...base, current, status: current ? 'set' : 'nothing-found', note: 'Taken from the website when found. Change them in Style.', action: { type: 'none' } })
        break
      }
      case 'voiceover': {
        const vars = voiceoverVariables(ctx.profile, ctx.client, now)
        const names: Record<string, string> = { business_name: 'business name', service: 'service', location: 'location', offer: 'offer', phone: 'phone', call_to_action: 'call to action' }
        const list = Object.entries(vars).map(([k, v]) => `${names[k] ?? k}: ${v?.value ?? ''}`)
        out.push({ ...base, status: list.length ? 'suggested' : 'nothing-found', suggestion: list.length ? list.join(' · ') : undefined, note: list.length ? 'Available to your script as variables.' : 'No business details are available yet.', origin: 'website', action: { type: 'none' } })
        break
      }
    }
  }
  // The closing scene also lists what the end screen can show, so the user sees the whole picture.
  const closing = out.find((r) => r.role === 'closingScene')
  if (closing && (intro.lines.length > 0 || intro.callToAction)) closing.note = [closing.note, `End screen can show: ${[...intro.lines, intro.callToAction].filter(Boolean).join(' · ')}`].filter(Boolean).join(' ')
  return out
}

// ── End screen (the "outro") ─────────────────────────────────────────────────
// The end card already draws the logo, the business name, one call to action and the phone and website. So
// "personalizing" it means turning it on and filling those from the business's own site, never a new renderer.
// Hours are not drawn by the end card, so they are not claimed here.

export interface EndScreenChange {
  key: 'showEndCard' | 'logo' | 'phone' | 'callToAction'
  label: string
  from?: string
  to: string
  sourceUrl?: string
}

export interface EndScreenPlan {
  /** Every change, listed before anything is applied. Empty when the end screen is already complete. */
  changes: EndScreenChange[]
  /** What the end screen will show once applied (a short, readable list). */
  shows: string[]
  turnOn: boolean
  logoAssetId?: string
  patch: { phone?: string; callToAction?: string }
}

export function endScreenPlan(ctx: SuggestContext & { showEndCard: boolean; logoPlaced: boolean }): EndScreenPlan | null {
  const intro = introOutroData(ctx.assets, ctx.profile)
  const texts = suggestText(ctx.profile, ctx.client, ctx.now ?? new Date())
  const cta = texts.find((t) => t.field === 'callToAction')
  const foundPhone = (ctx.profile?.phone?.value ?? '').trim()
  const have = {
    phone: (ctx.client.phone ?? '').trim(), cta: (ctx.client.callToAction ?? '').trim(),
    name: (ctx.client.businessName ?? ctx.profile?.name ?? '').trim(), website: (ctx.client.website ?? '').trim(),
  }
  // Nothing to show on an end screen without at least a name or a logo.
  if (!have.name && !intro.logoAssetId && !ctx.logoPlaced) return null

  const changes: EndScreenChange[] = []
  const patch: EndScreenPlan['patch'] = {}
  if (!ctx.showEndCard) changes.push({ key: 'showEndCard', label: 'End screen', from: 'Off', to: 'On' })
  if (!ctx.logoPlaced && intro.logoAssetId) changes.push({ key: 'logo', label: 'Logo', to: 'Logo from the website', sourceUrl: ctx.assets.find((a) => a.id === intro.logoAssetId)?.sourcePage })
  if (!have.phone && foundPhone) { patch.phone = foundPhone; changes.push({ key: 'phone', label: 'Phone number', to: foundPhone, sourceUrl: ctx.profile?.about_source_url ?? undefined }) }
  if (!have.cta && cta) { patch.callToAction = cta.text; changes.push({ key: 'callToAction', label: 'Call to action', to: cta.text, sourceUrl: cta.sourceUrl }) }

  const shows = [
    ctx.logoPlaced || intro.logoAssetId ? 'logo' : '',
    have.name,
    patch.callToAction ?? have.cta,
    [patch.phone ?? have.phone, have.website].filter(Boolean).join(' · '),
  ].filter(Boolean)
  return { changes, shows, turnOn: !ctx.showEndCard, logoAssetId: !ctx.logoPlaced ? intro.logoAssetId : undefined, patch }
}

export interface VideoChange {
  /** Roles the person already filled in that the new video has no slot for. Their choices are kept (in the assets and the business details); this video just does not show them. */
  notSupported: VideoRole[]
  /** Roles the new video has that the old one did not. */
  newlyAvailable: VideoRole[]
  /** Roles both videos have, so what the person chose still applies. */
  kept: VideoRole[]
}

/**
 * What a change of source video means for what the person already chose. Nothing is removed or overwritten: this only reports which of their choices
 * the new video can show, which it cannot, and which new slots it adds. `held` lists the roles the person has actually filled in.
 */
export function compareVideoRoles(previous: readonly VideoRole[], next: readonly VideoRole[], held: ReadonlySet<VideoRoleId>): VideoChange {
  const before = new Set(previous.map((r) => r.id)), after = new Set(next.map((r) => r.id))
  return {
    notSupported: previous.filter((r) => held.has(r.id) && !after.has(r.id)),
    newlyAvailable: next.filter((r) => !before.has(r.id)),
    kept: next.filter((r) => before.has(r.id) && held.has(r.id)),
  }
}
