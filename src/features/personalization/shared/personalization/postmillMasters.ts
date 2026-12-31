/**
 * Masters for the Postmill Bulk Create video output.
 *
 * Bulk Create turns a spreadsheet into one personalized video per row, each cloned from ONE master: a video the customer
 * already made. The masters offered are the customer's own saved personalization projects (the table behind
 * /api/personalization/project, scoped to the signed-in person by the server) that carry a complete preview: layers, size,
 * and a durable background. The bridge sends only an id and a label to Postmill; the full `PreviewInputProps` stays here
 * and is rebuilt from the saved row each time a batch starts, so a master edited since the page opened is picked up.
 *
 * Nothing here renders, uploads or talks to Postmill. It is pure mapping plus two injectable loaders.
 */
import {
  isDurableMediaUrl,
  listProjects,
  loadProject,
  resolveRestoredAssetUrl,
  type PersonalizationProjectState,
} from './supabaseProjectPersistence'
import type { PreviewInputProps } from './preview/types'

export interface PostmillMaster { id: string; label: string }
export interface PostmillMasterCatalog {
  masters: PostmillMaster[]
  /** Rebuild the master's input props from its saved row; null when it is gone or no longer a usable master. */
  resolve(masterId: string): Promise<PreviewInputProps | null>
}
export interface MasterLoaders {
  list?: () => Promise<PersonalizationProjectState[]>
  load?: (projectId: string) => Promise<PersonalizationProjectState | null>
}

/** At most this many masters are offered (newest first, as the server lists them). */
export const MAX_MASTERS = 50
const IMAGE_URL = /\.(png|jpe?g|webp|gif|avif)(\?|#|$)/i
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function clean(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * A saved project as a master, or null when it cannot be one: no saved id, no preview, or no durable background (a
 * blob: / data: URL only exists in the tab that made it and could never render here).
 */
export function projectToMaster(state: PersonalizationProjectState | null | undefined): PreviewInputProps | null {
  if (!state?.id || !UUID.test(state.id)) return null
  const settings = state.previewSettings
  if (!settings || !Array.isArray(settings.layers) || !(settings.width > 0) || !(settings.height > 0)) return null

  const background = [state.previewVideo?.url, state.sourceMedia].find(isDurableMediaUrl) ?? null
  if (!background) return null
  const isImageSource = IMAGE_URL.test(background.split('?')[0] ?? '') && !state.previewVideo?.url
  const poster = [state.previewVideo?.poster, isImageSource ? background : null].find(isDurableMediaUrl) ?? null
  const assetUrl = (id: string | undefined) => (id ? resolveRestoredAssetUrl(id, state.assetUrls) : null)
  const audioUrl = [settings.audio?.url, state.previewVideo?.audioUrl].find(isDurableMediaUrl) ?? null

  return {
    videoUrl: isImageSource ? null : background,
    posterUrl: poster,
    isImageSource,
    audioUrl,
    settings,
    brand: {
      // Every row supplies its own business name; the master keeps only the copy it was saved with.
      businessName: '',
      headline: clean(state.ctaHeadline),
      offer: '',
      cta: clean(state.callToAction),
      phone: '',
      website: '',
      logoUrl: assetUrl(state.logoAssetIds?.[0]),
      productUrl: assetUrl(state.productAssetIds?.[0]),
      serviceUrl: assetUrl(state.productAssetIds?.[1]) ?? assetUrl(state.productAssetIds?.[0]),
    },
  }
}

export function masterLabel(state: PersonalizationProjectState): string {
  const base = clean(state.ctaHeadline) || clean(state.sourceDemoSlug) || 'Saved video'
  return `${base.slice(0, 60)} (${String(state.id).slice(0, 6)})`
}

/** Lists the customer's usable masters and returns a resolver for them. Never throws: a failed load is an empty catalog. */
export async function loadMasterCatalog(loaders: MasterLoaders = {}): Promise<PostmillMasterCatalog> {
  const list = loaders.list ?? listProjects
  const load = loaders.load ?? (async (id: string) => (await loadProject({ projectId: id })).data ?? null)
  let projects: PersonalizationProjectState[] = []
  try { projects = await list() } catch { projects = [] }

  const masters: PostmillMaster[] = []
  const seen = new Set<string>()
  for (const p of projects) {
    if (masters.length >= MAX_MASTERS) break
    if (!p?.id || seen.has(p.id) || !projectToMaster(p)) continue
    seen.add(p.id)
    masters.push({ id: p.id, label: masterLabel(p) })
  }

  return {
    masters,
    async resolve(masterId) {
      // The bridge only asks for an id it accepted: one this catalog offered, or the master of a stored batch being re-opened (the
      // newest-50 list no longer holds it once the batch's own rows were saved). Either way the row is loaded by id, scoped to the
      // signed-in person by the server, and must still pass projectToMaster.
      if (!UUID.test(masterId)) return null
      try { return projectToMaster(await load(masterId)) } catch { return null }
    },
  }
}
