/**
 * Bulk approvals, kept in step across devices and tabs.
 *
 * The browser store (`bulkReviewStore`) stays the working copy and the offline fallback. For a signed-in person the
 * same decisions are mirrored to /api/personalization/bulk-approvals, which is the authoritative copy.
 *
 * Rules (each is unit-tested):
 *  - Every write carries the revision the caller last saw. The server refuses a stale write and returns the current
 *    approval. This file NEVER retries a refused write on its own: it records a conflict and waits for the person
 *    to choose "keep mine" or "use theirs". So an approval made on another device is never silently replaced.
 *  - A change made while offline stays marked dirty and is pushed the next time a sync succeeds.
 *  - A deleted-elsewhere approval is not resurrected by a stale device; it comes back as a conflict.
 *  - Signed out, or the route unavailable: everything keeps working from the browser copy.
 *  - Another tab's change arrives through the `storage` event and is reloaded, never merged blind.
 */
import type { BusinessReview, BusinessPrep, SlotKey } from './bulkPrep'
import type { BusinessPlanSummary } from './bulkPlans'
import type { BeamBusinessProfile } from './beamProfileContent'
import { cleanReview, loadReviews, saveReviews } from './bulkReviewStore'
import { recommendFont } from './fontRecommend'

const ENDPOINT = '/api/personalization/bulk-approvals'
const META_KEY = 'personalization.bulkApprovals.meta.v1'
const CONFLICTS_KEY = 'personalization.bulkApprovals.conflicts.v1'
export const REVIEW_STORAGE_KEY = 'personalization.bulkReview.v1'
export { META_KEY as APPROVAL_META_KEY, CONFLICTS_KEY as APPROVAL_CONFLICTS_KEY }
const PUT_CHUNK = 100

/**
 * Where a pending approval was made: the campaign, the source video and the approved-plan snapshot of that moment. It travels with the
 * approval until the server accepts it, so an approval made offline for video A is never uploaded as an approval for video B, and a
 * business that is no longer on screen still keeps its plan.
 */
export interface PendingContext { campaignId: string; sourceVideo: ServerApproval['sourceVideo']; plan: Record<string, unknown> | null }
export interface SyncMeta { revision: number; dirty: boolean; ctx?: PendingContext }
export interface ServerApproval {
  host: string; campaignId: string; sourceVideo: { id: string; title: string; roles: string[] } | null
  review: BusinessReview; plan: Record<string, unknown> | null; approved: boolean; approvedAt: string | null; revision: number; updatedAt: string
}
export interface PutOutcome { host: string; result: 'ok' | 'conflict'; current: ServerApproval | null }
export interface ApprovalConflict {
  host: string
  mine: BusinessReview
  theirs: BusinessReview
  theirsRevision: number
  theirsUpdatedAt: string
  theirsApproved: boolean
  /** The other copy was removed on another device. */
  theirsDeleted: boolean
}
export interface SyncState {
  reviews: Record<string, BusinessReview>
  meta: Record<string, SyncMeta>
  conflicts: Record<string, ApprovalConflict>
}
export interface PutItem {
  host: string; campaignId: string; sourceVideo: ServerApproval['sourceVideo']; review: BusinessReview
  plan: Record<string, unknown> | null; expectedRevision: number
}

export const emptySync = (): SyncState => ({ reviews: {}, meta: {}, conflicts: {} })
const sameReview = (a: BusinessReview | undefined, b: BusinessReview | undefined): boolean => JSON.stringify(cleanReview(a)) === JSON.stringify(cleanReview(b))
const isEmptyReview = (r: BusinessReview | undefined): boolean => !r || (!r.approvedSig && !(r.overrides && Object.keys(r.overrides).length > 0))

// ------------------------------------------------------------------ pure state transitions
/** A person changed a business's review in this tab. It is dirty until the server accepts it. */
export function markChanged(state: SyncState, host: string, review: BusinessReview, ctx?: PendingContext): SyncState {
  const prev = state.meta[host]
  // The newest change decides the context. A change made with none given (older callers) keeps the one already captured.
  const kept = ctx ?? prev?.ctx
  const next: SyncState = { reviews: { ...state.reviews, [host]: review }, meta: { ...state.meta, [host]: { revision: prev?.revision ?? 0, dirty: true, ...(kept ? { ctx: kept } : {}) } }, conflicts: { ...state.conflicts } }
  if (next.conflicts[host]) next.conflicts[host] = { ...next.conflicts[host], mine: review }
  return next
}

