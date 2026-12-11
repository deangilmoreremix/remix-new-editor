/**
 * One business's preview: the approved source video with THAT business's own logo, photos, headline and CTA drawn
 * on it, using the same free in-browser composition as step 4. Nothing here renders on a server or spends credits.
 *
 * Pure. The text layers of the person's current project are cleared for the preview, so a headline typed for another
 * customer is never drawn on this business; only what this business's plan holds is shown. A slot with no photo
 * stays empty rather than borrowing another business's.
 */
import type { AssetLibrary, ClientProfile, PersonalizationAsset, PersonalizationSource } from './types'
import type { PersonalizationPreviewSettings, PreviewInputProps, PreviewVideoRef } from './preview/types'
import type { BusinessPlanSummary } from './bulkPlans'
import type { BusinessPrep, SlotKey } from './bulkPrep'
import { buildPreviewInput } from './guided/buildPreviewInput'

const TEXT_KINDS = new Set(['headline', 'offer', 'cta', 'tagline', 'businessName'])

const asset = (id: string, role: PersonalizationAsset['role'], name: string, url: string, primary: boolean): PersonalizationAsset =>
  ({ id, role, name, url, isPrimary: primary, createdAt: '1970-01-01T00:00:00.000Z', uploadStatus: 'ready' })

/** The photo library for one business, from the photos its plan holds. Product scenes come in slot order. */
export function libraryForBusiness(prep: BusinessPrep | null | undefined): AssetLibrary {
  const pick = (key: SlotKey) => prep?.slots.find((s) => s.key === key)?.pick ?? null
  const logo = pick('logo')
  const products = (['product-1', 'product-2', 'product-3', 'service'] as const)
    .flatMap((k) => { const p = pick(k); return p ? [asset(`bp-${k}`, 'product_reference', p.label, p.url, false)] : [] })
  const opening = pick('opening')
  const closing = pick('closing')
  const logoAsset = logo ? asset('bp-logo', 'logo', logo.label, logo.url, true) : null
  return {
    identities: [], primaryIdentity: null,
    logos: logoAsset ? [logoAsset] : [], primaryLogo: logoAsset,
    products, brandReferences: [],
    firstFrame: opening ? asset('bp-first', 'first_frame', opening.label, opening.url, true) : null,
    lastFrame: closing ? asset('bp-last', 'last_frame', closing.label, closing.url, true) : null,
    ctaGraphic: null, audio: [], savedReferences: [],
  }
}

/** The customer form for one business, only from what its plan holds. */
export function clientFormForBusiness(plan: BusinessPlanSummary | null | undefined, name: string): Partial<ClientProfile> {
  return {
    businessName: plan?.name || name,
    website: plan?.website ?? '',
    phone: plan?.phone ?? '',
    offer: plan?.offer ?? '',
    ctaHeadline: plan?.headline ?? '',
    productService: plan?.product ?? plan?.service ?? '',
    callToAction: plan?.cta ?? '',
  }
}

export interface BusinessPreviewContext {
  source: PersonalizationSource | null
  previewSettings: PersonalizationPreviewSettings
  previewVideo: PreviewVideoRef | null
}

export function businessPreviewInput(ctx: BusinessPreviewContext, plan: BusinessPlanSummary | null | undefined, prep: BusinessPrep | null | undefined, name: string): PreviewInputProps {
  const settings: PersonalizationPreviewSettings = {
    ...ctx.previewSettings,
    layers: ctx.previewSettings.layers.map((l) => (TEXT_KINDS.has(l.kind) ? { ...l, text: undefined } : l)),
  }
  return buildPreviewInput({ source: ctx.source, previewSettings: settings, previewVideo: ctx.previewVideo, clientForm: clientFormForBusiness(plan, name), assets: libraryForBusiness(prep) })
}
