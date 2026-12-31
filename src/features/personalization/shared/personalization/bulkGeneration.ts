/**
 * Paid generation for Postmill Bulk Create (Hybrid and Full AI), built ON `planGeneration` / `createGenerationLedger`
 * (bulkVideoFactory.ts) and the bridge runner's `generate` hook (services/postmill/bridge/src/runner.ts).
 *
 *   Free    nothing here runs. The runner never calls `generate` in Free mode, and `generateForBatch` throws if it is asked to.
 *   Hybrid  ONE approved request. Its result is reused by every row that has no asset of its own (dedupe by fingerprint).
 *   Full    one request per row that has no asset of its own, built from the person's prompt template and that row's text.
 *           Identical prompts are sent once.
 *
 * Both paid modes need, before a single provider call:
 *   - a SpendAuthorization from the verified bridge token (maxJobs, maxSpendUsd; it can never come from a message);
 *   - the request the person approved IN SmartVideo (model, prompt, target field, unit price);
 *   - capability validation against the model catalog (the model exists for that kind, takes a prompt, supports the aspect ratio);
 *   - a cost estimate (jobs x the person's unit price). An unknown price blocks the run: it is never guessed;
 *   - estimated jobs <= maxJobs and estimated cost <= maxSpendUsd.
 * A failure stops the batch: it never falls back to a free or another paid route, and a failed call is never re-sent.
 * Requests run one at a time. A finished result is cached by fingerprint for the life of the hook, so starting the batch again
 * reuses it without a second charge.
 *
 * It owns no provider and no catalog: both are injected (the per-repo `bulkGenerationBinding.ts` binds MuAPI and the real
 * catalog), so the unit tests never touch a network. `spentUsd` is the estimate (calls x the stated unit price), not a bill.
 * This file is identical in remix-new-editor and OpenHiggsBolt.
 */
import {
  createGenerationLedger, fingerprint, isSafeMediaUrl, planGeneration, readCell,
  type FactoryMode, type FieldTarget, type GenerationPlan, type GenerationRequest, type MediaUrlOptions,
} from './bulkVideoFactory'

export type GenerationKind = 'image' | 'video'

/** Which video fields an asset of each kind may fill. */
export const GENERATION_TARGETS: Record<GenerationKind, readonly FieldTarget[]> = {
  image: ['productUrl', 'serviceUrl', 'logoUrl'],
  video: ['backgroundUrl'],
}

/** Row text a Full AI prompt may use as `{businessName}` etc. */
export const PROMPT_FIELDS = ['businessName', 'headline', 'offer', 'cta', 'phone', 'website', 'contactExtra'] as const
export type PromptField = typeof PROMPT_FIELDS[number]

export const MAX_PROMPT_CHARS = 2000

/** What the person approved in SmartVideo for this batch. The Postmill dialog cannot change it. */
export interface ApprovedGeneration {
  kind: GenerationKind
  model: string
  /** Hybrid: used as written. Full: a template, `{businessName}` etc. are filled from each row. */
  prompt: string
  /** The video field the generated asset fills for every row that has no value of its own. */
  target: FieldTarget
  /** USD per generated asset from the provider's price list. `null` = unknown, which blocks the run. */
  unitCostUsd: number | null
  aspectRatio?: string
  params?: Record<string, unknown>
}

export interface ModelInfoLike { id: string; inputs?: Record<string, { enum?: unknown[] } | undefined> }
export interface ModelCatalogLike { find(modelId: string, kind: GenerationKind): ModelInfoLike | null }

export interface SpendLimits { maxJobs: number; maxSpendUsd: number; authorizationId?: string }

export type GenerationProvider = (request: GenerationRequest & { fingerprint: string }, signal: AbortSignal) => Promise<{ url: string; costUsd?: number }>

type Row = Record<string, string>
type FieldMapLike = Record<string, FieldTarget | null>

