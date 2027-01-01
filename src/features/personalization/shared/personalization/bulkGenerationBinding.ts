/**
 * The ONE per-repo file of the paid-generation wiring: binds `bulkGeneration.ts` to this repo's MuAPI client and model catalog.
 * remix-new-editor and OpenHiggsBolt carry identical copies except the import prefix of the two studio modules below.
 * It makes no call by itself: `createMuapiProvider` is invoked only by the ledger, after the spend authorization, the approved
 * request and the cost estimate have all passed (see bulkGeneration.ts).
 */
import { t2iModels, t2vModels } from '@ohb/packages/studio/src/models.js'
import type { GenerationProvider, ModelCatalogLike, ModelInfoLike } from './bulkGeneration'

/** Exact id match in the live catalog (the catalog's own `getModelById` falls back to another model; this must not). */
export const muapiCatalog: ModelCatalogLike = {
  find: (id, kind) => ((kind === 'image' ? t2iModels : t2vModels) as ModelInfoLike[]).find((m) => m.id === id) ?? null,
}

/** Model ids offered as suggestions in the approval panel. */
export const muapiModelIds = { image: (t2iModels as ModelInfoLike[]).map((m) => m.id), video: (t2vModels as ModelInfoLike[]).map((m) => m.id) }

export interface MuapiClientLike {
  generateImage(apiKey: string, params: Record<string, unknown>): Promise<{ url?: string; outputs?: string[] } | undefined>
  generateVideo(apiKey: string, params: Record<string, unknown>): Promise<{ url?: string; outputs?: string[] } | undefined>
}

/**
 * The real client, loaded only at the moment a request is actually sent. Personalization code must not bind the MuAPI image helpers at import
 * time (providerImportGuard.test.ts: image generation there is routed to OpenAI); Bulk Create's Hybrid / Full is the one approved exception, and
 * it can only get here after a spend authorization, an approved request and a passing estimate. A dynamic import keeps that explicit and keeps
 * the studio client out of the bundle until then.
 */
const lazyMuapiClient: MuapiClientLike = {
  generateImage: async (apiKey, params) => (await import('@ohb/packages/studio/src/muapi')).generateImage(apiKey, params as never) as never,
  generateVideo: async (apiKey, params) => (await import('@ohb/packages/studio/src/muapi')).generateVideo(apiKey, params as never) as never,
}

/** The customer's own MuAPI key and the real client. Without a saved key it refuses before any request. */
export function createMuapiProvider(getApiKey: () => string | null, client: MuapiClientLike = lazyMuapiClient): GenerationProvider {
  return async (request) => {
    const apiKey = getApiKey()
    if (!apiKey) throw new Error('No MuAPI key is saved in Settings')
    const aspect = request.params?.aspect_ratio
    const params = { ...request.params, model: request.model, prompt: request.prompt, ...(typeof aspect === 'string' ? { aspect_ratio: aspect } : {}) }
    const result = request.kind === 'image' ? await client.generateImage(apiKey, params) : await client.generateVideo(apiKey, params)
    const url = result?.url ?? result?.outputs?.[0]
    if (typeof url !== 'string' || !url) throw new Error('MuAPI returned no file')
    return { url }
  }
}
