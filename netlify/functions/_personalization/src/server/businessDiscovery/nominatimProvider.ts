/**
 * Nominatim geocoding provider for OpenStreetMap.
 *
 * Geocodes location strings into latitude/longitude coordinates.
 * Delegates to the shared Nominatim client (nominatimClient.ts): one rate gate, cache and User-Agent.
 *
 * Budget: the request is paced through the shared Nominatim rate gate (so
 * the app-wide ~1 req/s policy holds) and bounded by REQUEST_TIMEOUT, so a
 * stalled geocoder can never eat the route's whole request budget.
 *
 * REQUEST_TIMEOUT is 12s because the public Nominatim instance answers a
 * geocode in well under a second when it is healthy, but degrades into the
 * 5-10s range while it is rate-limiting a burst of clients. A 6s ceiling
 * turned that transient back-pressure into a hard search failure (measured:
 * 3 of 4 sequential location searches answered 504 while the geocoder was
 * itself answering in ~1s). The route's budget still contains it — see
 * `src/server/businessDiscovery/__tests__/zz-lead-finder-request-budget.test.ts`.
 */

import type { GeocodeResult } from './types'
import { geocodeText } from './nominatimClient'

const REQUEST_TIMEOUT = 12_000

export interface GeocodeOptions {
  /** Cancels the request when the caller's budget is spent. */
  signal?: AbortSignal
}

export async function geocodeLocation(
  location: string,
  options: GeocodeOptions = {},
): Promise<GeocodeResult> {
  const trimmed = location.trim()
  if (!trimmed) {
    throw new Error('Location is required')
  }

  // One shared client: rate gate, cache, User-Agent and Retry-After handling all live there.
  const result = await geocodeText(trimmed, { signal: options.signal, timeoutMs: REQUEST_TIMEOUT })
  if (!result) {
    throw new Error(`Location not found: "${trimmed}"`)
  }
  return result
}

/**
 * Test-only helper. Exposes the geocoder's timeout so tests can assert the
 * stage fits inside the route's request budget.
 */
export function __nominatimGeocodeBudgetForTests(): { requestTimeoutMs: number } {
  return { requestTimeoutMs: REQUEST_TIMEOUT }
}
