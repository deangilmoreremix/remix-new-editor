/**
 * The "this batch is over, give back what it did not spend" request of the bridge token endpoint (both host apps; the pure part lives here so the
 * two endpoints cannot drift). Body: `{ release: { authorizationId, spentUsd } }` next to the usual session authentication.
 *
 *   authorizationId  the id the token endpoint signed into the batch's spend authorization (`spend.authorizationId`, also the token id). The
 *                    ledger reference is derived from it HERE (`bridge:<id>`), never taken from the caller, and is looked up under the signed-in
 *                    customer's id, so another customer's reservation is "unknown" (404), exactly like one that never existed.
 *   spentUsd         what the host spent under that authorization (provider calls made x unit price, a failed submit counted as spent). The
 *                    ledger rounds it up to whole cents and clamps it to what was reserved (spendLedger.ts `settle`).
 *
 * The browser pays the provider directly with the customer's own key, so no server can see the real bill; this is the host's own report, the same
 * trust the per-batch limit already rests on. What the server does guarantee: at most the reserved amount is given back, once per reservation
 * (a repeat is `alreadySettled`), only for that customer's own `bridge` reservation, never below what was reported as spent, and a ledger that
 * cannot be read answers 503 (the host keeps the report and tries again).
 */
import type { SpendLedger } from './spendLedger'

export const SETTLE_ID = /^[A-Za-z0-9_-]{8,64}$/
const MAX_SPENT_USD = 1_000_000

export interface SettleReply { status: number; body: Record<string, unknown> }

export async function handleSettleRequest(userId: string, release: unknown, getLedger: () => SpendLedger | null): Promise<SettleReply> {
  if (!release || typeof release !== 'object' || Array.isArray(release)) return { status: 400, body: { error: 'bad_request' } }
  const r = release as Record<string, unknown>
  const keys = Object.keys(r)
  if (keys.some((k) => k !== 'authorizationId' && k !== 'spentUsd')) return { status: 400, body: { error: 'bad_request' } }
  if (typeof r.authorizationId !== 'string' || !SETTLE_ID.test(r.authorizationId)) return { status: 400, body: { error: 'bad_authorization_id' } }
  if (typeof r.spentUsd !== 'number' || !Number.isFinite(r.spentUsd) || r.spentUsd < 0 || r.spentUsd > MAX_SPENT_USD) return { status: 400, body: { error: 'bad_spent' } }
  let ledger: SpendLedger | null = null
  try { ledger = getLedger() } catch { return { status: 503, body: { error: 'ledger_unavailable' } } }
  // No ledger configured: nothing was ever reserved for this customer, so there is nothing to give back.
  if (!ledger) return { status: 200, body: { ok: true, releasedUsd: 0, keptUsd: 0, alreadySettled: false, ledger: 'not_configured' } }
  try {
    const out = await ledger.settle({ userId, ref: `bridge:${r.authorizationId}`, spentUsd: r.spentUsd })
    if (!out.ok) return { status: out.code === 'invalid_amount' ? 400 : 404, body: { error: out.code } }
    return { status: 200, body: { ok: true, releasedUsd: out.releasedUsd, keptUsd: out.keptUsd, alreadySettled: out.alreadySettled } }
  } catch {
    // The ledger could not be read or written: nothing was given back (the money stays counted, the safe direction).
    return { status: 503, body: { error: 'ledger_unavailable' } }
  }
}
