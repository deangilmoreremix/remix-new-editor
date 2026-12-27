/**
 * A Bulk Create factory project (`FactoryProject`, bulkVideoFactory.ts) as ONE row for the host's existing saved-project store
 * (`POST /api/personalization/project`, `personalization_saved_projects`). The row has the exact shape the host's own `projectRowFromState`
 * writes and `projectStateFromRow` reads, so the saved project opens in the studio like any other and can itself be a master.
 *
 * Idempotency: the store mints its own row ids, so the factory project's stable id (`<masterId>:<fingerprint of the row's values>`, the same
 * for the same master and the same row values) is written into `source.id`, the one column the store can filter on BEFORE its row limit
 * (`personalization_saved_projects_list_by_source`). Finding that id again means the project already exists.
 */
export const FACTORY_ORIGIN_STUDIO = 'bulk-create-agent'
export const FACTORY_SOURCE_PREFIX = 'bulk:'
const MAX_ID = 300

export interface FactoryProjectInput { id: string; idempotencyKey: string; label: string; inputProps: unknown }

const str = (v: unknown, max = 500): string => (typeof v === 'string' ? v.slice(0, max) : '')
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** The `source.id` a factory project is stored under. Null when the id is not usable (empty or too long). */
export function factorySourceId(projectId: string): string | null {
  if (typeof projectId !== 'string' || !projectId.trim() || projectId.length > MAX_ID) return null
  return `${FACTORY_SOURCE_PREFIX}${projectId}`
}

export function factoryProjectRow(masterId: string, p: FactoryProjectInput) {
  const sourceId = factorySourceId(p.id)
  if (!sourceId) throw new Error('factory project id is not usable')
  const props = rec(p.inputProps)
  const brand = rec(props.brand)
  const video = str(props.videoUrl, 2048)
  const poster = str(props.posterUrl, 2048)
  const isImage = props.isImageSource === true
  const label = str(p.label, 200) || 'Bulk project'
  return {
    id: null as null,
    source: {
      id: sourceId, sourceType: 'bulk-create', slug: null, sourceMedia: video || null, sourceUrl: null, model: null, mode: 'free',
      originStudio: FACTORY_ORIGIN_STUDIO, viralRecordId: null, masterId: str(masterId, 80), idempotencyKey: str(p.idempotencyKey, 200), label,
    },
    client: {
      clientId: null, ctaHeadline: str(brand.headline, 200) || null, callToAction: str(brand.cta, 200) || null,
      businessName: str(brand.businessName, 200), offer: str(brand.offer, 400), phone: str(brand.phone, 60), website: str(brand.website, 300),
    },
    assets: {
      identityAssetIds: [], logoAssetIds: [], productAssetIds: [], brandReferenceAssetIds: [], firstFrameAssetId: null, lastFrameAssetId: null, ctaAssetId: null,
      assetUrls: {
        ...(str(brand.logoUrl, 2048) ? { logo: str(brand.logoUrl, 2048) } : {}),
        ...(str(brand.productUrl, 2048) ? { product: str(brand.productUrl, 2048) } : {}),
        ...(str(brand.serviceUrl, 2048) ? { service: str(brand.serviceUrl, 2048) } : {}),
      },
    },
    prompt: { original: '', personalized: '' },
    generation: {
      settings: {}, aiAssistState: {}, outputUrls: [],
      previewSettings: props.settings ?? null,
      previewVideo: video && !isImage ? { url: video, poster: poster || null, title: label, kind: 'source' } : null,
      guidedStep: null, viewMode: null,
    },
    outputType: 'prompt',
    mode: 'free',
    status: 'idle',
    errorMessage: null,
  }
}
