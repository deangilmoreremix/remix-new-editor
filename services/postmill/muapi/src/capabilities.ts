/**
 * Model capability table and request validation for MuAPI generation.
 *
 * Source: `catalog.generated.ts`, generated from the two in-repo copies of MuAPI's model catalog (remix `src/lib/models.js`,
 * OpenHiggsBolt `packages/studio/src/models.js`). That is what the existing apps already send, NOT a live MuAPI check:
 *   - `declared-in-both-catalogs`: both copies agree. Still `liveVerified: false`.
 *   - `declared-in-one-catalog` / `catalogs-disagree`: UNVERIFIED. Refused unless the caller passes `allowUnverified`.
 * Nothing here has been verified against live MuAPI.
 */
import { CATALOG_ENTRIES } from './catalog.generated'
import type { GenerationOperation, RawCatalogEntry } from './catalogTypes'

export type { GenerationOperation } from './catalogTypes'

export type ModelVerification = 'declared-in-both-catalogs' | 'declared-in-one-catalog' | 'catalogs-disagree'

export type DurationRule = { kind: 'enum'; values: number[] } | { kind: 'range'; min: number; max: number; step: number }

export interface ModelCapability {
  id: string
  endpoint: string
  label: string
  provider?: string
  operation: GenerationOperation
  prompt: 'required' | 'optional' | 'none'
  image?: { field: string; asArray: boolean; max: number; optional: boolean; lastField?: string; endRequired: boolean }
  aspectRatios?: string[]
  resolutions?: string[]
  durations?: DurationRule
  fixedParameters?: Record<string, string | number | boolean>
  requiresRequestId: boolean
  verification: ModelVerification
  /** True for any model not declared identically by both catalogs. */
  unverified: boolean
  /** Always false: no model in this table has been checked against live MuAPI. */
  liveVerified: false
}

const ARRAY_FIELD = /(_list|_urls|images)$/
const VERIFICATION = { both: 'declared-in-both-catalogs', one: 'declared-in-one-catalog', conflict: 'catalogs-disagree' } as const

function toCapability(e: RawCatalogEntry): ModelCapability {
  const verification = VERIFICATION[e.v]
  const cap: ModelCapability = {
    id: e.id,
    endpoint: e.ep ?? e.id,
    label: e.label,
    provider: e.prov,
    operation: e.op,
    prompt: e.prompt,
    aspectRatios: e.ar,
    resolutions: e.res,
    fixedParameters: e.fixed,
    requiresRequestId: !!e.reqId,
    verification,
    unverified: e.v !== 'both',
    liveVerified: false,
  }
  if (e.img) {
    cap.image = {
      field: e.img.field,
      asArray: ARRAY_FIELD.test(e.img.field),
      max: e.img.max ?? (ARRAY_FIELD.test(e.img.field) ? 10 : 1),
      optional: !!e.img.optional,
      lastField: e.img.lastField,
      endRequired: !!e.img.endRequired,
    }
  }
  if (e.dur) {
    cap.durations = 'enum' in e.dur ? { kind: 'enum', values: e.dur.enum } : { kind: 'range', min: e.dur.min, max: e.dur.max, step: e.dur.step ?? 1 }
  }
  return cap
}

// Keyed by operation + id: a few ids exist in more than one catalog list (e.g. an image model reused for text-to-video).
const BY_KEY = new Map<string, ModelCapability>()
const BY_ID = new Map<string, ModelCapability[]>()
for (const raw of CATALOG_ENTRIES) {
  const cap = toCapability(raw)
  BY_KEY.set(`${cap.operation}:${cap.id}`, cap)
  BY_ID.set(cap.id, [...(BY_ID.get(cap.id) ?? []), cap])
}

export function getModelCapability(modelId: string, operation?: GenerationOperation): ModelCapability | undefined {
  if (operation) return BY_KEY.get(`${operation}:${modelId}`)
  const all = BY_ID.get(modelId)
  return all && all.length === 1 ? all[0] : undefined
}

export function listModelCapabilities(filter: { operation?: GenerationOperation; includeUnverified?: boolean } = {}): ModelCapability[] {
  const out: ModelCapability[] = []
  for (const list of BY_ID.values()) {
    for (const cap of list) {
      if (filter.operation && cap.operation !== filter.operation) continue
      if (!filter.includeUnverified && cap.unverified) continue
      out.push(cap)
    }
  }
  return out.sort((a, b) => (a.operation + a.id).localeCompare(b.operation + b.id))
}

