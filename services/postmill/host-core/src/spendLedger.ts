/**
 * Per-account running spend total for paid generation: a daily and a monthly cap per customer (UTC days and months).
 *
 * Until now every ceiling was per batch or per call (`spendPolicy.ts`, `maxSpendUsdPerCall`). This is the only thing that adds
 * up what ONE customer has been authorized to spend across batches, agents and days. It counts AUTHORIZED money, not provider
 * bills: when a person approves a plan (approve_spend) or the bridge token grants a batch, the authorized maximum is reserved
 * here, and a request that would pass the daily or the monthly cap is refused BEFORE anything is signed. A reservation that is
 * never used still counts for that day (the safe direction); it is given back only through `release`, which the host calls
 * when it knows nothing was sent to the provider.
 *
 * Concurrency without a database function (the migration guard allows none): each period row has a `version`, and a change is one
 * conditional update `... WHERE version = N` (compare and swap), so two simultaneous approvals cannot both pass a cap that has
 * room for one. The table also has CHECK (reserved_usd <= cap_usd) as a second, database level backstop (0005 migration).
 * A crash between the two period updates over-counts (never under-counts); `reserve` rolls the first period back when the second
 * is refused or fails.
 *
 * Fails closed: a store error propagates (the caller answers 503 and signs nothing). The tracker for this is in
 * docs/postmill/DEPLOYMENT_CONFIGURATION.md ("Spend ledger").
 */
export type PeriodKind = 'day' | 'month'

export interface LedgerPeriodRow {
  userId: string
  kind: PeriodKind
  key: string
  reservedUsd: number
  capUsd: number
  version: number
}
export interface LedgerEntry {
  userId: string
  ref: string
  source: string
  amountUsd: number
  createdAt: string
  releasedAt: string | null
}

/** Durable port. `casPeriod` MUST be one atomic conditional update; `insertEntry` MUST be unique on (userId, ref). */
export interface SpendLedgerStore {
  getPeriod(userId: string, kind: PeriodKind, key: string): Promise<LedgerPeriodRow | null>
  /** False when the row already exists. */
  createPeriod(row: Omit<LedgerPeriodRow, 'version'>): Promise<boolean>
  /** True only when the row still had `expectedVersion`; then it holds `next` and version + 1. */
  casPeriod(userId: string, kind: PeriodKind, key: string, expectedVersion: number, next: { reservedUsd: number; capUsd: number }): Promise<boolean>
  getEntry(userId: string, ref: string): Promise<LedgerEntry | null>
  /** False when (userId, ref) already exists. */
  insertEntry(entry: LedgerEntry): Promise<boolean>
  /** True only for the one caller that flipped an unreleased entry to released. */
  releaseEntry(userId: string, ref: string, releasedAt: string): Promise<boolean>
  /** This customer's reservations of one `source` that have not been released, oldest first, at most `limit`. Read only (the reservation sweep, agentReservations.ts). */
  listUnreleased(userId: string, source: string, limit: number): Promise<LedgerEntry[]>
}

export interface LedgerCaps {
  /** Most USD one customer may be authorized for in one UTC day. null = no daily cap. */
  dailyUsd: number | null
  /** Most USD in one UTC month. null = no monthly cap. */
  monthlyUsd: number | null
}

export type SettleResult =
  | { ok: true; /** USD given back by THIS call (0 when nothing was left to give back or it was already settled). */ releasedUsd: number; /** USD that stays counted as spent. */ keptUsd: number; alreadySettled: boolean; usage: LedgerUsage }
  | { ok: false; code: 'invalid_amount' | 'unknown_reservation' | 'not_settleable'; message: string }

export type ReserveResult =
  | { ok: true; duplicate: boolean; usage: LedgerUsage }
  | { ok: false; code: 'invalid_amount' | 'daily_cap' | 'monthly_cap'; message: string; usage?: LedgerUsage }

export interface LedgerUsage {
  day: { key: string; reservedUsd: number; capUsd: number | null; remainingUsd: number | null }
  month: { key: string; reservedUsd: number; capUsd: number | null; remainingUsd: number | null }
}