export interface GenerationEstimate {
  mode: FactoryMode
  /** Rows that need an asset (no value in the target column). */
  rowsNeedingAsset: number
  /** Rows that bring their own asset and are never generated for. */
  rowsWithOwnAsset: number
  /** Unique provider requests after dedupe. */
  jobs: number
  /** `null` when the unit price is unknown. */
  estimatedCostUsd: number | null
  maxJobs: number
  maxSpendUsd: number
  /** Empty = the run may start. */
  blockers: string[]
}

/** One row's text for the prompt template. Missing = '' (reported as a blocker for Full). */
const fieldValue = (row: Row, fieldMap: FieldMapLike, field: FieldTarget): string => {
  const column = Object.entries(fieldMap).find(([, t]) => t === field)?.[0]
  return column ? readCell(row[column]).trim() : ''
}

const PLACEHOLDER = /\{([A-Za-z]+)\}/g
export const placeholdersOf = (prompt: string): string[] => [...new Set([...prompt.matchAll(PLACEHOLDER)].map((m) => m[1]))]

/** Fill a template from one row. Placeholders are replaced by the row's text only; nothing else in the prompt changes. */
export function fillPrompt(template: string, row: Row, fieldMap: FieldMapLike): string {
  return template.replace(PLACEHOLDER, (_, name: string) => (PROMPT_FIELDS as readonly string[]).includes(name) ? fieldValue(row, fieldMap, name as FieldTarget) : '').replace(/[ \t]+/g, ' ').trim()
}

/** Capability validation. Pure: the catalog is injected. Returns plain-words problems; empty = the model can do what was approved. */
export function validateApproved(approved: ApprovedGeneration, mode: 'hybrid' | 'full', catalog: ModelCatalogLike): string[] {
  const out: string[] = []
  if (approved.kind !== 'image' && approved.kind !== 'video') return ['The approved request has no valid asset type.']
  if (!approved.model) out.push('No AI model was chosen.')
  const model = approved.model ? catalog.find(approved.model, approved.kind) : null
  if (approved.model && !model) out.push(`The model “${approved.model}” is not available for ${approved.kind} generation.`)
  if (model?.inputs && !model.inputs.prompt) out.push(`The model “${approved.model}” does not take a text prompt.`)
  if (model?.inputs?.aspect_ratio?.enum && approved.aspectRatio && !model.inputs.aspect_ratio.enum.includes(approved.aspectRatio)) {
    out.push(`The model “${approved.model}” does not support the ${approved.aspectRatio} aspect ratio.`)
  }
  if (!GENERATION_TARGETS[approved.kind].includes(approved.target)) {
    out.push(`A generated ${approved.kind} cannot fill “${approved.target}”. Use ${GENERATION_TARGETS[approved.kind].join(', ')}.`)
  }
  const prompt = approved.prompt?.trim() ?? ''
  if (!prompt) out.push('The prompt is empty.')
  if (prompt.length > MAX_PROMPT_CHARS) out.push(`The prompt is longer than ${MAX_PROMPT_CHARS} characters.`)
  const names = placeholdersOf(prompt)
  const unknown = names.filter((n) => !(PROMPT_FIELDS as readonly string[]).includes(n))
  if (unknown.length) out.push(`Unknown prompt field${unknown.length > 1 ? 's' : ''}: ${unknown.map((n) => `{${n}}`).join(', ')}.`)
  if (mode === 'hybrid' && names.length) out.push('Hybrid reuses one asset for every row, so its prompt cannot use per-row fields like {businessName}. Use Full AI for one asset per row.')
  if (mode === 'full' && names.length === 0) out.push('Full AI makes one asset per row, so its prompt needs a row field such as {businessName}. Use Hybrid to reuse one asset.')
  return out
}

interface Planned {
  estimate: GenerationEstimate
  plan: GenerationPlan
  /** Index (into `rows`) -> request fingerprint, for rows that need an asset. */
  rowRequest: Map<number, string>
}

