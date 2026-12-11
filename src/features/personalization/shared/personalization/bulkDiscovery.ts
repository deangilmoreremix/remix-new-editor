/**
 * Bulk business preparation (item 25): run Deep / Complete discovery for many selected businesses, save each as a
 * reusable client profile, and stop there. It never generates a video and never spends AI credits: the user reviews
 * each saved business afterwards and personalizes it through the normal flow.
 *
 * Pure logic with injected network calls so concurrency, cancel, retry and caching are testable.
 */
import type { BeamBusinessProfile } from './beamProfileContent'
import { coversRequest, hostOf, isProfileStale, restoreAssetRefs, restoreProfile, type RequestScope, type SavedAssetRef, type SavedBusinessProfile } from './savedProfile'
import type { DiscoveryDepth } from './types'

/** Proposed ceiling. Larger batches (100/250/500) stay off until measured on real sites. */
export const BULK_MAX_BATCH = 30
/** Beam is capped at 3 containers; leave room for the user's own single-business runs. */
export const BULK_CONCURRENCY = 2
const POLL_MS = 2000
const MAX_POLLS = 180

export interface BulkTarget { id: string; name: string; website: string; category?: string; location?: string; phone?: string }
export type BulkStatus = 'queued' | 'running' | 'done' | 'cached' | 'failed' | 'cancelled' | 'skipped'
export interface BulkItem {
  target: BulkTarget
  status: BulkStatus
  host: string
  error?: string
  pages?: number
  assetCount?: number
  profile?: BeamBusinessProfile | null
  /** The photos this website published, as small references. Only ever this business's own. */
  assets?: SavedAssetRef[]
}

export interface BulkApi {
  start(websiteUrl: string, depth: Exclude<DiscoveryDepth, 'quick'>): Promise<{ jobId?: string; profile?: BeamBusinessProfile | null; assetCount?: number; assets?: SavedAssetRef[] }>
  poll(jobId: string): Promise<{ status: 'running' | 'complete' | 'error'; error?: string; pages?: number; profile?: BeamBusinessProfile | null; assetCount?: number; assets?: SavedAssetRef[] }>
  cancel(jobId: string): Promise<void>
}

interface ExistingClient { website?: string; savedProfile?: SavedBusinessProfile }

/** Whether a saved profile of `saved` depth covers a run that asks for `wanted`. Complete covers both; Deep covers only Deep. */
export function satisfiesDepth(saved: DiscoveryDepth | undefined, wanted: Exclude<DiscoveryDepth, 'quick'>): boolean {
  return wanted === 'deep' ? saved === 'deep' || saved === 'complete_profile' : saved === 'complete_profile'
}

/** Decide what each target needs. Duplicates (same site) and sites with no address are dropped before any worker is used. */
export function planBulk(
  targets: BulkTarget[],
  existing: ExistingClient[] = [],
  opts: { refresh?: boolean; maxBatch?: number; now?: Date; depth?: Exclude<DiscoveryDepth, 'quick'>; scope?: RequestScope } = {},
): { items: BulkItem[]; overLimit: number } {
  const max = opts.maxBatch ?? BULK_MAX_BATCH
  const seen = new Set<string>()
  const items: BulkItem[] = []
  let overLimit = 0
  for (const target of targets) {
    const host = hostOf(target.website)
    if (!host) { items.push({ target, host: '', status: 'skipped', error: 'No website to read' }); continue }
    if (seen.has(host)) { items.push({ target, host, status: 'skipped', error: 'Same website as another selected business' }); continue }
    seen.add(host)
    if (items.filter((i) => i.status !== 'skipped').length >= max) { overLimit += 1; items.push({ target, host, status: 'skipped', error: `Batches are limited to ${max} businesses` }); continue }
    const cached = !opts.refresh && existing.find((c) => {
      const sp = c.savedProfile
      // A profile saved before photo references existed is read once more so this business gets its own photos.
      // A saved profile is reused only when it is at least as deep as the depth asked for (the server queue applies the same rule): a Deep profile
      // does not satisfy a Complete profile run, which reads more (brand fonts and colors, extra pages). A snapshot of a filtered run (only some
      // content asked for) is reused only for a request it covers, so a photos-only read never stands in for a full profile.
      return sp && sp.host === host && restoreProfile(sp, c.website) && Array.isArray(sp.assets) && !isProfileStale(sp, opts.now) && satisfiesDepth(sp.depth, opts.depth ?? 'deep') && coversRequest(sp, opts.scope)
    })
    items.push(cached
      ? { target, host, status: 'cached', profile: restoreProfile(cached.savedProfile, cached.website), assets: restoreAssetRefs(cached.savedProfile, cached.website) }
      : { target, host, status: 'queued' })
  }
  return { items, overLimit }
}

export interface RunOptions {
  items: BulkItem[]
  depth: Exclude<DiscoveryDepth, 'quick'>
  api: BulkApi
  concurrency?: number
  signal?: { cancelled: boolean }
  /** Called after any item changes. */
  onUpdate?: (items: BulkItem[]) => void
  /** Persist a finished business (save the client). A failure here fails only that business. */
  onFinish?: (item: BulkItem) => void | Promise<void>
  sleep?: (ms: number) => Promise<void>
  pollMs?: number
  maxPolls?: number
}

