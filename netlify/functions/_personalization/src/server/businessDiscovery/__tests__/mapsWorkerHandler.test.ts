// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

describe('maps worker handler', () => {
  beforeEach(() => {
    process.env.ENABLE_MAPS_BUSINESS_SOURCE = 'true'
    process.env.INTERNAL_FUNCTION_SECRET = 's3cret'
    vi.resetModules()
  })
  afterEach(() => { delete process.env.ENABLE_MAPS_BUSINESS_SOURCE; vi.useRealTimers() })

  const load = () => require('../../../../../personalization-maps-businesses.cjs')
  const event = (token?: string) => ({ httpMethod: 'POST', headers: token ? { 'x-internal-service-token': token } : {}, body: JSON.stringify({ keyword: 'Dentist', location: 'Tampa, FL' }) })

  it('rejects calls without the internal secret and is a 404 when the flag is off', async () => {
    const { createHandler } = load()
    expect((await createHandler({})(event())).statusCode).toBe(401)
    process.env.ENABLE_MAPS_BUSINESS_SOURCE = 'false'
    expect((await createHandler({})(event('s3cret'))).statusCode).toBe(404)
  })

  it('returns the scraped rows', async () => {
    const { createHandler } = load()
    const close = vi.fn().mockResolvedValue(undefined)
    const handler = createHandler({
      launchBrowser: async () => ({ close }),
      scrapeMapsListings: async () => ({ ok: true, blocked: false, rows: [{ name: 'A' }] }),
    })
    const res = await handler(event('s3cret'))
    expect(JSON.parse(res.body)).toMatchObject({ ok: true, rows: [{ name: 'A' }] })
    expect(close).toHaveBeenCalled()
  })

  it('stops waiting at the hard limit and returns the listings read so far', async () => {
    vi.useFakeTimers()
    const { createHandler } = load()
    const handler = createHandler({
      launchBrowser: async () => ({ close: async () => {} }),
      scrapeMapsListings: async (_b: unknown, opts: { sink: { rows: unknown[] } }) => {
        opts.sink.rows.push({ name: 'Early' })
        return new Promise(() => {}) // never finishes
      },
    })
    const pending = handler(event('s3cret'))
    await vi.advanceTimersByTimeAsync(22_100)
    const res = await pending
    expect(JSON.parse(res.body)).toMatchObject({ ok: true, partial: true, rows: [{ name: 'Early' }] })
  })
})