const EPS = 1e-9
const MAX_RETRIES = 25
/** Whole cents, rounded UP: a reservation never rounds in the customer's favour. */
export const toCents = (usd: number) => Math.ceil(Math.round(usd * 1e6) / 1e4) / 100
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const monthKey = (ms: number) => new Date(ms).toISOString().slice(0, 7)
const REF = /^[A-Za-z0-9_.:@-]{1,200}$/
const SETTLED_SUFFIX = ':settled'

export function ledgerCapsFromEnv(env: Record<string, string | undefined>): LedgerCaps | null {
  const num = (v: string | undefined) => {
    const t = String(v ?? '').trim()
    if (!t) return null
    const n = Number(t)
    return Number.isFinite(n) && n > 0 ? n : NaN
  }
  const dailyUsd = num(env.POSTMILL_SPEND_DAILY_CAP_USD)
  const monthlyUsd = num(env.POSTMILL_SPEND_MONTHLY_CAP_USD)
  if (Number.isNaN(dailyUsd) || Number.isNaN(monthlyUsd)) throw new Error('POSTMILL_SPEND_DAILY_CAP_USD and POSTMILL_SPEND_MONTHLY_CAP_USD must be numbers greater than 0')
  if (dailyUsd === null && monthlyUsd === null) return null
  if (dailyUsd !== null && monthlyUsd !== null && dailyUsd > monthlyUsd) throw new Error('the daily spend cap cannot be above the monthly cap')
  return { dailyUsd, monthlyUsd }
}