/** The route said "too many requests". `retryAfterMs` is what it asked us to wait. */
export class RateLimitedError extends Error {
  retryAfterMs: number
  constructor(retryAfterMs: number) { super('Too many requests'); this.name = 'RateLimitedError'; this.retryAfterMs = retryAfterMs }
}
/** A rate-limited start is retried this many times, each after the wait the route asked for (at most MAX_RATE_WAIT_MS). */
const RATE_RETRIES = 5
const MAX_RATE_WAIT_MS = 65_000

/** Runs every `queued` item (so a retry just re-queues the failed ones). Resolves with the final list. */
export async function runBulk(opts: RunOptions): Promise<BulkItem[]> {
  const { depth, api, signal = { cancelled: false } } = opts
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const pollMs = opts.pollMs ?? POLL_MS
  const maxPolls = opts.maxPolls ?? MAX_POLLS
  const items = opts.items.map((i) => ({ ...i }))
  const emit = () => opts.onUpdate?.(items.map((i) => ({ ...i })))
  const pending = items.filter((i) => i.status === 'queued')
  let next = 0

  const work = async (item: BulkItem) => {
    item.status = 'running'; emit()
    let jobId: string | undefined
    try {
      let started: Awaited<ReturnType<BulkApi['start']>> | undefined
      for (let attempt = 0; ; attempt += 1) {
        try { started = await api.start(item.target.website, depth); break } catch (e) {
          // A rate limit is not a failure of this business: wait as asked and try the same one again.
          if (!(e instanceof RateLimitedError) || attempt >= RATE_RETRIES || signal.cancelled) throw e
          await sleep(Math.min(Math.max(e.retryAfterMs, 1000), MAX_RATE_WAIT_MS))
          if (signal.cancelled) { item.status = 'cancelled'; emit(); return }
        }
      }
      jobId = started.jobId
      if (!jobId) {
        item.profile = started.profile ?? null; item.assetCount = started.assetCount; item.assets = started.assets
      } else {
        for (let n = 0; ; n += 1) {
          if (signal.cancelled) { await api.cancel(jobId).catch(() => undefined); item.status = 'cancelled'; emit(); return }
          if (n >= maxPolls) throw new Error('Took too long')
          await sleep(pollMs)
          const st = await api.poll(jobId)
          if (typeof st.pages === 'number') item.pages = st.pages
          if (st.status === 'error') throw new Error(st.error || 'Discovery failed')
          if (st.status === 'complete') { item.profile = st.profile ?? null; item.assetCount = st.assetCount; item.assets = st.assets; break }
          emit()
        }
      }
      if (signal.cancelled) { item.status = 'cancelled'; emit(); return }
      await opts.onFinish?.(item)
      item.status = 'done'
    } catch (e) {
      if (jobId && signal.cancelled) await api.cancel(jobId).catch(() => undefined)
      item.status = signal.cancelled ? 'cancelled' : 'failed'
      item.error = e instanceof Error ? e.message : 'Discovery failed'
    }
    emit()
  }

  const lane = async () => {
    while (!signal.cancelled) {
      const item = pending[next++]
      if (!item) return
      await work(item)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(opts.concurrency ?? BULK_CONCURRENCY, 3)) }, lane))
  for (const i of items) if (i.status === 'queued') i.status = 'cancelled'
  emit()
  return items
}

/** Re-queue only the businesses that failed (or were cancelled); done and cached ones are never re-run. */
export const retryFailed = (items: BulkItem[]): BulkItem[] =>
  items.map((i) => (i.status === 'failed' || i.status === 'cancelled' ? { ...i, status: 'queued' as const, error: undefined } : i))

export const bulkSummary = (items: BulkItem[]) => ({
  total: items.length,
  done: items.filter((i) => i.status === 'done').length,
  cached: items.filter((i) => i.status === 'cached').length,
  failed: items.filter((i) => i.status === 'failed').length,
  skipped: items.filter((i) => i.status === 'skipped').length,
  running: items.filter((i) => i.status === 'running' || i.status === 'queued').length,
})

export interface BulkReadiness { found: number; of: number; missing: string[] }

/**
 * How much of what a personalized video needs this business's website published: a count of available details,
 * not a prediction of anything about the business. Pure and credit-free; each business is judged on its own profile only.
 */
export function bulkReadiness(profile: BeamBusinessProfile | null | undefined): BulkReadiness {
  const p = profile
  const checks: Array<[string, boolean]> = [
    ['business name', !!p?.name],
    ['logo', !!(p?.brand?.logo_variants && p.brand.logo_variants.length)],
    ['brand colors', !!(p?.brand?.primary_color || (p?.brand?.palette && p.brand.palette.length))],
    ['a product or service', !!((p?.products && p.products.length) || (p?.services && p.services.length))],
    ['a call to action', !!(p?.ctas && p.ctas.length)],
    ['contact details', !!(p?.phone || p?.email)],
    ['a published offer', !!(p?.offers && p.offers.length)],
  ]
  return { found: checks.filter(([, ok]) => ok).length, of: checks.length, missing: checks.filter(([, ok]) => !ok).map(([n]) => n) }
}
