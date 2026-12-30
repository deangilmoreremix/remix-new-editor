/**
 * VO-10 slice D1: the Lead Finder's use of the free OpenStreetMap services (Overpass + Nominatim) follows their
 * usage policies. MOCKED-SERVICE tests only: `fetch` is stubbed, nothing here reaches the real Overpass or
 * Nominatim. They show the client code behaves as the policy asks against faked answers; they say nothing about
 * what the live services do.
 *
 *  - Overpass: one endpoint at a time with fallback, 429/Retry-After honoured, spaced starts, cached answers.
 *  - Nominatim: one shared client for every caller, >= 1 s between starts, cached answers, 429 honoured.
 *  - A generic app User-Agent without personal data.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  discoverBusinesses,
  AllOverpassProvidersFailed,
  OVERPASS_RESULT_LIMIT,
  OVERPASS_MIN_INTERVAL_MS,
  overpassCacheKey,
  buildOverpassQuery,
  __resetOverpassCircuitBreakerForTests,
} from '../overpassProvider'
import { geocodeLocation } from '../nominatimProvider'
import { geocodeText, __resetNominatimClientForTests, nominatimCacheKey } from '../nominatimClient'
import { __resetNominatimRateGateForTests } from '../nominatimRateGate'
import { OSM_USER_AGENT, OsmRateLimited, parseRetryAfterMs, BoundedTtlCache } from '../osmPolicy'

const EP = ['https://a.overpass.test/api/interpreter', 'https://b.overpass.test/api/interpreter', 'https://c.overpass.test/api/interpreter']
const search = (over: Record<string, unknown> = {}) => ({ niche: 'restaurants-food', latitude: 26.1, longitude: -80.1, radiusMiles: 10, __endpoints: EP, ...over })

const overpassOk = (name = 'Policy Eats') => ({
  ok: true, status: 200, headers: new Headers(),
  json: async () => ({ elements: [{ type: 'node', id: 1, lat: 26.1, lon: -80.1, tags: { amenity: 'restaurant', name } }] }),
}) as unknown as Response
const status = (code: number, headers: Record<string, string> = {}) => ({ ok: false, status: code, headers: new Headers(headers), json: async () => ({}) }) as unknown as Response
const nominatimOk = (lat = '1.5', lon = '2.5') => ({ ok: true, status: 200, headers: new Headers(), json: async () => [{ lat, lon, display_name: 'Somewhere' }] }) as unknown as Response

beforeEach(() => {
  __resetOverpassCircuitBreakerForTests()
  __resetNominatimClientForTests()
  __resetNominatimRateGateForTests()
  vi.restoreAllMocks()
  // RNE's test setup installs a shared `global.fetch = vi.fn()`; reset it so calls and implementations do not leak between tests.
  if (vi.isMockFunction(globalThis.fetch)) vi.mocked(globalThis.fetch).mockReset()
})
afterEach(() => vi.restoreAllMocks())

describe('Overpass: one endpoint at a time', () => {
  it('never has two requests in flight and stops at the first endpoint that answers', async () => {
    let inFlight = 0; let maxInFlight = 0
    const urls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      urls.push(String(input)); inFlight++; maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((r) => setTimeout(r, 5)); inFlight--
      return overpassOk()
    })
    const records = await discoverBusinesses(search())
    expect(records).toHaveLength(1)
    expect(urls).toEqual([EP[0]]) // b and c are never asked
    expect(maxInFlight).toBe(1)
  })

  it('falls back to the next endpoint only after a failure, in order', async () => {
    const urls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      urls.push(String(input))
      if (urls.length === 1) return status(502)
      if (urls.length === 2) throw new Error('socket hang up')
      return overpassOk()
    })
    await expect(discoverBusinesses(search())).resolves.toHaveLength(1)
    expect(urls).toEqual(EP)
  }, 15_000)

  it('the default endpoint list is small, ordered, and has no third-party maps.mail.ru', async () => {
    const urls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => { urls.push(String(input)); throw new Error('down') })
    await expect(discoverBusinesses({ ...search(), __endpoints: undefined })).rejects.toBeInstanceOf(AllOverpassProvidersFailed)
    expect(urls).toHaveLength(3) // one attempt per endpoint, no parallel burst of five, no retry loop
    expect(urls.every((u) => /^https:\/\/(overpass-api\.de|overpass\.kumi\.systems|lz4\.overpass-api\.de)\//.test(u))).toBe(true)
    expect(urls.join(' ')).not.toMatch(/mail\.ru/)
    expect(new Set(urls).size).toBe(3)
  }, 15_000)
})

describe('Overpass: 429 / Retry-After', () => {
  it('moves on from a 429, remembers Retry-After, and does not contact that endpoint again until it passes', async () => {
    const urls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const u = String(input); urls.push(u)
      return u === EP[0] ? status(429, { 'Retry-After': '42' }) : overpassOk()
    })
    await discoverBusinesses(search({ radiusMiles: 10 }))
    expect(urls).toEqual([EP[0], EP[1]])
    urls.length = 0
    await discoverBusinesses(search({ radiusMiles: 5 })) // a different query, so not served from the cache
    expect(urls).toEqual([EP[1]]) // EP[0] is cooling down
  }, 15_000)

  it('when every endpoint asks us to wait, throws with retryAfterMs and sends no further requests', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => status(429, { 'Retry-After': '30' }))
    const err = await discoverBusinesses(search()).catch((e) => e)
    expect(err).toBeInstanceOf(AllOverpassProvidersFailed)
    expect(err.message).toMatch(/All Overpass providers failed/)
    expect(err.retryAfterMs).toBeGreaterThan(25_000)
    expect(err.retryAfterMs).toBeLessThanOrEqual(30_000)
    const calls = f.mock.calls.length
    const again = await discoverBusinesses(search({ radiusMiles: 3 })).catch((e) => e)
    expect(again).toBeInstanceOf(AllOverpassProvidersFailed)
    expect(again.retryAfterMs).toBeGreaterThan(0)
    expect(f.mock.calls.length).toBe(calls) // nothing hammers a service that asked for quiet
  }, 15_000)

  it('parses Retry-After as seconds or an HTTP date and clamps it', () => {
    expect(parseRetryAfterMs('7', 1000)).toBe(7000)
    expect(parseRetryAfterMs(null, 1234)).toBe(1234)
    expect(parseRetryAfterMs('Wed, 21 Oct 2026 07:28:30 GMT', 0, Date.parse('Wed, 21 Oct 2026 07:28:00 GMT'))).toBe(30_000)
    expect(parseRetryAfterMs('3600', 0)).toBe(3_600_000) // an hour is honoured, not cut to 5 minutes
    expect(parseRetryAfterMs('99999999', 0)).toBe(24 * 60 * 60_000) // sane absolute ceiling: 24 h
    expect(parseRetryAfterMs('garbage', 500)).toBe(500)
  })
})

describe('Overpass: cache and rate gate', () => {
  it('a repeated search is answered from memory without any request', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => overpassOk())
    await discoverBusinesses(search())
    expect(f).toHaveBeenCalledTimes(1)
    const second = await discoverBusinesses(search())
    expect(second).toHaveLength(1)
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('a failure is never cached', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => status(500))
    await expect(discoverBusinesses(search({ __endpoints: [EP[0]] }))).rejects.toBeInstanceOf(AllOverpassProvidersFailed)
    f.mockImplementation(async () => overpassOk())
    await expect(discoverBusinesses(search({ __endpoints: [EP[0]] }))).resolves.toHaveLength(1)
  })

  it('cache key folds whitespace and rounds coordinates; the cache is bounded and expires', () => {
    expect(overpassCacheKey('a  b (1.123456,2.0000001)')).toBe(overpassCacheKey(' a b (1.123499,2.0000002) '))
    const c = new BoundedTtlCache<number>(2, 1000)
    c.set('a', 1); c.set('b', 2); c.set('c', 3)
    expect(c.size).toBe(2); expect(c.get('a')).toBeUndefined(); expect(c.get('c')).toBe(3)
    vi.useFakeTimers(); c.set('d', 4); vi.advanceTimersByTime(1001); expect(c.get('d')).toBeUndefined(); vi.useRealTimers()
  })

  it('spaces request starts by at least the shared gate interval', async () => {
    const starts: number[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => { starts.push(Date.now()); return overpassOk() })
    await Promise.all([discoverBusinesses(search({ radiusMiles: 4 })), discoverBusinesses(search({ radiusMiles: 6 }))])
    expect(starts).toHaveLength(2)
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(OVERPASS_MIN_INTERVAL_MS - 20)
  }, 15_000)

  it('the result cap is the named constant (50) and is written into the query; results are de-duplicated', async () => {
    expect(OVERPASS_RESULT_LIMIT).toBe(50)
    expect(buildOverpassQuery({ south: 1, west: 1, north: 2, east: 2, tags: [['amenity', 'cafe']] })).toMatch(/out body 50;$/)
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ({
      ok: true, status: 200, headers: new Headers(),
      json: async () => ({ elements: [
        { type: 'node', id: 1, lat: 26.1, lon: -80.1, tags: { amenity: 'restaurant', name: 'Same Place' } },
        { type: 'node', id: 1, lat: 26.1, lon: -80.1, tags: { amenity: 'restaurant', name: 'Same Place' } },
      ] }),
    }) as unknown as Response)
    expect(await discoverBusinesses(search())).toHaveLength(1)
  })

  it('sends the generic app User-Agent, with no personal data', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => overpassOk())
    await discoverBusinesses(search())
    const headers = (f.mock.calls[0][1] as RequestInit).headers as Record<string, string>
    expect(headers['User-Agent']).toBe(OSM_USER_AGENT)
    expect(OSM_USER_AGENT).not.toMatch(/@/) // no email address
    expect(OSM_USER_AGENT).not.toMatch(/dean|gilmore|remix/i) // no person's name
    expect(OSM_USER_AGENT).toMatch(/^[A-Za-z0-9-]+\/\d/) // app/version
  })
})

describe('Nominatim: shared client', () => {
  it('the finder geocoder spaces request starts >= 1 s apart (shared gate), sends one User-Agent and caches', async () => {
    const starts: number[] = []
    const headers: Array<Record<string, string>> = []
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_u, init) => {
      starts.push(Date.now()); headers.push((init as RequestInit).headers as Record<string, string>)
      return nominatimOk()
    })
    const [a] = await Promise.all([geocodeLocation('Tampa, FL'), geocodeLocation('Austin, TX')])
    expect(a.latitude).toBe(1.5)
    expect(starts).toHaveLength(2)
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(1000) // Nominatim policy: max 1 request per second
    expect(headers.every((h) => h['User-Agent'] === OSM_USER_AGENT)).toBe(true)
    await geocodeLocation('tampa,   fl')
    expect(f).toHaveBeenCalledTimes(2) // cache hit
  }, 15_000)

  it('a 429 closes the client until Retry-After passes: later lookups send nothing and report the wait', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => status(429, { 'Retry-After': '90' }))
    const err = await geocodeLocation('First Place').catch((e) => e)
    expect(err).toBeInstanceOf(OsmRateLimited)
    expect(err.retryAfterMs).toBe(90_000)
    const again = await geocodeLocation('Second Place').catch((e) => e)
    expect(again).toBeInstanceOf(OsmRateLimited)
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('cache keys fold case, whitespace and parameter order', () => {
    expect(nominatimCacheKey('https://nominatim.openstreetmap.org/search?q=Foo%20%20Bar&format=jsonv2'))
      .toBe(nominatimCacheKey('https://nominatim.openstreetmap.org/search?format=jsonv2&q=foo bar'))
  })

  it('geocodeText returns null for no match and does a single lookup (never autocomplete or bulk)', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => [] }) as unknown as Response)
    expect(await geocodeText('zzz nothing')).toBeNull()
    const url = new URL(String(f.mock.calls[0][0]))
    expect(url.origin).toBe('https://nominatim.openstreetmap.org')
    expect(url.searchParams.get('limit')).toBe('1')
  })
})