export function createSpendLedger(deps: { store: SpendLedgerStore; caps: LedgerCaps; now?: () => number }) {
  const { store, caps } = deps
  const now = deps.now ?? Date.now
  if (caps.dailyUsd === null && caps.monthlyUsd === null) throw new Error('a spend ledger needs a daily or a monthly cap')
  // A cap the table cannot hold (CHECK reserved <= cap) is stored as a very large number rather than null.
  const UNLIMITED = 1e9
  const capFor = (kind: PeriodKind) => (kind === 'day' ? caps.dailyUsd : caps.monthlyUsd)
  const periods = (t: number): Array<{ kind: PeriodKind; key: string }> => [{ kind: 'month', key: monthKey(t) }, { kind: 'day', key: dayKey(t) }]

  /** Move one period by `delta` (positive reserves, negative gives back). Returns the new total, or the refusal. */
  async function move(userId: string, kind: PeriodKind, key: string, delta: number): Promise<{ ok: true; reservedUsd: number } | { ok: false; reservedUsd: number }> {
    const cap = capFor(kind)
    for (let i = 0; i < MAX_RETRIES; i++) {
      let row = await store.getPeriod(userId, kind, key)
      if (!row) {
        if (delta < 0) return { ok: true, reservedUsd: 0 }
        await store.createPeriod({ userId, kind, key, reservedUsd: 0, capUsd: cap ?? UNLIMITED })
        row = await store.getPeriod(userId, kind, key)
        if (!row) continue
      }
      const next = Math.max(0, Math.round((row.reservedUsd + delta) * 100) / 100)
      if (delta > 0 && cap !== null && next > cap + EPS) return { ok: false, reservedUsd: row.reservedUsd }
      if (await store.casPeriod(userId, kind, key, row.version, { reservedUsd: next, capUsd: cap ?? UNLIMITED })) return { ok: true, reservedUsd: next }
    }
    throw new Error('spend ledger is busy; nothing was reserved')
  }

  async function usage(userId: string, t = now()): Promise<LedgerUsage> {
    const out: Record<string, LedgerUsage['day']> = {}
    for (const p of periods(t)) {
      const row = await store.getPeriod(userId, p.kind, p.key)
      const capUsd = capFor(p.kind)
      const reservedUsd = row?.reservedUsd ?? 0
      out[p.kind] = { key: p.key, reservedUsd, capUsd, remainingUsd: capUsd === null ? null : Math.max(0, Math.round((capUsd - reservedUsd) * 100) / 100) }
    }
    return { day: out.day, month: out.month }
  }

  return {
    caps,
    usage,
    /** Reserve `amountUsd` for this customer under a unique `ref` (the same ref twice counts once). Signs and sends nothing. */
    async reserve(input: { userId: string; ref: string; amountUsd: number; source: string }): Promise<ReserveResult> {
      const { userId, ref, source } = input
      if (!userId || !REF.test(ref) || !/^[a-z_]{1,24}$/.test(source)) return { ok: false, code: 'invalid_amount', message: 'The reservation is malformed.' }
      if (typeof input.amountUsd !== 'number' || !Number.isFinite(input.amountUsd) || input.amountUsd <= 0) return { ok: false, code: 'invalid_amount', message: 'The amount must be greater than 0.' }
      const amountUsd = toCents(input.amountUsd)
      const t = now()
      const existing = await store.getEntry(userId, ref)
      if (existing) return { ok: true, duplicate: true, usage: await usage(userId, t) }

      const done: Array<{ kind: PeriodKind; key: string }> = []
      const giveBack = async () => { for (const d of done) await move(userId, d.kind, d.key, -amountUsd).catch(() => undefined) }
      try {
        for (const p of periods(t)) {
          const r = await move(userId, p.kind, p.key, amountUsd)
          if (!r.ok) {
            await giveBack()
            const left = Math.max(0, Math.round(((capFor(p.kind) ?? 0) - r.reservedUsd) * 100) / 100)
            return {
              ok: false, code: p.kind === 'day' ? 'daily_cap' : 'monthly_cap',
              message: `This would pass your ${p.kind === 'day' ? 'daily' : 'monthly'} spending limit of ${(capFor(p.kind) ?? 0).toFixed(2)} USD (${left.toFixed(2)} USD left). Nothing was approved.`,
              usage: await usage(userId, t),
            }
          }
          done.push(p)
        }
        const inserted = await store.insertEntry({ userId, ref, source, amountUsd, createdAt: new Date(t).toISOString(), releasedAt: null })
        if (!inserted) { await giveBack(); return { ok: true, duplicate: true, usage: await usage(userId, t) } }
      } catch (e) {
        await giveBack()
        throw e
      }
      return { ok: true, duplicate: false, usage: await usage(userId, t) }
    },

    /** This customer's unreleased reservations of one source, oldest first (used only by the agent reservation sweep). */
    async openEntries(userId: string, source: string, limit = 50): Promise<LedgerEntry[]> {
      return store.listUnreleased(userId, source, Math.max(1, Math.min(200, Math.floor(limit))))
    },

    /**
     * Close a bridge reservation (source `bridge`, ref `bridge:<authorization id>`) once the batch that used it is over, giving back the part that was
     * never spent. `spentUsd` is what the host reports it spent under that authorization (calls made x unit price; a provider call that failed counts
     * as spent). It is rounded UP to whole cents and clamped to the reserved amount, so the ledger can never be left below what was reserved minus
     * what was reported, and never gives back more than was reserved.
     *
     * No schema change: the entry itself is flipped to released (so `release` and the sweeps can never give its full amount back later) and a marker
     * entry `<ref>:settled` records how much was given back. The marker insert is the exactly-once claim (unique on user and ref), so a repeated call,
     * a retry and two tabs give back once; the second answer is `alreadySettled`. Order is claim, close, give back: a crash in between leaves the
     * money reserved (over-counted for the rest of the period), never released twice. The entry is looked up by (customer, ref), so another
     * customer's reservation is "unknown" here. A store error propagates (the caller answers 503 and the host tries again later).
     */
    async settle(input: { userId: string; ref: string; spentUsd: number }): Promise<SettleResult> {
      const { userId, ref } = input
      if (!userId || !REF.test(ref) || !ref.startsWith('bridge:') || ref.endsWith(SETTLED_SUFFIX)) return { ok: false, code: 'unknown_reservation', message: 'There is no such reservation.' }
      if (typeof input.spentUsd !== 'number' || !Number.isFinite(input.spentUsd) || input.spentUsd < 0) return { ok: false, code: 'invalid_amount', message: 'The spent amount must be 0 or more.' }
      const entry = await store.getEntry(userId, ref)
      if (!entry) return { ok: false, code: 'unknown_reservation', message: 'There is no such reservation.' }
      if (entry.source !== 'bridge') return { ok: false, code: 'not_settleable', message: 'That reservation is not a batch reservation.' }
      const reserved = entry.amountUsd
      const t = now()
      const kept = Math.min(reserved, input.spentUsd === 0 ? 0 : toCents(input.spentUsd))
      const unused = Math.max(0, Math.round((reserved - kept) * 100) / 100)
      const settled = async (releasedUsd: number, already: boolean): Promise<SettleResult> => {
        const marker = already ? await store.getEntry(userId, ref + SETTLED_SUFFIX) : null
        const given = marker ? marker.amountUsd : releasedUsd
        return { ok: true, releasedUsd: already ? 0 : releasedUsd, keptUsd: Math.max(0, Math.round((reserved - given) * 100) / 100), alreadySettled: already, usage: await usage(userId, t) }
      }
      if (entry.releasedAt) return settled(0, true)
      if (unused > 0) {
        const claimed = await store.insertEntry({ userId, ref: ref + SETTLED_SUFFIX, source: 'bridge', amountUsd: unused, createdAt: new Date(t).toISOString(), releasedAt: new Date(t).toISOString() })
        if (!claimed) return settled(0, true)
      }
      if (!(await store.releaseEntry(userId, ref, new Date(t).toISOString()))) return settled(0, true)
      if (unused > 0) {
        const created = Date.parse(entry.createdAt)
        for (const p of periods(created)) await move(userId, p.kind, p.key, -unused)
      }
      return settled(unused, false)
    },

    /** Give a reservation back (only when nothing was sent to the provider). Once per ref; false when unknown or already released. */
    async release(userId: string, ref: string): Promise<boolean> {
      const entry = await store.getEntry(userId, ref)
      if (!entry || entry.releasedAt) return false
      const at = now()
      if (!(await store.releaseEntry(userId, ref, new Date(at).toISOString()))) return false
      // Give back to the periods the entry was reserved in (its own creation time), not today's.
      const created = Date.parse(entry.createdAt)
      for (const p of periods(created)) await move(userId, p.kind, p.key, -entry.amountUsd)
      return true
    },
  }
}
export type SpendLedger = ReturnType<typeof createSpendLedger>

