/**
 * VO-10 slice D1 (MOCKED-SERVICE test: fetch is stubbed, nothing reaches the real Nominatim).
 * The Lead Finder's geocoder and the Outreach site-shot map background use ONE Nominatim client:
 * one rate gate (>= 1 s between request starts), one cache, one User-Agent, one Retry-After memory.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { geocodeAddress } from '../app/api/outreach/site-shot/route'
import { geocodeLocation } from '../src/server/businessDiscovery/nominatimProvider'
import { geocodeText, __resetNominatimClientForTests } from '../src/server/businessDiscovery/nominatimClient'
import { __resetNominatimRateGateForTests } from '../src/server/businessDiscovery/nominatimRateGate'
import { OSM_USER_AGENT, OsmRateLimited } from '../src/server/businessDiscovery/osmPolicy'

const ok = (lat = '1.5', lon = '2.5') => ({ ok: true, status: 200, headers: new Headers(), json: async () => [{ lat, lon, display_name: 'Somewhere' }] }) as unknown as Response
const status = (code: number, headers: Record<string, string> = {}) => ({ ok: false, status: code, headers: new Headers(headers), json: async () => ({}) }) as unknown as Response

beforeEach(() => {
  __resetNominatimClientForTests(); __resetNominatimRateGateForTests(); vi.restoreAllMocks()
  // RNE's test setup installs a shared `global.fetch = vi.fn()`; reset it so calls and implementations do not leak between tests.
  if (vi.isMockFunction(globalThis.fetch)) vi.mocked(globalThis.fetch).mockReset()
})
afterEach(() => vi.restoreAllMocks())

describe('finder geocoder and site-shot share one Nominatim client', () => {
  it('uses one gate (>= 1 s apart), one cache and one User-Agent across both callers', async () => {
    const starts: number[] = []
    const headers: Array<Record<string, string>> = []
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => {
      starts.push(Date.now()); headers.push((init as RequestInit).headers as Record<string, string>)
      return ok()
    })
    const [a, b] = await Promise.all([geocodeLocation('Tampa, FL'), geocodeAddress('1 Market St, San Francisco')])
    expect(a.latitude).toBe(1.5)
    expect(b).toEqual({ lat: 1.5, lon: 2.5 })
    expect(starts).toHaveLength(2)
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(1000)
    expect(headers.every((h) => h['User-Agent'] === OSM_USER_AGENT)).toBe(true)
    // The same place asked through the OTHER caller is a cache hit: no third and fourth request.
    await geocodeAddress('tampa,   fl')
    await geocodeLocation('1 market st, san francisco')
    expect(f).toHaveBeenCalledTimes(2)
  }, 15_000)

  it('site-shot still gives null for a failed or empty lookup and accepts an injected fetch', async () => {
    const failing = vi.fn(async () => { throw new DOMException('The operation timed out.', 'TimeoutError') })
    expect(await geocodeAddress('nowhere lane 1', failing as unknown as typeof fetch)).toBeNull()
    const empty = vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => [] }) as unknown as Response)
    expect(await geocodeAddress('nowhere lane 2', empty as unknown as typeof fetch)).toBeNull()
  }, 15_000)

  it('a 429 seen by one caller stops the other from sending anything until Retry-After passes', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => status(429, { 'Retry-After': '90' }))
    expect(await geocodeAddress('First Place')).toBeNull() // site-shot: no map, no error
    const err = await geocodeLocation('Second Place').catch((e) => e) // finder: told how long to wait
    expect(err).toBeInstanceOf(OsmRateLimited)
    expect(err.retryAfterMs).toBeGreaterThan(80_000)
    expect(f).toHaveBeenCalledTimes(1)
    expect(geocodeText).toBeTypeOf('function')
  })
})