function planBatch(mode: FactoryMode, rows: Row[], fieldMap: FieldMapLike, approved: ApprovedGeneration | null, spend: SpendLimits | null, catalog: ModelCatalogLike): Planned {
  const none = (): GenerationPlan => planGeneration('free', 0, null, null)
  if (mode === 'free') {
    return { estimate: { mode, rowsNeedingAsset: 0, rowsWithOwnAsset: rows.length, jobs: 0, estimatedCostUsd: 0, maxJobs: 0, maxSpendUsd: 0, blockers: [] }, plan: none(), rowRequest: new Map() }
  }
  const limits = { maxJobs: spend?.maxJobs ?? 0, maxSpendUsd: spend?.maxSpendUsd ?? 0 }
  const blockers: string[] = []
  if (!spend) blockers.push('Paid generation needs an approved spend authorization from SmartVideo.')
  if (!approved) {
    blockers.push('No AI request was approved in SmartVideo for this batch. Approve the model, prompt, target field and unit price there first.')
    return { estimate: { mode, rowsNeedingAsset: rows.length, rowsWithOwnAsset: 0, jobs: 0, estimatedCostUsd: null, ...limits, blockers }, plan: none(), rowRequest: new Map() }
  }
  blockers.push(...validateApproved(approved, mode as 'hybrid' | 'full', catalog))
  // Only rows without an asset of their own are generated for.
  const need = rows.map((r, i) => (fieldValue(r, fieldMap, approved.target) ? -1 : i)).filter((i) => i >= 0)
  const counts = { rowsNeedingAsset: need.length, rowsWithOwnAsset: rows.length - need.length }
  if (need.length === 0) return { estimate: { mode, ...counts, jobs: 0, estimatedCostUsd: 0, ...limits, blockers }, plan: none(), rowRequest: new Map() }

  const params = { ...(approved.params ?? {}), ...(approved.aspectRatio ? { aspect_ratio: approved.aspectRatio } : {}) }
  const base = { kind: approved.kind, model: approved.model, params }
  const unit = approved.unitCostUsd !== null && Number.isFinite(approved.unitCostUsd) && approved.unitCostUsd >= 0 ? approved.unitCostUsd : null
  const approval = spend ? { approved: true, maxJobs: spend.maxJobs, maxSpendUsd: spend.maxSpendUsd } : null
  const rowRequest = new Map<number, string>()
  let plan: GenerationPlan
  if (mode === 'hybrid') {
    const shared: GenerationRequest = { ...base, prompt: approved.prompt.trim() }
    plan = planGeneration('hybrid', need.length, shared, null, { unitCostUsd: unit, approval })
    for (const i of need) rowRequest.set(i, plan.requests[0].fingerprint)
  } else {
    // Every row that needs an asset must have the text its prompt uses; a missing value is reported, never filled with a guess.
    const names = placeholdersOf(approved.prompt).filter((n) => (PROMPT_FIELDS as readonly string[]).includes(n))
    const lacking = need.filter((i) => names.some((n) => !fieldValue(rows[i], fieldMap, n as FieldTarget)))
    if (lacking.length) blockers.push(`${lacking.length} row${lacking.length > 1 ? 's' : ''} lack${lacking.length > 1 ? '' : 's'} text the prompt uses (first: row ${lacking[0] + 1}).`)
    // No rowKey: identical prompts share one fingerprint, so planGeneration sends them once.
    const requestFor = (k: number): GenerationRequest => ({ ...base, prompt: fillPrompt(approved.prompt, rows[need[k]], fieldMap) })
    plan = planGeneration('full', need.length, null, requestFor, { unitCostUsd: unit, approval })
    need.forEach((rowIndex, k) => rowRequest.set(rowIndex, fingerprint(requestFor(k))))
  }
  blockers.push(...plan.blockers.filter((b) => !blockers.includes(b)))
  return { estimate: { mode, ...counts, jobs: plan.uniqueRequests, estimatedCostUsd: plan.estimatedCostUsd, ...limits, blockers }, plan: { ...plan, blockers }, rowRequest }
}