/** TESTS AND LOCAL DEV ONLY. Same compare and swap semantics as the database. */
export function createInMemoryLedgerStore(): SpendLedgerStore & { periods: Map<string, LedgerPeriodRow>; entries: Map<string, LedgerEntry> } {
  const periods = new Map<string, LedgerPeriodRow>()
  const entries = new Map<string, LedgerEntry>()
  const pk = (u: string, k: string, key: string) => `${u}|${k}|${key}`
  return {
    periods, entries,
    async getPeriod(u, k, key) { const r = periods.get(pk(u, k, key)); return r ? { ...r } : null },
    async createPeriod(row) { const k = pk(row.userId, row.kind, row.key); if (periods.has(k)) return false; periods.set(k, { ...row, version: 0 }); return true },
    async casPeriod(u, k, key, v, next) {
      const r = periods.get(pk(u, k, key))
      if (!r || r.version !== v) return false
      if (next.reservedUsd > next.capUsd + EPS) throw new Error('check constraint: reserved_usd <= cap_usd')
      r.reservedUsd = next.reservedUsd; r.capUsd = next.capUsd; r.version = v + 1
      return true
    },
    async getEntry(u, ref) { const e = entries.get(`${u}|${ref}`); return e ? { ...e } : null },
    async insertEntry(e) { const k = `${e.userId}|${e.ref}`; if (entries.has(k)) return false; entries.set(k, { ...e }); return true },
    async releaseEntry(u, ref, at) { const e = entries.get(`${u}|${ref}`); if (!e || e.releasedAt) return false; e.releasedAt = at; return true },
    async listUnreleased(u, source, limit) {
      return [...entries.values()].filter((e) => e.userId === u && e.source === source && !e.releasedAt).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).slice(0, limit).map((e) => ({ ...e }))
    },
  }
}

