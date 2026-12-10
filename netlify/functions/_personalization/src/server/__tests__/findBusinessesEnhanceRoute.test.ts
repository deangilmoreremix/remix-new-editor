// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from '../../../shims/next-server'
import { POST, __clearEnhanceCacheForTests } from '../../../app/api/personalization/find-businesses/enhance/route'
import { __resetMapsCircuitForTests } from '../businessDiscovery/googleMapsProvider'

vi.mock('../personalizationLog', () => ({
  logPersonalization: vi.fn(),
  createCorrelationId: vi.fn(() => 'corr-1'),
  sanitizeForLog: vi.fn((s: unknown) => s),
}))

let ip = 1
const post = (body: unknown) =>
  new NextRequest('https://site.test/api/personalization/find-businesses/enhance', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.9.0.${ip++}`, 'x-nf-client-connection-ip': `10.9.0.${ip}` },
    body: JSON.stringify(body),
  })

const workerReply = (rows: unknown[], extra: Record<string, unknown> = {}) =>
  ({ ok: true, json: async () => ({ ok: true, rows, ...extra }) }) as Response

describe('POST /find-businesses/enhance', () => {
  const realFetch = globalThis.fetch
  beforeEach(() => {
    __clearEnhanceCacheForTests(); __resetMapsCircuitForTests()
    process.env.INTERNAL_FUNCTION_SECRET = 'secret'
  })
  afterEach(() => {
    globalThis.fetch = realFetch
    delete process.env.ENABLE_MAPS_BUSINESS_SOURCE
    delete process.env.MAPS_WORKER_URL
  })

  it('is off by default: answers enabled:false with no businesses and never calls a worker', async () => {
    const f = vi.fn(); globalThis.fetch = f as never
    const res = await POST(post({ niche: 'real-estate', location: 'Tampa, FL' }))
    const data = await res.json()
    expect(res.status).toBe(200)
    expect(data).toMatchObject({ enabled: false, businesses: [], count: 0 })
    expect(f).not.toHaveBeenCalled()
  })

  it('validates input when enabled', async () => {
    process.env.ENABLE_MAPS_BUSINESS_SOURCE = 'true'
    expect((await POST(post({ niche: 'nope', location: 'Tampa' }))).status).toBe(400)
    expect((await POST(post({ niche: 'real-estate', location: '' }))).status).toBe(400)
  })

  it('returns scraped businesses as GOOGLE_MAPS records and caches them', async () => {
    process.env.ENABLE_MAPS_BUSINESS_SOURCE = 'true'
    const f = vi.fn().mockResolvedValue(workerReply([{ name: 'Acme Realty', phone: '813-555-0100', website: 'https://acme.com', rating: 4.8, reviewCount: 55 }]))
    globalThis.fetch = f as never
    const data = await (await POST(post({ niche: 'real-estate', location: 'Tampa, FL' }))).json()
    expect(data.count).toBe(1)
    expect(data.businesses[0]).toMatchObject({ source: 'GOOGLE_MAPS', name: 'Acme Realty', rating: 4.8, websiteType: 'legit_website' })
    const again = await (await POST(post({ niche: 'real-estate', location: 'Tampa, FL' }))).json()
    expect(again.cached).toBe(true)
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('a blocked scrape yields an empty list (the OSM results stay), never an error', async () => {
    process.env.ENABLE_MAPS_BUSINESS_SOURCE = 'true'
    globalThis.fetch = vi.fn().mockResolvedValue(workerReply([], { blocked: true })) as never
    const res = await POST(post({ niche: 'real-estate', location: 'Tampa, FL' }))
    const data = await res.json()
    expect(res.status).toBe(200)
    expect(data).toMatchObject({ businesses: [], count: 0, blocked: true })
  })
})