/** The numbers the person sees before approving: jobs, estimated cost and the limits, plus every reason it cannot start. */
export function estimateBulkGeneration(input: { mode: FactoryMode; rows: Row[]; fieldMap: FieldMapLike; approved: ApprovedGeneration | null; spend: SpendLimits | null; catalog: ModelCatalogLike }): GenerationEstimate {
  return planBatch(input.mode, input.rows, input.fieldMap, input.approved, input.spend, input.catalog).estimate
}

export interface GenerationUsage {
  mode: 'hybrid' | 'full'
  model: string
  kind: GenerationKind
  target: FieldTarget
  rows: number
  rowsGenerated: number
  /** Unique requests planned (after dedupe). */
  requests: number
  /** Calls actually made to the provider in this run (a cached result is not a call). */
  providerCalls: number
  /** Results taken from an earlier run of the same request in this page session: no new call, no new charge. */
  reused: number
  /** Provider calls x the unit price the person stated. An estimate, not an invoice. */
  estimatedSpendUsd: number
  maxJobs: number
  maxSpendUsd: number
  authorizationId?: string
}

export type GenerateOutcome =
  | { ok: true; rows: Row[]; fieldMap: FieldMapLike; usage: GenerationUsage }
  | { ok: false; error: string; usage: GenerationUsage | null }

export interface GenerateDeps {
  catalog: ModelCatalogLike
  provider: GenerationProvider | null
  /** fingerprint -> url, kept by the caller across batches so a repeat start does not pay twice. */
  cache?: GenerationCache
  media?: MediaUrlOptions
  /** Called synchronously right BEFORE each provider call (never for a cached result) with the unit price the person stated: the write-ahead charge. */
  onProviderCall?: (unitCostUsd: number) => void
}

/**
 * Run an approved Hybrid/Full generation for one batch and return the rows with the generated asset URL filled in.
 * Never returns a partial batch: a failure ends the run and no row is rendered.
 */
