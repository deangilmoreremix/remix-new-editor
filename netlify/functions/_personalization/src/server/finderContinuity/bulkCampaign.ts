/**
 * Bulk personalization campaigns (feature 25), server side.
 *
 *  - validateBulkCampaign: request validation for creating a campaign (tiers 30 / 100 / 250 / 500).
 *  - drainTick: one pass of the scheduled drainer. It claims queued businesses, starts them on the Beam discovery
 *    worker, polls the running ones and saves each finished profile as the user's saved business.
 *
 * Pure: every database and worker call is injected, so concurrency, retry, timeout, cancel and reuse are unit-tested
 * without a server. Relative imports only, so this one file is copied unchanged into the Netlify bundle.
 *
 * It only gathers information. It never makes a video and never spends an AI credit.
 */
import { SAVED_PROFILE_SCHEMA_VERSION, coversRequest, hostOf, isProfileStale, refsFromAssets, snapshotProfile, type RequestScope } from '../../shared/personalization/savedProfile'
import { normalizeBeamAsset } from '../discoveryBeamPoll'
import type { BeamJobStatus } from '../discoveryBeamClient'

export const CAMPAIGN_TIERS = [30, 100, 250, 500] as const
export type CampaignTier = (typeof CAMPAIGN_TIERS)[number]
export type CampaignDepth = 'deep' | 'complete_profile'

type Result<T> = { ok: true; value: T } | { ok: false; error: string }
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const hasControl = (s: string) => /[\u0000-\u001f\u007f]/.test(s)
const clean = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string' || hasControl(v)) return null
  const t = v.trim().replace(/\s+/g, ' ')
  return t.length >= 1 && t.length <= max ? t : null
}
const optional = (v: unknown, max: number): string | undefined => (v === undefined || v === null || v === '' ? undefined : clean(v, max) ?? undefined)

export interface CampaignBusiness { name: string; website: string; host: string; category?: string; location?: string; phone?: string }
export interface CampaignInput { tier: CampaignTier; depth: CampaignDepth; businesses: CampaignBusiness[]; skipped: number }

/** A website that can be read: http(s) only. A bare domain gets https; any other scheme is refused, not rewritten. */
const normaliseWebsite = (raw: string): string | null => {
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) && !/^https?:\/\//i.test(raw)) return null
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  try {
    const u = new URL(withScheme)
    // A real site has a dotted host; "localhost" and single labels are never a business website.
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.toString() : null
  } catch { return null }
}

export function validateBulkCampaign(body: unknown): Result<CampaignInput> {
  if (!isRecord(body)) return { ok: false, error: 'Body must be a JSON object' }
  const tier = body.tier
  if (typeof tier !== 'number' || !(CAMPAIGN_TIERS as readonly number[]).includes(tier)) return { ok: false, error: `tier must be one of ${CAMPAIGN_TIERS.join(', ')}` }
  const depth = body.depth
  if (depth !== 'deep' && depth !== 'complete_profile') return { ok: false, error: 'depth must be deep or complete_profile' }
  if (!Array.isArray(body.businesses) || body.businesses.length < 1) return { ok: false, error: 'businesses must be a non-empty list' }
  // A little headroom for duplicates and unreadable rows, never an unbounded body.
  if (body.businesses.length > tier + 50) return { ok: false, error: `Select at most ${tier} businesses for this size` }

  const seen = new Set<string>()
  const businesses: CampaignBusiness[] = []
  let skipped = 0
  for (const raw of body.businesses) {
    if (!isRecord(raw)) { skipped += 1; continue }
    const name = clean(raw.name, 200)
    const websiteRaw = clean(raw.website, 500)
    const website = websiteRaw ? normaliseWebsite(websiteRaw) : null
    const host = website ? hostOf(website) : ''
    // A missing name or an unreadable website is skipped and counted, never guessed. The same site twice is crawled once.
    if (!name || !website || !host || seen.has(host)) { skipped += 1; continue }
    seen.add(host)
    businesses.push({
      name, website, host,
      category: optional(raw.category, 120), location: optional(raw.location, 200), phone: optional(raw.phone, 60),
    })
  }
  if (businesses.length === 0) return { ok: false, error: 'None of the selected businesses has a website to read' }
  if (businesses.length > tier) return { ok: false, error: `Select at most ${tier} businesses for this size` }
  return { ok: true, value: { tier: tier as CampaignTier, depth, businesses, skipped } }
}