export const CATALOG_SUMMARY = (() => {
  const all = [...BY_KEY.values()]
  return {
    total: all.length,
    declaredInBoth: all.filter((c) => c.verification === 'declared-in-both-catalogs').length,
    unverified: all.filter((c) => c.unverified).length,
    liveVerified: 0,
  }
})()

// ---------------------------------------------------------------------------------------------------------------------

/** What a caller asks for. `params` carries extra scalar settings the model may accept; they never override validated fields. */
export interface GenerationRequest {
  model: string
  operation?: GenerationOperation
  prompt?: string
  /** Public https URLs: the source image(s) for image-to-image / image-to-video. */
  imageUrls?: string[]
  /** Optional last frame for models that take one. */
  lastImageUrl?: string
  aspectRatio?: string
  resolution?: string
  durationSeconds?: number
  params?: Record<string, string | number | boolean>
}

export interface ValidationOptions {
  /** Allow models that are not declared identically by both catalogs. Off by default. */
  allowUnverified?: boolean
}

export interface ValidatedGeneration {
  capability: ModelCapability
  endpoint: string
  /** The exact JSON body to POST to /api/v1/<endpoint>. */
  payload: Record<string, unknown>
  warnings: string[]
}

export type ValidationResult = { ok: true; value: ValidatedGeneration } | { ok: false; errors: string[]; warnings: string[] }

export const MAX_PROMPT_CHARS = 10_000 // sanity bound only; the catalog documents 4,000 for some models and nothing for most
const PARAM_NAME = /^[A-Za-z][A-Za-z0-9_]*$/
const RESERVED = new Set(['prompt', 'aspect_ratio', 'resolution', 'duration', 'model'])

/** A URL MuAPI can fetch: public https (same rule as the publish payload builders). */
export function isPublicHttpsUrl(url: unknown): url is string {
  if (typeof url !== 'string' || !url) return false
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== 'https:') return false
  const h = u.hostname.toLowerCase()
  if (h === 'localhost' || h.endsWith('.local') || h === '0.0.0.0' || h === '::1' || h === '[::1]') return false
  if (/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false
  return true
}

function durationOk(rule: DurationRule, d: number): boolean {
  if (!Number.isFinite(d)) return false
  if (rule.kind === 'enum') return rule.values.includes(d)
  if (d < rule.min || d > rule.max) return false
  return Number.isInteger((d - rule.min) / rule.step)
}

const describeDuration = (r: DurationRule) =>
  r.kind === 'enum' ? `one of ${r.values.join(', ')} seconds` : `${r.min} to ${r.max} seconds${r.step > 1 ? ` in steps of ${r.step}` : ''}`

