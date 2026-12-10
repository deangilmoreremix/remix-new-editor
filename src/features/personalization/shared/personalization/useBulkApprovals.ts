/**
 * Bulk approvals as React state: the browser copy is the working copy, the server copy (when signed in) is the
 * authority. See bulkApprovalsSync.ts for the rules. This hook only wires them to the page:
 *  - a change is saved locally at once and pushed after a short pause (a campaign-wide approval is one push);
 *  - a failed push is retried every 20 seconds and when the browser comes back online;
 *  - the server is read again every 30 seconds, so another device's approval shows up without a reload;
 *  - another tab's change arrives through the `storage` event;
 *  - a refused write becomes a conflict the person resolves; it is never sent again on its own.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import type { BusinessReview } from './bulkPrep'
import {
  APPROVAL_META_KEY, REVIEW_STORAGE_KEY, createApprovalsApi, emptySync, loadSync, markChanged, pendingHosts, rebaseAfterSync, resolveConflict, saveSync, syncOnce,
  type ApprovalConflict, type ApprovalsApi, type ServerApproval, type SyncState, type SyncStatus,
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
      const out = await syncOnce(snapshot, client, { campaignId: c.campaignId, sourceVideo: c.sourceVideo, plans: c.plansRef.current })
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
    commit({ ...loadSync(), conflicts: {} })
    void sync()
    return () => { alive.current = false; if (timer.current) clearTimeout(timer.current) }
  }, [commit, sync])

  // Another device's changes, and retrying after a failure.
  useEffect(() => {
    const id = setInterval(() => { if (status !== 'signed_out' && status !== 'syncing') void sync() }, status === 'offline' || status === 'unavailable' ? RETRY_MS : REFRESH_MS)
    const onOnline = () => { void sync() }
    if (typeof window !== 'undefined') window.addEventListener('online', onOnline)
    return () => { clearInterval(id); if (typeof window !== 'undefined') window.removeEventListener('online', onOnline) }
  }, [status, sync])

  // Another tab on this device changed the browser copy.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onStorage = (e: StorageEvent) => {
      if (e.key !== REVIEW_STORAGE_KEY && e.key !== APPROVAL_META_KEY) return
      const fresh = loadSync()
      const next = { ...fresh, conflicts: stateRef.current.conflicts }
      stateRef.current = next
      setState(next)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const change = useCallback((host: string, review: BusinessReview) => { commit(markChanged(stateRef.current, host, review)); schedule() }, [commit, schedule])
  const changeMany = useCallback((entries: ReadonlyArray<readonly [string, BusinessReview]>) => {
    let next = stateRef.current
    for (const [host, review] of entries) next = markChanged(next, host, review)
    commit(next)
    schedule()
  }, [commit, schedule])
  const resolve = useCallback((host: string, choice: 'mine' | 'theirs') => { commit(resolveConflict(stateRef.current, host, choice)); schedule(0) }, [commit, schedule])

  const conflicts: ApprovalConflict[] = Object.values(state.conflicts)
  return { reviews: state.reviews, change, changeMany, conflicts, resolve, status, error, pending: pendingHosts(state).length, syncNow: sync }
}