// ------------------------------------------------------------------ drainer
export interface QueueItem {
  id: string
  clerk_user_id: string
  name: string
  website: string
  host: string
  category: string | null
  location: string | null
  phone: string | null
  depth: CampaignDepth
  status: string
  job_id: string | null
  attempts: number
  claimed_at: string | null
}

interface ExistingProfileRow { client_id: string; client: Record<string, unknown> | null; saved_profile: Record<string, unknown> | null }

/** A worker call that never answers must not stall the whole pass: give up after this long and treat it as a failed call. */
const WORKER_CALL_TIMEOUT_MS = 20_000
const withTimeout = <T,>(work: Promise<T>, ms: number, onTimeout: T): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => resolve(onTimeout), ms)
    work.then((v) => { clearTimeout(timer); resolve(v) }, (e) => { clearTimeout(timer); reject(e) })
  })

/** Ask the worker to stop a job, but never let that hold up finishing the item: a worker that does not answer is the very reason it expired. */
const cancelQuietly = async (deps: Pick<DrainDeps, 'cancelBeam'>, jobId: string): Promise<void> => {
  try { await withTimeout(deps.cancelBeam(jobId), WORKER_CALL_TIMEOUT_MS, undefined) } catch { /* the item is finished either way */ }
}

export interface DrainDeps {
  rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>
  select: (path: string) => Promise<unknown[]>
  startBeam: (req: { website_url: string; depth: CampaignDepth; job_id?: string }, correlationId: string) => Promise<{ jobId: string; error?: string }>
  beamStatus: (jobId: string, correlationId: string) => Promise<BeamJobStatus | { error: string }>
  cancelBeam: (jobId: string) => Promise<unknown>
  now: () => Date
  newId: () => string
}

export interface DrainOptions {
  /** Most items running at once across every user (the worker is shared). */
  maxRunning?: number
  /** Most items started in one tick. */
  maxStart?: number
  /** An item running longer than this is stopped and marked failed. */
  runningTimeoutMs?: number
  /** Tries per business (the first run counts). */
  maxAttempts?: number
}

export interface DrainSummary { started: number; finished: number; failed: number; reused: number; requeued: number; stillRunning: number; errors: string[] }

const asRows = (v: unknown): QueueItem[] => (Array.isArray(v) ? (v as QueueItem[]) : [])
const age = (iso: string | null, now: Date): number => (iso && Number.isFinite(Date.parse(iso)) ? now.getTime() - Date.parse(iso) : Number.POSITIVE_INFINITY)
const encode = (s: string) => encodeURIComponent(s)

/** The user's saved row for this host, if any (service-role read, scoped by user and host). */
async function existingProfile(deps: DrainDeps, item: QueueItem): Promise<ExistingProfileRow | null> {
  const rows = await deps.select(
    `personalization_business_profiles?clerk_user_id=eq.${encode(item.clerk_user_id)}&host=eq.${encode(item.host)}&select=client_id,client,saved_profile&limit=1`,
  )
  return (rows[0] as ExistingProfileRow | undefined) ?? null
}

/** A fresh saved profile that is at least as deep as the campaign asks for needs no new crawl. */
export function canReuse(existing: ExistingProfileRow | null, depth: CampaignDepth, now: Date, scope?: RequestScope): boolean {
  const sp = existing?.saved_profile as { schemaVersion?: number; savedAt?: string; depth?: string; assets?: unknown; sections?: string[]; categories?: string[] } | null | undefined
  if (!sp || sp.schemaVersion !== SAVED_PROFILE_SCHEMA_VERSION || typeof sp.savedAt !== 'string') return false
  // A profile saved before photo references existed is read once more so each business gets its own photos.
  if (!Array.isArray(sp.assets)) return false
  if (isProfileStale({ savedAt: sp.savedAt }, now)) return false
  // A snapshot of a filtered run (only some content asked for) does not stand in for a wider request. A campaign reads everything.
  if (!coversRequest(sp, scope)) return false
  return depth === 'deep' ? sp.depth === 'deep' || sp.depth === 'complete_profile' : sp.depth === 'complete_profile'
}