export function validateGenerationRequest(req: GenerationRequest, opts: ValidationOptions = {}): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []
  if (!req || typeof req.model !== 'string' || !req.model) return { ok: false, errors: ['A model id is required.'], warnings }
  const cap = getModelCapability(req.model, req.operation)
  if (!cap) {
    const multi = BY_ID.get(req.model)
    if (multi && multi.length > 1 && !req.operation) {
      return { ok: false, errors: [`Model ${req.model} exists for several operations (${multi.map((m) => m.operation).join(', ')}); say which one.`], warnings }
    }
    return {
      ok: false,
      errors: [
        req.operation && BY_ID.has(req.model)
          ? `Model ${req.model} does not support ${req.operation}.`
          : `Unknown model ${req.model}: it is not in the model table, so its limits and price cannot be checked.`,
      ],
      warnings,
    }
  }
  if (cap.unverified && !opts.allowUnverified) {
    errors.push(`Model ${cap.id} is unverified (${cap.verification}); it is refused unless unverified models are explicitly allowed.`)
  } else if (cap.unverified) {
    warnings.push(`Model ${cap.id} is unverified (${cap.verification}).`)
  }

  const payload: Record<string, unknown> = {}

  // prompt
  const prompt = typeof req.prompt === 'string' ? req.prompt.trim() : ''
  if (cap.prompt === 'required' && !prompt) errors.push('A prompt is required for this model.')
  if (cap.prompt === 'none' && prompt) warnings.push('This model takes no prompt; the prompt is ignored.')
  if (prompt.length > MAX_PROMPT_CHARS) errors.push(`The prompt is ${prompt.length} characters; the limit is ${MAX_PROMPT_CHARS}.`)
  if (prompt && cap.prompt !== 'none') payload.prompt = prompt

  // fixed parameters (the model pins these; a different request value would be silently ignored or rejected)
  const fixed = cap.fixedParameters ?? {}
  const pinned = (name: string, value: unknown, label: string) => {
    if (name in fixed && value !== undefined && String(fixed[name]) !== String(value)) {
      errors.push(`${label} is fixed to ${String(fixed[name])} for this model (asked for ${String(value)}).`)
      return false
    }
    return true
  }

  // aspect ratio
  if (req.aspectRatio !== undefined) {
    if (cap.aspectRatios && !cap.aspectRatios.includes(req.aspectRatio)) {
      errors.push(`Aspect ratio ${req.aspectRatio} is not supported by ${cap.id} (supported: ${cap.aspectRatios.join(', ')}).`)
    } else if (!cap.aspectRatios) {
      errors.push(`${cap.id} declares no aspect ratio setting.`)
    } else payload.aspect_ratio = req.aspectRatio
  }

  // resolution
  if (req.resolution !== undefined) {
    if (!pinned('resolution', req.resolution, 'Resolution')) {
      /* reported */
    } else if (cap.resolutions && !cap.resolutions.includes(req.resolution)) {
      errors.push(`Resolution ${req.resolution} is not supported by ${cap.id} (supported: ${cap.resolutions.join(', ')}).`)
    } else if (!cap.resolutions && !('resolution' in fixed)) {
      errors.push(`${cap.id} declares no resolution setting.`)
    } else payload.resolution = req.resolution
  }

  // duration
  const isVideo = cap.operation === 'text-to-video' || cap.operation === 'image-to-video'
  if (req.durationSeconds !== undefined) {
    if (!isVideo) errors.push('Duration only applies to video models.')
    else if (!cap.durations) {
      errors.push(`${cap.id} declares no duration setting, so ${req.durationSeconds}s cannot be checked.`)
    } else if (!durationOk(cap.durations, req.durationSeconds)) {
      errors.push(`Duration ${req.durationSeconds}s is not supported by ${cap.id}: use ${describeDuration(cap.durations)}.`)
    } else payload.duration = req.durationSeconds
  }

  // images
  const urls = req.imageUrls ?? []
  const needsImage = cap.operation === 'image-to-image' || cap.operation === 'image-to-video'
  if (needsImage) {
    const img = cap.image
    if (!img) {
      errors.push(`${cap.id} does not declare which field takes the source image, so it cannot be called safely.`)
    } else {
      if (urls.length === 0 && !img.optional) errors.push(`${cap.id} needs a source image.`)
      if (urls.length > img.max) errors.push(`${cap.id} accepts at most ${img.max} image(s); ${urls.length} given.`)
      const bad = urls.filter((u) => !isPublicHttpsUrl(u))
      if (bad.length) errors.push('Every image must be a public https link (no blob:, data:, localhost or private hosts).')
      if (urls.length && !bad.length && urls.length <= img.max) payload[img.field] = img.asArray ? urls : urls[0]
      if (req.lastImageUrl !== undefined) {
        if (!img.lastField) errors.push(`${cap.id} takes no last frame.`)
        else if (!isPublicHttpsUrl(req.lastImageUrl)) errors.push('The last frame must be a public https link.')
        else if (img.lastField === img.field && img.asArray) {
          if (Array.isArray(payload[img.field])) payload[img.field] = [...(payload[img.field] as string[]), req.lastImageUrl]
        } else payload[img.lastField] = req.lastImageUrl
      } else if (img.endRequired) errors.push(`${cap.id} needs a last frame.`)
    }
  } else if (urls.length || req.lastImageUrl) {
    errors.push(`${cap.id} is a text-to-${isVideo ? 'video' : 'image'} model and takes no source image.`)
  }

  // fixed parameters are always sent so the payload is explicit
  for (const [k, v] of Object.entries(fixed)) if (!(k in payload)) payload[k] = v

  // extra scalar params: never override a validated field, plain names only (mirrors the existing client's extraParams rule)
  for (const [k, v] of Object.entries(req.params ?? {})) {
    if (!PARAM_NAME.test(k)) errors.push(`Parameter name "${k}" is not allowed.`)
    else if (RESERVED.has(k) || k in payload || k === cap.image?.field || k === cap.image?.lastField) errors.push(`Parameter "${k}" cannot be set through params.`)
    else if (!['string', 'number', 'boolean'].includes(typeof v) || (typeof v === 'number' && !Number.isFinite(v))) errors.push(`Parameter "${k}" must be a string, number or boolean.`)
    else payload[k] = v
  }

  if (errors.length) return { ok: false, errors, warnings }
  return { ok: true, value: { capability: cap, endpoint: cap.endpoint, payload, warnings } }
}
