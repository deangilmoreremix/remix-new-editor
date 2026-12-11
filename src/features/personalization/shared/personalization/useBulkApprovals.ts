/**
 * Bulk approvals as React state: the browser copy is the working copy, the server copy (when signed in) is the
 * authority. See bulkApprovalsSync.ts for the rules. This hook only wires them to the page:
 *  - a change is saved locally at once and pushed after a short pause (a campaign-wide approval is one push);
 *  - a failed push is retried every 20 seconds and when the browser comes back online;
 *  - the server is read again every 30 seconds, and as soon as the tab is shown or focused again, so another device's approval shows up without a reload;
 *  - tabs of one browser take turns (Web Locks) instead of pushing at the same time;
 *  - another tab's change arrives through the `storage` event;
 *  - a refused write becomes a conflict the person resolves; it is never sent again on its own.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import type { BusinessReview } from './bulkPrep'
import { exclusively } from './webLock'
import {
  APPROVAL_CONFLICTS_KEY, APPROVAL_META_KEY, REVIEW_STORAGE_KEY, createApprovalsApi, emptySync, loadSync, markChanged, pendingHosts, rebaseAfterSync, resolveConflict, saveSync, scopeApprovalsToAccount, syncOnce, refreshPendingPlans,
  type ApprovalConflict, type ApprovalsApi, type PendingContext, type ServerApproval, type SyncState, type SyncStatus,
} from './bulkApprovalsSync'

const PUSH_DELAY_MS = 800
const RETRY_MS = 20_000
const REFRESH_MS = 30_000

export interface UseBulkApprovalsOptions {
  /** The bulk run these approvals belong to (the server campaign id, or empty for a browser-only run). */
  campaignId: string
  /** The approved source video the plans were made for. */
  sourceVideo: ServerApproval['sourceVideo']
  /** The snapshot of each business's approved plan, by host. Read when a push happens (a ref, because the plans are computed from the reviews this hook returns). */
  plansRef: MutableRefObject<Record<string, Record<string, unknown> | null>>
  api?: ApprovalsApi
}

export function useBulkApprovals({ campaignId, sourceVideo, plansRef, api }: UseBulkApprovalsOptions) {
  const client = useMemo(() => api ?? createApprovalsApi(), [api])
  const [state, setState] = useState<SyncState>(emptySync)
  const [status, setStatus] = useState<SyncStatus | 'idle' | 'syncing'>('idle')
  const [error, setError] = useState<string | null>(null)
  const stateRef = useRef(state)
  const ctxRef = useRef({ campaignId, sourceVideo, plansRef })
  ctxRef.current = { campaignId, sourceVideo, plansRef }
  const inFlight = useRef(false)
  const again = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const alive = useRef(true)

  const commit = useCallback((next: SyncState) => { stateRef.current = next; setState(next); saveSync(next) }, [])

  const sync = useCallback(async () => {
    if (inFlight.current) { again.current = true; return }
    inFlight.current = true
    setStatus('syncing')
    try {
      const snapshot = stateRef.current
      const c = ctxRef.current
      // One tab at a time per browser: a second tab waits instead of pushing the same approvals alongside the first.
      const out = await exclusively('pz-bulk-approvals-sync', () => syncOnce(snapshot, client, { campaignId: c.campaignId, sourceVideo: c.sourceVideo, plans: c.plansRef.current, scope: (owner) => (scopeApprovalsToAccount(owner) === 'switched' ? loadSync() : null) }))
      if (!alive.current) return
      commit(rebaseAfterSync(out.state, snapshot, stateRef.current))
      setStatus(out.status)
      setError(out.status === 'rejected' ? out.error ?? 'The server did not accept an approval' : null)
    } finally {
      inFlight.current = false
      if (again.current && alive.current) { again.current = false; void sync() }
    }
  }, [client, commit])

  const schedule = useCallback((delay = PUSH_DELAY_MS) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void sync() }, delay)
  }, [sync])

  // Load the browser copy, then read the server once.
  useEffect(() => {
    alive.current = true
    // Open conflicts come back with the rest: a reload must not forget that this copy was refused and open the way to push it again.
    commit(loadSync())
    void sync()
    return () => { alive.current = false; if (timer.current) clearTimeout(timer.current) }
  }, [commit, sync])

  // Another device's changes, and retrying after a failure.
  useEffect(() => {
    const id = setInterval(() => { if (status !== 'signed_out' && status !== 'syncing') void sync() }, status === 'offline' || status === 'unavailable' ? RETRY_MS : REFRESH_MS)
    const onOnline = () => { void sync() }
    // Coming back to this tab (or window) reads the server straight away, so another device's approval is there on arrival.
    const onVisible = () => { if (typeof document !== 'undefined' && document.visibilityState === 'visible' && status !== 'signed_out') void sync() }
    if (typeof window !== 'undefined') { window.addEventListener('online', onOnline); window.addEventListener('focus', onVisible) }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      if (typeof window !== 'undefined') { window.removeEventListener('online', onOnline); window.removeEventListener('focus', onVisible) }
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible)
    }
  }, [status, sync])

  // Another tab on this device changed the browser copy.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onStorage = (e: StorageEvent) => {
      if (e.key !== REVIEW_STORAGE_KEY && e.key !== APPROVAL_META_KEY && e.key !== APPROVAL_CONFLICTS_KEY) return
      // The other tab's conflicts too: one it opened must show here, and one it resolved must not linger here.
      const next = loadSync()
      stateRef.current = next
      setState(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // The plan kept with a pending approval is captured during the click, before the panel shows the new choice. Once it has rendered, a pending
  // approval made in the context on screen takes the plan shown now (a photo swap would otherwise upload the plan from before it).
  useEffect(() => {
    const c = ctxRef.current
    const next = refreshPendingPlans(stateRef.current, { campaignId: c.campaignId, sourceVideo: c.sourceVideo, plans: c.plansRef.current })
    if (next !== stateRef.current) commit(next)
  })

  /** Where this approval is being made, captured now so a later campaign, video or panel cannot change what is uploaded for it. */
  const contextFor = useCallback((host: string): PendingContext => {
    const c = ctxRef.current
    return { campaignId: c.campaignId, sourceVideo: c.sourceVideo, plan: c.plansRef.current[host] ?? null }
  }, [])
  const change = useCallback((host: string, review: BusinessReview) => { commit(markChanged(stateRef.current, host, review, contextFor(host))); schedule() }, [commit, schedule, contextFor])
  const changeMany = useCallback((entries: ReadonlyArray<readonly [string, BusinessReview]>) => {
    let next = stateRef.current
    for (const [host, review] of entries) next = markChanged(next, host, review, contextFor(host))
    commit(next)
    schedule()
  }, [commit, schedule, contextFor])
  const resolve = useCallback((host: string, choice: 'mine' | 'theirs') => { commit(resolveConflict(stateRef.current, host, choice)); schedule(0) }, [commit, schedule])

  const conflicts: ApprovalConflict[] = Object.values(state.conflicts)
  return { reviews: state.reviews, change, changeMany, conflicts, resolve, status, error, pending: pendingHosts(state).length, syncNow: sync }
}
