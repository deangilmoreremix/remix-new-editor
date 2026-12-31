/**
 * Gives back the part of a Hybrid / Full spend reservation that a batch did not use.
 *
 * Asking for a paid batch reserves its approved MAXIMUM (for example 2 USD) in the customer's daily spend total before the token is signed
 * (services/postmill/host-core/src/spendLedger.ts). A Hybrid batch that makes one 0.10 USD request used to leave the other 1.90 USD counted for the
 * rest of the day, so a few batches could shut a customer out of Hybrid and Full while most of the daily limit was unspent.
 *
 * This module is the host half of the fix. It keeps one small record per granted authorization in browser storage:
 *   - `open`     when the token endpoint grants a spend authorization (nothing spent yet);
 *   - `charge`   BEFORE every provider call (write ahead), so a page that reloads in the middle of a request still counts it as spent;
 *   - `finish`   when the paid step of a batch is over (finished, failed or cancelled after a call, or finished from the cache): the authorization is
 *                closed (a closed authorization starts no further paid run; approve again for another batch) and the reservation is settled
 *                with what was charged;
 *   - `flush`    settles every closed record that could not be settled yet (offline, server busy, page closed) and every open record whose token
 *                has expired (nobody can spend against it any more), at page load, before the next token request and on a timer.
 * The server (host-core/src/bridgeSettle.ts) gives back at most what was reserved, once, for that customer's own reservation only. A report it
 * cannot read, or a server that cannot be reached, leaves the money counted: the safe direction. A failed provider submit is a charge (it
 * counts as spent). Free mode never opens a record. This file is identical in remix-new-editor and OpenHiggsBolt.
 */
export interface SettleRecord {
  id: string
  /** The reserved maximum, for display and sanity only; the server uses its own copy. */
  maxUsd: number
  /** USD charged so far (calls made x unit price, written before each call). */
  spentUsd: number
  closed: boolean
  /** ms epoch when the authorization was granted. */
  at: number
}

interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void }

const KEY = 'smartvideo.bulkSpend.pending.v1'
const MAX_RECORDS = 25
/** A bridge token lives 10 minutes (BRIDGE_TOKEN_TTL_SEC = 600); a minute more so a token about to expire is never treated as dead. */
export const OPEN_RECORD_DEAD_AFTER_MS = 11 * 60 * 1000
/** Records older than this are dropped without a request (the daily and monthly windows have long closed). */
const FORGET_AFTER_MS = 40 * 24 * 60 * 60 * 1000
const ID = /^[A-Za-z0-9_-]{8,64}$/

export interface SpendSettlerOptions {
  /** The bridge token endpoint (it also answers `{ release }`). */
  endpoint: string
  getSessionToken?: () => Promise<string | null | undefined>
  fetchImpl?: typeof fetch
  storage?: StorageLike | null
  now?: () => number
}

export interface SpendSettler {
  open(auth: { authorizationId: string; maxSpendUsd: number }): void
  /** A paid run is starting under this authorization: a timer flush leaves it alone until `finish`, however old the token is. */
  begin(id: string): void
  /** The run ended without closing the authorization (it sent nothing). */
  end(id: string): void
  /** Write ahead: call right before a provider call that may be billed. */
  charge(id: string, usd: number): void
  isClosed(id: string): boolean
  /** The paid step is over: close the authorization and settle it now (best effort; it stays recorded when that fails). */
  finish(id: string): Promise<void>
  /** Settle closed records and open records whose token has expired. Never throws. */
  flush(): Promise<void>
  records(): SettleRecord[]
}

export function createSpendSettler(o: SpendSettlerOptions): SpendSettler {
  const now = o.now ?? Date.now
  const doFetch = o.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const records = new Map<string, SettleRecord>()
  let flushing: Promise<void> | null = null
  const inFlight = new Set<string>()
  const active = new Set<string>()
  try {
    const parsed = JSON.parse(o.storage?.getItem(KEY) ?? 'null') as unknown
    if (Array.isArray(parsed)) {
      for (const r of parsed) {
        if (r && typeof r === 'object' && typeof (r as SettleRecord).id === 'string' && ID.test((r as SettleRecord).id) && Number.isFinite((r as SettleRecord).spentUsd) && (r as SettleRecord).spentUsd >= 0 && Number.isFinite((r as SettleRecord).at)) {
          const x = r as SettleRecord
          records.set(x.id, { id: x.id, maxUsd: Number(x.maxUsd) || 0, spentUsd: x.spentUsd, closed: x.closed === true, at: x.at })
        }
      }
    }
  } catch { /* unreadable: start empty */ }
  const save = () => {
    try { o.storage?.setItem(KEY, JSON.stringify([...records.values()].slice(-MAX_RECORDS))) } catch { /* full or blocked: the in-memory copy still works for this page */ }
  }

  async function post(r: SettleRecord): Promise<'done' | 'retry'> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    try {
      const session = await o.getSessionToken?.()
      if (session) headers.Authorization = `Bearer ${session}`
      const res = await doFetch(o.endpoint, { method: 'POST', headers, credentials: 'same-origin', body: JSON.stringify({ release: { authorizationId: r.id, spentUsd: Math.round(r.spentUsd * 1e6) / 1e6 } }) })
      // 200 = given back (or already settled). 400 / 404 = the server will never accept this record (unknown to this customer): drop it, a retry cannot help.
      if (res.ok || res.status === 400 || res.status === 404) return 'done'
      return 'retry'
    } catch { return 'retry' }
  }

  async function settleOne(r: SettleRecord): Promise<void> {
    if (inFlight.has(r.id)) return
    inFlight.add(r.id)
    try {
      if ((await post(r)) === 'done') { records.delete(r.id); save() }
    } finally { inFlight.delete(r.id) }
  }

  return {
    open(auth) {
      if (!ID.test(auth.authorizationId) || records.has(auth.authorizationId)) return
      records.set(auth.authorizationId, { id: auth.authorizationId, maxUsd: auth.maxSpendUsd, spentUsd: 0, closed: false, at: now() })
      save()
    },
    begin(id) { if (records.has(id)) active.add(id) },
    end(id) { active.delete(id) },
    charge(id, usd) {
      const r = records.get(id)
      if (!r || !(usd > 0) || !Number.isFinite(usd)) return
      r.spentUsd += usd
      save()
    },
    isClosed: (id) => records.get(id)?.closed === true,
    async finish(id) {
      const r = records.get(id)
      if (!r) return
      active.delete(id)
      r.closed = true
      save()
      await settleOne(r)
    },
    flush() {
      if (flushing) return flushing
      flushing = (async () => {
        const t = now()
        for (const r of [...records.values()]) {
          if (active.has(r.id)) continue
          if (t - r.at > FORGET_AFTER_MS) { records.delete(r.id); continue }
          if (r.closed || t - r.at > OPEN_RECORD_DEAD_AFTER_MS) { r.closed = true; await settleOne(r) }
        }
        save()
      })().catch(() => undefined).finally(() => { flushing = null })
      return flushing
    },
    records: () => [...records.values()].map((r) => ({ ...r })),
  }
}