/**
 * The plan captured with a pending approval is read when the click happens, before the panel has re-rendered with the new choice, so a photo
 * swap would carry the plan from before it. After each render, a pending approval that was made in the context now on screen (same campaign,
 * same video) takes the plan the panel now shows. One made in another context keeps the plan it was captured with. Returns the same object
 * when nothing changed, so calling it after every render cannot loop.
 */
export function refreshPendingPlans(state: SyncState, now: { campaignId: string; sourceVideo: ServerApproval['sourceVideo']; plans: Record<string, Record<string, unknown> | null> }): SyncState {
  let meta: Record<string, SyncMeta> | null = null
  for (const [host, m] of Object.entries(state.meta)) {
    const own = m.ctx
    if (!m.dirty || !own) continue
    if (own.campaignId !== now.campaignId || (own.sourceVideo?.id ?? null) !== (now.sourceVideo?.id ?? null)) continue
    const fresh = now.plans[host]
    if (!fresh) continue // not on screen, or no plan to show: keep what was captured
    const same = typeof own.plan?.signature === 'string' ? own.plan.signature === fresh.signature : JSON.stringify(own.plan) === JSON.stringify(fresh)
    if (same) continue
    meta ??= { ...state.meta }
    meta[host] = { ...m, ctx: { ...own, plan: fresh } }
  }
  return meta ? { ...state, meta } : state
}

/** Fold what the server holds into local state. Never overwrites a local change that has not been pushed. */
export function applyServerList(state: SyncState, server: readonly ServerApproval[]): SyncState {
  const reviews = { ...state.reviews }
  const meta = { ...state.meta }
  const conflicts = { ...state.conflicts }
  const onServer = new Set<string>()
  for (const row of server) {
    onServer.add(row.host)
    const local = reviews[row.host]
    const m = meta[row.host]
    if (!m || (!m.dirty && row.revision >= m.revision)) {
      // Nothing of ours is waiting: the server copy is the truth.
      if (!m && !isEmptyReview(local) && !sameReview(local, row.review)) {
        // A browser copy from before sync existed, different from the server: ask, never decide.
        meta[row.host] = { revision: row.revision, dirty: true }
        conflicts[row.host] = toConflict(row.host, local, row)
        continue
      }
      reviews[row.host] = row.review
      meta[row.host] = { revision: row.revision, dirty: false }
      delete conflicts[row.host]
      continue
    }
    if (!m.dirty) continue // server is older than what we last saw; keep ours
    if (sameReview(local, row.review)) { reviews[row.host] = row.review; meta[row.host] = { revision: row.revision, dirty: false }; delete conflicts[row.host]; continue }
    if (row.revision > m.revision) conflicts[row.host] = toConflict(row.host, local, row)
  }
  for (const host of Object.keys(meta)) {
    if (onServer.has(host)) continue
    const m = meta[host]
    if (m.revision > 0 && !m.dirty) { delete reviews[host]; delete meta[host]; delete conflicts[host] } // removed on another device
    else if (m.revision > 0 && m.dirty && !conflicts[host]) conflicts[host] = { host, mine: reviews[host] ?? {}, theirs: {}, theirsRevision: 0, theirsUpdatedAt: '', theirsApproved: false, theirsDeleted: true }
  }
  // Browser copies that were never synced and are not on the server yet: queue them to be pushed as new.
  for (const [host, r] of Object.entries(reviews)) if (!meta[host] && !isEmptyReview(r)) meta[host] = { revision: 0, dirty: true }
  return { reviews, meta, conflicts }
}

function toConflict(host: string, mine: BusinessReview | undefined, row: ServerApproval): ApprovalConflict {
  return { host, mine: mine ?? {}, theirs: row.review, theirsRevision: row.revision, theirsUpdatedAt: row.updatedAt, theirsApproved: row.approved, theirsDeleted: false }
}

/** What to push: every dirty business with no open conflict. */
export function pendingHosts(state: SyncState): string[] {
  return Object.keys(state.meta).filter((h) => state.meta[h].dirty && !state.conflicts[h])
}