/** PostgREST store over the `postmill` schema (tables from migration 0005). Service role, server only. */
export interface LedgerPostgrestConfig {
  url: string
  serviceKey: string
  fetchImpl?: (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>
}
export const POSTMILL_SCHEMA = 'postmill'

/** Low level PostgREST caller for tables in the `postmill` schema (Accept-Profile / Content-Profile). Shared by the ledger and the agent stores. */
export function createPostmillSchemaCaller(cfg: LedgerPostgrestConfig) {
  const doFetch = cfg.fetchImpl ?? ((url, init) => fetch(url, init as RequestInit) as never as ReturnType<NonNullable<LedgerPostgrestConfig['fetchImpl']>>)
  return async (path: string, method: string, body?: unknown, prefer?: string) => {
    const res = await doFetch(`${cfg.url}/rest/v1/${path}`, {
      method,
      headers: {
        apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, 'Content-Type': 'application/json',
        'Accept-Profile': POSTMILL_SCHEMA, 'Content-Profile': POSTMILL_SCHEMA, ...(prefer ? { Prefer: prefer } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    let data: unknown = null
    try { data = text ? JSON.parse(text) : null } catch { data = null }
    return { status: res.status, ok: res.ok, data }
  }
}
type Caller = ReturnType<typeof createPostmillSchemaCaller>
const failed = (what: string, status: number) => Object.assign(new Error(`${what} failed (HTTP ${status})`), { status })
const enc = encodeURIComponent
const num = (v: unknown) => Number(v)

export function createPostgrestLedgerStore(cfg: LedgerPostgrestConfig, caller: Caller = createPostmillSchemaCaller(cfg)): SpendLedgerStore {
  const toPeriod = (r: any): LedgerPeriodRow => ({ userId: r.user_id, kind: r.period_kind, key: r.period_key, reservedUsd: num(r.reserved_usd), capUsd: num(r.cap_usd), version: num(r.version) })
  const toEntry = (r: any): LedgerEntry => ({ userId: r.user_id, ref: r.ref, source: r.source, amountUsd: num(r.amount_usd), createdAt: r.created_at, releasedAt: r.released_at ?? null })
  const pq = (u: string, k: string, key: string) => `user_id=eq.${enc(u)}&period_kind=eq.${enc(k)}&period_key=eq.${enc(key)}`
  return {
    async getPeriod(u, k, key) {
      const r = await caller(`spend_ledger_period?${pq(u, k, key)}&select=*&limit=1`, 'GET')
      if (!r.ok) throw failed('ledger read', r.status)
      return Array.isArray(r.data) && r.data[0] ? toPeriod(r.data[0]) : null
    },
    async createPeriod(row) {
      const r = await caller('spend_ledger_period', 'POST', { user_id: row.userId, period_kind: row.kind, period_key: row.key, reserved_usd: row.reservedUsd, cap_usd: row.capUsd, version: 0 }, 'return=minimal')
      if (r.status === 409) return false
      if (!r.ok) throw failed('ledger create', r.status)
      return true
    },
    async casPeriod(u, k, key, v, next) {
      const r = await caller(`spend_ledger_period?${pq(u, k, key)}&version=eq.${v}`, 'PATCH', { reserved_usd: next.reservedUsd, cap_usd: next.capUsd, version: v + 1, updated_at: new Date().toISOString() }, 'return=representation')
      if (!r.ok) throw failed('ledger update', r.status)
      return Array.isArray(r.data) && r.data.length === 1
    },
    async getEntry(u, ref) {
      const r = await caller(`spend_ledger_entry?user_id=eq.${enc(u)}&ref=eq.${enc(ref)}&select=*&limit=1`, 'GET')
      if (!r.ok) throw failed('ledger read', r.status)
      return Array.isArray(r.data) && r.data[0] ? toEntry(r.data[0]) : null
    },
    async insertEntry(e) {
      const r = await caller('spend_ledger_entry', 'POST', { user_id: e.userId, ref: e.ref, source: e.source, amount_usd: e.amountUsd, created_at: e.createdAt, ...(e.releasedAt ? { released_at: e.releasedAt } : {}) }, 'return=minimal')
      if (r.status === 409) return false
      if (!r.ok) throw failed('ledger entry', r.status)
      return true
    },
    async releaseEntry(u, ref, at) {
      const r = await caller(`spend_ledger_entry?user_id=eq.${enc(u)}&ref=eq.${enc(ref)}&released_at=is.null`, 'PATCH', { released_at: at }, 'return=representation')
      if (!r.ok) throw failed('ledger release', r.status)
      return Array.isArray(r.data) && r.data.length === 1
    },
    async listUnreleased(u, source, limit) {
      if (!/^[a-z_]{1,24}$/.test(source)) return []
      const r = await caller(`spend_ledger_entry?user_id=eq.${enc(u)}&source=eq.${enc(source)}&released_at=is.null&order=created_at.asc&limit=${Math.max(1, Math.min(200, Math.floor(limit)))}&select=*`, 'GET')
      if (!r.ok) throw failed('ledger list', r.status)
      return Array.isArray(r.data) ? r.data.map(toEntry) : []
    },
  }
}