export async function generateForBatch(
  input: { mode: FactoryMode; rows: Row[]; fieldMap: FieldMapLike; approved: ApprovedGeneration | null; spend: SpendLimits | null; signal: AbortSignal },
  deps: GenerateDeps,
): Promise<GenerateOutcome> {
  if (input.mode === 'free') throw new Error('Free Personalization mode makes no paid generation calls. Choose Hybrid or Full AI deliberately to generate.')
  const planned = planBatch(input.mode, input.rows, input.fieldMap, input.approved, input.spend, deps.catalog)
  const { estimate, plan } = planned
  const approved = input.approved
  const spend = input.spend
  if (estimate.blockers.length || !approved || !spend) {
    const cost = estimate.estimatedCostUsd === null ? 'unknown' : `$${estimate.estimatedCostUsd.toFixed(2)}`
    return { ok: false, error: `Nothing was generated. ${estimate.blockers[0] ?? 'Generation is not approved.'} (${estimate.jobs} job${estimate.jobs === 1 ? '' : 's'}, estimated cost ${cost}, approved up to ${estimate.maxJobs} jobs and $${estimate.maxSpendUsd.toFixed(2)}.)`, usage: null }
  }
  const usage: GenerationUsage = {
    mode: input.mode as 'hybrid' | 'full', model: approved.model, kind: approved.kind, target: approved.target, rows: input.rows.length, rowsGenerated: 0,
    requests: estimate.jobs, providerCalls: 0, reused: 0, estimatedSpendUsd: 0, maxJobs: spend.maxJobs, maxSpendUsd: spend.maxSpendUsd,
    ...(spend.authorizationId ? { authorizationId: spend.authorizationId } : {}),
  }
  const unit = approved.unitCostUsd ?? 0
  const urls = new Map<string, string>()
  if (plan.requests.length > 0) {
    if (!deps.provider) return { ok: false, error: 'Nothing was generated. No AI provider is connected in this build.', usage }
    const provider = deps.provider
    const cache = deps.cache
    // The cached result is served through the ledger like a call but is never sent to the provider again and costs nothing.
    const ledger = createGenerationLedger(plan, async (r) => {
      const request = r as GenerationRequest & { fingerprint: string }
      const hit = cache?.get(request.fingerprint)
      if (hit) { usage.reused++; return { url: hit, costUsd: 0 } }
      // Counted before the call: a failed submit, a reload in the middle of the request or a cancel all still count as spent.
      deps.onProviderCall?.(unit)
      usage.providerCalls++
      usage.estimatedSpendUsd = usage.providerCalls * unit
      const result = await provider(request, input.signal)
      cache?.set(request.fingerprint, result.url)
      return { url: result.url, costUsd: unit }
    }, { approved: true, maxJobs: spend.maxJobs, maxSpendUsd: spend.maxSpendUsd })
    let done = 0
    for (const request of plan.requests) {
      if (input.signal.aborted) return { ok: false, error: `Cancelled. ${done} of ${plan.requests.length} assets were generated before it stopped; nothing was rendered.`, usage }
      try {
        const { url } = await ledger.run(request)
        if (!isSafeMediaUrl(url, deps.media)) throw new Error('the provider returned a URL that is not a public https address')
        urls.set(request.fingerprint, url)
        done++
      } catch (e) {
        const why = e instanceof Error ? e.message : 'the provider failed'
        const spent = `$${usage.estimatedSpendUsd.toFixed(2)}`
        return { ok: false, error: `Generation stopped after ${done} of ${plan.requests.length} assets (${why}). Nothing was rendered and nothing else was sent; about ${spent} was spent. Assets already made are kept for a retry.`, usage }
      }
    }
  }
  // Fill the target column. A row that already had its own asset is untouched.
  const column = Object.entries(input.fieldMap).find(([, t]) => t === approved.target)?.[0] ?? `__generated_${approved.target}`
  const fieldMap: FieldMapLike = { ...input.fieldMap, [column]: approved.target }
  const rows = input.rows.map((row, i) => {
    const fp = planned.rowRequest.get(i)
    const url = fp ? urls.get(fp) : undefined
    if (url) usage.rowsGenerated++
    return url ? { ...row, [column]: url } : { ...row }
  })
  return { ok: true, rows, fieldMap, usage }
}

/** A fingerprint -> asset URL memory. A `Map` fits; `createStorageGenerationCache` keeps it across a page reload. */
export interface GenerationCache { get(key: string): string | undefined; set(key: string, url: string): unknown }

export interface BulkGenerateOptions {
  /** The request the person approved in SmartVideo right now (read at start time), or null if none. */
  getApproved: () => ApprovedGeneration | null
  catalog: ModelCatalogLike
  provider: GenerationProvider | null
  media?: MediaUrlOptions
  /** Where finished assets are remembered (default: memory, for the life of the hook). A durable one lets a reloaded page reuse what was already paid for. */
  cache?: GenerationCache
  /** Called with the usage of every run (also failed ones that made calls), for the batch record and the usage report. */
  onUsage?: (usage: GenerationUsage, ctx: { mode: 'hybrid' | 'full' }) => void
  /**
   * Gives back what the approved maximum did not use (bulkSpendSettle.ts). One authorization covers ONE paid batch: when its paid step is over
   * (it made provider calls, finished from the cache, was refused or was cancelled) the authorization is closed and settled with what was
   * charged, and a further paid run on it is refused until the person approves again.
   */
  settle?: {
    begin(authorizationId: string): void
    charge(authorizationId: string, usd: number): void
    isClosed(authorizationId: string): boolean
    finish(authorizationId: string): Promise<void>
  }
}