/** Fold the server's answer to a push into local state. A refused write becomes a conflict; nothing is overwritten. */
export function applyPutOutcomes(state: SyncState, outcomes: readonly PutOutcome[]): SyncState {
  const reviews = { ...state.reviews }
  const meta = { ...state.meta }
  const conflicts = { ...state.conflicts }
  for (const o of outcomes) {
    if (!meta[o.host]) continue
    if (o.result === 'ok' && o.current) {
      meta[o.host] = { revision: o.current.revision, dirty: false }
      delete conflicts[o.host]
    } else if (o.current) {
      conflicts[o.host] = toConflict(o.host, reviews[o.host], o.current)
    } else {
      conflicts[o.host] = { host: o.host, mine: reviews[o.host] ?? {}, theirs: {}, theirsRevision: 0, theirsUpdatedAt: '', theirsApproved: false, theirsDeleted: true }
    }
  }
  return { reviews, meta, conflicts }
}

/** The person's explicit choice. "mine" is the only way a refused write is ever sent again. */
export function resolveConflict(state: SyncState, host: string, choice: 'mine' | 'theirs'): SyncState {
  const c = state.conflicts[host]
  if (!c) return state
  const conflicts = { ...state.conflicts }
  delete conflicts[host]
  if (choice === 'theirs') {
    const reviews = { ...state.reviews }
    const meta = { ...state.meta }
    if (c.theirsDeleted) { delete reviews[host]; delete meta[host] } else { reviews[host] = c.theirs; meta[host] = { revision: c.theirsRevision, dirty: false } }
    return { reviews, meta, conflicts }
  }
  const kept = state.meta[host]?.ctx
  return { reviews: state.reviews, meta: { ...state.meta, [host]: { revision: c.theirsDeleted ? 0 : c.theirsRevision, dirty: true, ...(kept ? { ctx: kept } : {}) } }, conflicts }
}

/**
 * A sync runs on a snapshot while the person keeps working. When it comes back, any business changed in the meantime
 * keeps the NEWER local review and stays dirty (with the revision the server just gave), so a slow round trip can
 * never throw away a click. Everything else takes the result as is.
 */
export function rebaseAfterSync(result: SyncState, snapshot: SyncState, current: SyncState): SyncState {
  const reviews = { ...result.reviews }
  const meta = { ...result.meta }
  const conflicts = { ...result.conflicts }
  const hosts = new Set([...Object.keys(snapshot.reviews), ...Object.keys(current.reviews)])
  for (const h of hosts) {
    if (sameReview(snapshot.reviews[h], current.reviews[h])) continue
    if (current.reviews[h] === undefined) continue
    reviews[h] = current.reviews[h]
    const kept = current.meta[h]?.ctx
    meta[h] = { revision: meta[h]?.revision ?? current.meta[h]?.revision ?? 0, dirty: true, ...(kept ? { ctx: kept } : {}) }
    if (conflicts[h]) conflicts[h] = { ...conflicts[h], mine: current.reviews[h] }
  }
  return { reviews, meta, conflicts }
}

/** A short, stable id for the source video (a hash of its address) so another device can tell whether a plan still fits. */
export function sourceVideoRef(video: { url?: string | null; title?: string | null } | null | undefined, roles: ReadonlyArray<{ id: string }>): ServerApproval['sourceVideo'] {
  const url = video?.url
  if (!url || !/^https:\/\//i.test(url)) return null
  let h = 5381
  for (let i = 0; i < url.length; i++) h = ((h << 5) + h + url.charCodeAt(i)) >>> 0
  return { id: `v${h.toString(16)}`, title: (video?.title ?? '').slice(0, 200), roles: roles.map((r) => r.id).slice(0, 20) }
}

// ------------------------------------------------------------------ what an approval snapshot holds
const SLOT_ORDER: SlotKey[] = ['logo', 'product-1', 'product-2', 'product-3', 'service', 'background', 'opening', 'closing']

/**
 * What was approved, kept with the approval so another device can read it back without re-running discovery:
 * the photo per slot, the logo, brand colors and the nearest bundled font, headline, CTA, and the spoken variables.
 * Only values that exist are included; nothing is invented.
 */
export function planSnapshot(prep: BusinessPrep, plan: BusinessPlanSummary | null, profile: BeamBusinessProfile | null | undefined): Record<string, unknown> {
  const slots = SLOT_ORDER.flatMap((key) => {
    const s = prep.slots.find((x) => x.key === key)
    return s?.pick ? [{ key, refId: s.pick.refId, url: s.pick.url, sourcePage: s.pick.sourcePage, label: s.pick.label, confidence: s.confidence ?? undefined, chosenByPerson: s.fromReview }] : []
  })
  const brand = profile?.brand
  const palette = [brand?.primary_color, brand?.accent_color, ...(brand?.palette ?? [])].filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c))
  const font = recommendFont(brand?.heading_font ?? brand?.typography ?? null)
  const bodyFont = recommendFont(brand?.body_font ?? null)
  const speech: Record<string, string> = {}
  const set = (k: string, v: string | undefined | null) => { if (v && v.trim()) speech[k] = v.trim().slice(0, 200) }
  set('businessName', plan?.name); set('website', plan?.website); set('product', plan?.product); set('service', plan?.service)
  set('offer', plan?.offer); set('cta', plan?.cta); set('phone', plan?.phone)
  const logo = slots.find((s) => s.key === 'logo')
  return {
    signature: prep.signature, status: prep.status, strategy: prep.strategy, slots,
    ...(logo ? { logo: { url: logo.url, sourcePage: logo.sourcePage } } : {}),
    ...(palette.length ? { colors: [...new Set(palette)].slice(0, 6) } : {}),
    ...(font ? { headingFont: { family: font.nearest, exact: font.exact, discovered: font.found } } : {}),
    ...(bodyFont ? { bodyFont: { family: bodyFont.nearest, exact: bodyFont.exact, discovered: bodyFont.found } } : {}),
    ...(plan?.headline ? { headline: plan.headline.slice(0, 200) } : {}),
    ...(plan?.support ? { support: plan.support.slice(0, 200) } : {}),
    ...(plan?.cta ? { cta: plan.cta.slice(0, 120) } : {}),
    ...(Object.keys(speech).length ? { speech } : {}),
  }
}

