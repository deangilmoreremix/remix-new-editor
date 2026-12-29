/**
 * Shared rate gate for every request the app makes to Nominatim.
 *
 * Nominatim's public instance allows roughly one request per second. The
 * policy is about the REQUEST RATE, not about how many requests may be in
 * flight at once, so this gate only paces the moment a request is STARTED:
 *
 *  - consecutive starts are always at least `MIN_REQUEST_INTERVAL_MS` apart,
 *    process-wide (the gate is module-level on purpose — it must cover every
 *    caller in the process, not just one request);
 *  - requests may overlap while they are in flight, so a slow response never
 *    blocks the next query. That is what keeps the Lead Finder search inside
 *    its latency budget: three Nominatim queries cost ~2.2s of pacing plus
 *    the slowest single response instead of the SUM of all three.
 *
 * The gate is shared by the geocoder (`nominatimProvider.ts`) and the
 * business-list search (`nominatimSearchProvider.ts`) so the app-wide rate
 * stays within policy no matter which one is used.
 */

import { createStartGate } from './startGate'

/**
 * Nominatim's public instance is limited to ~1 request/second. Every call is
 * paced through this interval so a burst of searches cannot exceed it.
 */
export const MIN_REQUEST_INTERVAL_MS = 1_100

const gate = createStartGate(MIN_REQUEST_INTERVAL_MS)

/**
 * Reserves the next request start slot and resolves once the caller may
 * issue its request. The returned promise resolves BEFORE the request is
 * sent, so callers must perform the request immediately after awaiting it.
 *
 * When `signal` aborts while the caller is queued, the reservation is
 * abandoned (no request start is consumed) and the call rejects with an
 * `AbortError`.
 */
export function reserveNominatimStart(signal?: AbortSignal): Promise<void> {
  return gate.reserve(signal)
}

/** Test-only helper. Resets the gate so a fresh test starts from a clean state. */
export function __resetNominatimRateGateForTests(): void {
  gate.reset()
}
