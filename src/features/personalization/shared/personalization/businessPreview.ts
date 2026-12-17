/**
 * One business's preview: the approved source video with THAT business's own logo, photos, headline and CTA drawn
 * on it, using the same free in-browser composition as step 4. Nothing here renders on a server or spends credits.
 *
 * Pure. The text layers of the person's current project are cleared for the preview, so a headline typed for another
 * customer is never drawn on this business; only what this business's plan holds is shown. A slot with no photo
 * stays empty rather than borrowing another business's.
 */
import type { AssetLibrary, ClientProfile, PersonalizationAsset, PersonalizationSource } from './types'
import type { PersonalizationPreviewSettings, PreviewInputProps, PreviewLayer, PreviewVideoRef } from './preview/types'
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

/**
 * A layer with everything that belongs to the project's own customer taken off it: its text, the text slots of a design, and any
 * picture set on it by hand (the main image and the extra collage pictures). A layer's own picture is drawn BEFORE the business's, so
 * left on, another customer's logo or product would show on this business, even where this business has no photo for that slot.
 * Position, size, animation and style are kept, so the preview still looks like the chosen video.
 */
export function layerForBusiness(layer: PreviewLayer): PreviewLayer {
  const next: PreviewLayer = { ...layer }
  if (TEXT_KINDS.has(layer.kind) || layer.kind === 'design') { next.text = undefined; next.textSlotOverrides = undefined }
  next.imageUrl = undefined
  next.imageUrls = undefined
  return next
}

export function businessPreviewInput(ctx: BusinessPreviewContext, plan: BusinessPlanSummary | null | undefined, prep: BusinessPrep | null | undefined, name: string): PreviewInputProps {
  const settings: PersonalizationPreviewSettings = {
    ...ctx.previewSettings,
    layers: ctx.previewSettings.layers.map(layerForBusiness),
    // Both draw text the project's own customer typed or had spoken (caption cues; the words of a lower third), over the frame
    // the same way a layer's text does, so they are left off here instead of showing on a different business.
    captions: undefined,
    libraryAnimations: undefined,
    // Footage the project's own customer brought in belongs to that customer's video, not to the business being previewed.
    clips: undefined,
  }
  return buildPreviewInput({ source: ctx.source, previewSettings: settings, previewVideo: ctx.previewVideo, clientForm: clientFormForBusiness(plan, name), assets: libraryForBusiness(prep) })
}