// ------------------------------------------------------------------ network
export type ListResult = { status: 'ok'; approvals: ServerApproval[]; /** An opaque tag for the signed-in account, when the server gives one. */ owner?: string | null } | { status: 'signed_out' | 'offline' | 'unavailable' }
export type PutResult = { status: 'ok'; results: PutOutcome[] } | { status: 'signed_out' | 'offline' | 'unavailable' | 'rejected'; error?: string }
export interface ApprovalsApi { list(): Promise<ListResult>; put(items: PutItem[]): Promise<PutResult> }

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>
const readJson = async (res: Response): Promise<Record<string, any>> => { try { return await res.json() } catch { return {} } }
const REQUEST_TIMEOUT_MS = 15_000
/** A signal that aborts after the timeout, so a stalled connection ends as "offline" and the retry loop can recover. Falls back for older browsers. */
function timeoutSignal(ms = REQUEST_TIMEOUT_MS): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof (AbortSignal as { timeout?: unknown }).timeout === 'function') return AbortSignal.timeout(ms)
  if (typeof AbortController === 'undefined') return undefined
  const ctl = new AbortController()
  setTimeout(() => ctl.abort(), ms)
  return ctl.signal
}

export function createApprovalsApi(fetchFn: FetchLike = (i, init) => fetch(i, init)): ApprovalsApi {
  return {
    async list() {
      try {
        const res = await fetchFn(ENDPOINT, { credentials: 'same-origin', signal: timeoutSignal() })
        if (res.status === 401) return { status: 'signed_out' }
        if (!res.ok) return { status: 'unavailable' }
        const data = await readJson(res)
        // Only an explicit array is the server's answer. A page from a proxy, or a response of another shape, must never read as "nothing is stored"
        // (that would delete the approvals kept in this browser).
        if (!Array.isArray(data.approvals)) return { status: 'unavailable' }
        return { status: 'ok', approvals: data.approvals as ServerApproval[], owner: typeof data.owner === 'string' ? data.owner : null }
      } catch { return { status: 'offline' } }
    },
    async put(items) {
      try {
        const res = await fetchFn(ENDPOINT, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items }), credentials: 'same-origin', signal: timeoutSignal() })
        if (res.status === 401) return { status: 'signed_out' }
        const data = await readJson(res)
        if (res.status === 400 || res.status === 422) return { status: 'rejected', error: typeof data.error === 'string' ? data.error : 'The server did not accept this approval' }
        if (!res.ok) return { status: 'unavailable' }
        // An answer that does not account for every approval sent is not a success: the approvals stay pending and are sent again.
        if (!Array.isArray(data.results) || data.results.length !== items.length) return { status: 'unavailable' }
        return { status: 'ok', results: data.results as PutOutcome[] }
      } catch { return { status: 'offline' } }
    },
  }
}