/** Saves a finished profile as the user's saved business (updating theirs for the same website, else creating one). */
/** The user already keeps the most saved businesses allowed (200); a new one cannot be added until some are removed. */
class SavedLimitError extends Error {}
const SAVED_BUSINESS_LIMIT = 200

async function saveProfile(deps: DrainDeps, item: QueueItem, profile: unknown, rawAssets?: unknown): Promise<boolean> {
  // The photos this website published, kept as small references so a later plan can pick them without a new crawl.
  const found = (Array.isArray(rawAssets) ? rawAssets : []).map((a) => normalizeBeamAsset(a as never)).filter((a): a is NonNullable<typeof a> => a !== null)
  const snap = snapshotProfile(profile as never, item.depth, item.website, deps.now(), refsFromAssets(found))
  if (!snap) return false
  const existing = await existingProfile(deps, item)
  if (!existing) {
    // Only a NEW business counts against the limit. Checked first, so a full list ends the item with a clear reason
    // instead of failing in the database and leaving the item holding one of the shared worker slots.
    const rows = asRows(await deps.select(`personalization_business_profiles?clerk_user_id=eq.${encode(item.clerk_user_id)}&select=client_id&limit=${SAVED_BUSINESS_LIMIT}`))
    if (rows.length >= SAVED_BUSINESS_LIMIT) throw new SavedLimitError('saved businesses full')
  }
  const nowIso = deps.now().toISOString()
  const base = existing?.client && typeof existing.client === 'object' ? existing.client : {
    audience: 'customer', businessName: item.name, name: '', industry: item.category ?? '', location: item.location ?? '',
    productService: '', offer: '', ctaHeadline: '', callToAction: '', phone: item.phone ?? '', website: item.website, brandDescription: '',
  }
  await deps.rpc('personalization_business_profiles_upsert', {
    p_clerk_user_id: item.clerk_user_id,
    p_client_id: existing?.client_id ?? `client-${deps.now().getTime()}-${deps.newId().slice(0, 6)}`,
    p_host: item.host,
    p_client: base,
    p_saved_profile: snap,
    p_schema_version: SAVED_PROFILE_SCHEMA_VERSION,
    p_client_updated_at: nowIso,
  })
  return true
}

const finish = (deps: DrainDeps, id: string, status: 'done' | 'failed' | 'cached', error: string | null, pages: number | null, assets: number | null) =>
  deps.rpc('personalization_bulk_item_finish', { p_item_id: id, p_status: status, p_error: error, p_pages: pages, p_asset_count: assets })