export const SPEND_ALREADY_USED = 'This spend approval was already used for a batch. Approve again in SmartVideo to start another paid batch.'

/** The bridge runner's `generate` hook. */
export function createBulkGenerate(options: BulkGenerateOptions) {
  const cache: GenerationCache = options.cache ?? new Map<string, string>()
  return async (ctx: { mode: 'hybrid' | 'full'; rows: Row[]; fieldMap: FieldMapLike; spend: { maxJobs: number; maxSpendUsd: number; authorizationId?: string }; signal: AbortSignal }):
    Promise<{ ok: true; rows: Row[]; fieldMap: FieldMapLike; usage: GenerationUsage } | { ok: false; error: string }> => {
    const id = ctx.spend.authorizationId
    const settle = id ? options.settle : undefined
    if (settle && id && settle.isClosed(id)) return { ok: false, error: SPEND_ALREADY_USED }
    if (settle && id) settle.begin(id)
    let outcome: GenerateOutcome
    try {
      outcome = await generateForBatch(
        { mode: ctx.mode, rows: ctx.rows, fieldMap: ctx.fieldMap, approved: options.getApproved(), spend: ctx.spend, signal: ctx.signal },
        { catalog: options.catalog, provider: options.provider, cache, media: options.media, ...(settle && id ? { onProviderCall: (unit: number) => settle.charge(id, unit) } : {}) },
      )
    } catch (e) {
      // Something threw after a call may have been sent: the write-ahead charges stand, the authorization is closed and settled with them.
      if (settle && id) await settle.finish(id).catch(() => undefined)
      throw e
    }
    if (outcome.usage) options.onUsage?.(outcome.usage, { mode: ctx.mode })
    // The bridge runner starts a batch id once (a refused start also uses it up) and a token is bound to one batch id, so this authorization can
    // start nothing else: whatever it did not spend (a refused or cancelled run spent nothing) is given back.
    if (settle && id) await settle.finish(id).catch(() => undefined)
    return outcome.ok ? { ok: true, rows: outcome.rows, fieldMap: outcome.fieldMap, usage: outcome.usage } : { ok: false, error: outcome.error }
  }
}

const CACHE_KEY = 'smartvideo.bulkGeneration.cache.v1'
const CACHE_MAX = 500
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void }

/**
 * A durable `GenerationCache` over localStorage/sessionStorage-like storage, so a reloaded page that restarts the same paid batch reuses the
 * assets it already paid for instead of paying again. Holds only fingerprint -> public asset URL (no prompt, no key), at most 500 entries, each
 * for 24 hours (a provider URL may expire). Any storage failure degrades to a memory-only cache; it never throws.
 */
export function createStorageGenerationCache(storage: StorageLike | null | undefined, now: () => number = Date.now): GenerationCache {
  const memory = new Map<string, { url: string; at: number }>()
  try {
    const raw = storage?.getItem(CACHE_KEY)
    const parsed = raw ? JSON.parse(raw) as unknown : null
    if (Array.isArray(parsed)) for (const e of parsed) if (Array.isArray(e) && typeof e[0] === 'string' && e[1] && typeof e[1].url === 'string' && typeof e[1].at === 'number') memory.set(e[0], e[1])
  } catch { /* unreadable: start empty */ }
  const fresh = (e: { at: number }) => now() - e.at < CACHE_TTL_MS
  return {
    get: (key) => { const e = memory.get(key); return e && fresh(e) ? e.url : undefined },
    set: (key, url) => {
      memory.set(key, { url, at: now() })
      for (const [k, e] of [...memory]) if (!fresh(e)) memory.delete(k)
      while (memory.size > CACHE_MAX) memory.delete(memory.keys().next().value as string)
      try { storage?.setItem(CACHE_KEY, JSON.stringify([...memory])) } catch { /* full or blocked: keep the in-memory copy */ }
    },
  }
}