export type SyncStatus = 'synced' | 'conflicts' | 'signed_out' | 'offline' | 'unavailable' | 'rejected'
export interface SyncContext {
  campaignId: string
  sourceVideo: ServerApproval['sourceVideo']
  /** The approved-plan snapshot for a business, when it is on screen. */
  plans: Record<string, Record<string, unknown> | null>
  /**
   * Called with the account tag the server gave, before anything is merged or pushed. Returns the state to continue from when the copy
   * on this device belonged to another account (now put aside), or null when it is this account's own.
   */
  scope?: (owner: string) => SyncState | null
}

/** One round: read the server, fold it in, push what is dirty in chunks of 100, fold the answers in. Never throws. */
export async function syncOnce(state: SyncState, api: ApprovalsApi, ctx: SyncContext): Promise<{ state: SyncState; status: SyncStatus; error?: string }> {
  const listed = await api.list()
  if (listed.status !== 'ok') return { state, status: listed.status }
  // Whose copy is this? A different account's choices are never merged into, or pushed from, this account's session.
  const switched = listed.owner && ctx.scope ? ctx.scope(listed.owner) : null
  let cur = applyServerList(switched ?? state, listed.approvals)
  const hosts = pendingHosts(cur)
  for (let i = 0; i < hosts.length; i += PUT_CHUNK) {
    const chunk = hosts.slice(i, i + PUT_CHUNK)
    // Each approval is sent with the context it was made in; only one with none captured (made before this existed) uses the panel's current one.
    const items: PutItem[] = chunk.map((host) => {
      const own = cur.meta[host]?.ctx
      return { host, campaignId: own ? own.campaignId : ctx.campaignId, sourceVideo: own ? own.sourceVideo : ctx.sourceVideo, review: cur.reviews[host] ?? {}, plan: own ? own.plan : ctx.plans[host] ?? null, expectedRevision: cur.meta[host]?.revision ?? 0 }
    })
    const put = await api.put(items)
    if (put.status !== 'ok') return { state: cur, status: put.status, error: put.status === 'rejected' ? put.error : undefined }
    cur = applyPutOutcomes(cur, put.results)
  }
  return { state: cur, status: Object.keys(cur.conflicts).length > 0 ? 'conflicts' : 'synced' }
}

// ------------------------------------------------------------------ local cache
type Store = Pick<Storage, 'getItem' | 'setItem'>
const defaultStore = (): Store | null => (typeof window !== 'undefined' ? window.localStorage : null)

export function loadSync(storage: Store | null = defaultStore()): SyncState {
  const reviews = loadReviews(storage)
  const meta: Record<string, SyncMeta> = {}
  try {
    const raw = storage?.getItem(META_KEY)
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
    for (const [h, v] of Object.entries(parsed).slice(0, 600)) {
      const m = v as Record<string, unknown>
      if (m && typeof m.revision === 'number' && Number.isInteger(m.revision) && m.revision >= 0) {
        const ctx = m.dirty === true ? cleanPendingContext(m.ctx) : undefined
        meta[h] = { revision: m.revision, dirty: m.dirty === true, ...(ctx ? { ctx } : {}) }
      }
    }
  } catch { /* an unreadable cache is treated as empty */ }
  return { reviews, meta, conflicts: loadConflicts(storage) }
}

const MAX_PLAN_JSON = 20_000
/** A stored pending context is trusted only when it has the expected shape; anything else is dropped and the current panel's context is used instead. */
function cleanPendingContext(raw: unknown): PendingContext | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const c = raw as Record<string, unknown>
  if (typeof c.campaignId !== 'string' || c.campaignId.length > 80) return undefined
  let sourceVideo: PendingContext['sourceVideo'] = null
  if (c.sourceVideo !== null && c.sourceVideo !== undefined) {
    const v = c.sourceVideo as Record<string, unknown>
    if (typeof v !== 'object' || typeof v.id !== 'string' || v.id.length > 40 || typeof v.title !== 'string' || !Array.isArray(v.roles)) return undefined
    sourceVideo = { id: v.id, title: v.title.slice(0, 200), roles: v.roles.filter((r): r is string => typeof r === 'string').slice(0, 20) }
  }
  let plan: PendingContext['plan'] = null
  if (c.plan !== null && c.plan !== undefined) {
    if (typeof c.plan !== 'object' || Array.isArray(c.plan)) return undefined
    try { if (JSON.stringify(c.plan).length > MAX_PLAN_JSON) return undefined } catch { return undefined }
    plan = c.plan as Record<string, unknown>
  }
  return { campaignId: c.campaignId, sourceVideo, plan }
}