export async function drainTick(deps: DrainDeps, opts: DrainOptions = {}): Promise<DrainSummary> {
  const maxRunning = opts.maxRunning ?? 3
  const maxStart = opts.maxStart ?? 3
  const timeoutMs = opts.runningTimeoutMs ?? 25 * 60_000
  const maxAttempts = opts.maxAttempts ?? 2
  const out: DrainSummary = { started: 0, finished: 0, failed: 0, reused: 0, requeued: 0, stillRunning: 0, errors: [] }
  const note = (m: string) => { if (out.errors.length < 10) out.errors.push(m) }
  const corr = (id: string) => `bulk-${id.slice(0, 8)}`

  const failOrRetry = async (item: QueueItem, message: string) => {
    if (item.attempts < maxAttempts) { await deps.rpc('personalization_bulk_item_requeue', { p_item_id: item.id, p_error: message }); out.requeued += 1 }
    else { await finish(deps, item.id, 'failed', message, null, null); out.failed += 1 }
  }

  // 1. Running items: collect results, retry, or stop the ones that have run too long.
  const running = asRows(await deps.rpc('personalization_bulk_running_items', { p_limit: 30 }))
  for (const item of running) {
    try {
      const expired = age(item.claimed_at, deps.now()) > timeoutMs
      if (!item.job_id) {
        // Claimed but never started (the start call failed part way): give it a fresh start after a short grace.
        if (age(item.claimed_at, deps.now()) > 3 * 60_000) await failOrRetry(item, 'Could not start the website read')
        else out.stillRunning += 1
        continue
      }
      const st = await withTimeout(deps.beamStatus(item.job_id, corr(item.id)), WORKER_CALL_TIMEOUT_MS, { error: 'WORKER_TIMEOUT' })
      if ('error' in st && !('job_id' in st)) {
        // The status call itself failed (worker asleep, network): try again next tick unless it has run too long.
        if (expired) { await cancelQuietly(deps, item.job_id); await finish(deps, item.id, 'failed', 'Took too long', null, null); out.failed += 1 }
        else out.stillRunning += 1
        continue
      }
      const s = st as BeamJobStatus
      if (s.status === 'complete' || s.status === 'completed') {
        const result = s.result
        let saved = false
        try {
          saved = await saveProfile(deps, item, result?.business_profile, result?.discovered_assets)
        } catch (e) {
          // Saving failed after the crawl finished. Never leave the item running: it would be retried every tick, hold
          // one of the shared worker slots, and (with three such items) stop every user's campaign.
          if (e instanceof SavedLimitError) {
            await finish(deps, item.id, 'failed', 'Your saved businesses are full (200). Remove some, then run this one again.', result?.pages_crawled ?? null, result?.discovered_assets?.length ?? null)
            out.failed += 1
          } else {
            await failOrRetry(item, 'The result could not be saved')
          }
          continue
        }
        if (saved) { await finish(deps, item.id, 'done', null, result?.pages_crawled ?? s.pages_completed ?? null, result?.discovered_assets?.length ?? null); out.finished += 1 }
        else { await finish(deps, item.id, 'failed', 'Nothing was found on the website', result?.pages_crawled ?? null, null); out.failed += 1 }
      } else if (s.status === 'error' || s.status === 'failed' || s.status === 'cancelled') {
        await failOrRetry(item, (s.error || 'Discovery failed').slice(0, 200))
      } else if (s.status === 'interrupted' && !expired) {
        // The worker restarted mid-crawl. Resume the same job: it continues from its checkpoint when one exists.
        const r = await withTimeout(deps.startBeam({ website_url: item.website, depth: item.depth, job_id: item.job_id }, corr(item.id)), WORKER_CALL_TIMEOUT_MS, { jobId: '', error: 'WORKER_TIMEOUT' })
        if (r.error) await failOrRetry(item, 'The website read was interrupted')
        else out.stillRunning += 1
      } else if (expired) {
        await cancelQuietly(deps, item.job_id)
        await finish(deps, item.id, 'failed', 'Took too long', s.pages_completed ?? null, null)
        out.failed += 1
      } else {
        out.stillRunning += 1
      }
    } catch (e) {
      note(`${item.host}: ${e instanceof Error ? e.message : 'unexpected error'}`)
    }
  }

  // 2. Claim new work, never above the shared cap.
  const claimed = asRows(await deps.rpc('personalization_bulk_claim_items', { p_limit: maxStart, p_max_running: maxRunning }))
  for (const item of claimed) {
    try {
      const existing = await existingProfile(deps, item)
      if (canReuse(existing, item.depth, deps.now())) {
        await finish(deps, item.id, 'cached', null, null, null)
        out.reused += 1
        continue
      }
      const r = await withTimeout(deps.startBeam({ website_url: item.website, depth: item.depth }, corr(item.id)), WORKER_CALL_TIMEOUT_MS, { jobId: '', error: 'WORKER_TIMEOUT' })
      if (r.error || !r.jobId) { await failOrRetry(item, r.error === 'BEAM_NOT_CONFIGURED' ? 'Discovery is not set up' : 'Could not start the website read'); continue }
      await deps.rpc('personalization_bulk_item_set_job', { p_item_id: item.id, p_job_id: r.jobId })
      out.started += 1
    } catch (e) {
      note(`${item.host}: ${e instanceof Error ? e.message : 'unexpected error'}`)
    }
  }
  return out
}