/** Open conflicts are kept across reloads. Without them a reload would forget that this copy was refused and push it again. */
function loadConflicts(storage: Store | null): Record<string, ApprovalConflict> {
  const out: Record<string, ApprovalConflict> = {}
  try {
    const raw = storage?.getItem(CONFLICTS_KEY)
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
    for (const [host, v] of Object.entries(parsed).slice(0, 600)) {
      const c = v as Record<string, unknown>
      if (!c || typeof c !== 'object' || typeof c.theirsRevision !== 'number' || !Number.isInteger(c.theirsRevision) || c.theirsRevision < 0) continue
      out[host] = {
        host,
        mine: cleanReview(c.mine),
        theirs: cleanReview(c.theirs),
        theirsRevision: c.theirsRevision,
        theirsUpdatedAt: typeof c.theirsUpdatedAt === 'string' ? c.theirsUpdatedAt.slice(0, 40) : '',
        theirsApproved: c.theirsApproved === true,
        theirsDeleted: c.theirsDeleted === true,
      }
    }
  } catch { /* an unreadable cache is treated as empty */ }
  return out
}

export function saveSync(state: SyncState, storage: Store | null = defaultStore()): void {
  saveReviews(state.reviews, storage)
  try { storage?.setItem(META_KEY, JSON.stringify(state.meta)) } catch { /* storage full or blocked */ }
  try { storage?.setItem(CONFLICTS_KEY, JSON.stringify(state.conflicts)) } catch { /* storage full or blocked */ }
}

// ------------------------------------------------------------------ whose approvals are on this device
const OWNER_KEY = 'personalization.bulkApprovals.owner.v1'
const ACCOUNT_PREFIX = 'personalization.bulkApprovals.acct:'
export type ApprovalScope = 'same' | 'claimed' | 'switched' | 'unverified'
type FullStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const fullStore = (): FullStore | null => (typeof window !== 'undefined' ? window.localStorage : null)

/**
 * The approvals kept in this browser (choices, revision numbers, open conflicts) belong to one account. Without this, a choice account A
 * made while the server was unreachable was uploaded under account B when B signed in on the same browser. The server gives an opaque
 * tag for the signed-in account (never the id); the browser remembers whose copy this is:
 *  - no owner yet (choices made before anyone signed in): the first signed-in account claims them;
 *  - same account: nothing changes;
 *  - a different account: the previous account's copy is put aside under that account's tag and this device starts from the new
 *    account's own aside copy (or nothing). Nothing is deleted, and nothing of A's is ever sent to B.
 * With no tag from the server (an older server) the copy is left as it is and nothing is claimed.
 */
export function scopeApprovalsToAccount(owner: string | null | undefined, storage: FullStore | null = fullStore()): ApprovalScope {
  if (!storage || !owner || !/^[0-9a-f]{8,64}$/.test(owner)) return 'unverified'
  try {
    const stamp = storage.getItem(OWNER_KEY)
    if (stamp === owner) return 'same'
    if (!stamp) { storage.setItem(OWNER_KEY, owner); return 'claimed' }
    const keys = [REVIEW_STORAGE_KEY, META_KEY, CONFLICTS_KEY]
    const aside: Record<string, string | null> = {}
    for (const k of keys) aside[k] = storage.getItem(k)
    storage.setItem(ACCOUNT_PREFIX + stamp, JSON.stringify(aside))
    try {
      let back: Record<string, unknown> | null = null
      try { back = JSON.parse(storage.getItem(ACCOUNT_PREFIX + owner) ?? 'null') } catch { back = null }
      for (const k of keys) {
        const v = back?.[k]
        if (typeof v === 'string') storage.setItem(k, v); else storage.removeItem(k)
      }
      storage.removeItem(ACCOUNT_PREFIX + owner)
      storage.setItem(OWNER_KEY, owner)
      return 'switched'
    } catch {
      // A step failed part way (storage full or blocked): put each key back as it was, still stamped with the previous account, so a retry never
      // saves the new account's choices under the previous account's tag.
      try { for (const k of keys) { const v = aside[k]; if (v === null) storage.removeItem(k); else storage.setItem(k, v) } } catch { /* the aside copy still holds the previous account's choices */ }
      return 'unverified'
    }
  } catch { return 'unverified' }
}
