// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { handle, rateLimited, type Deps } from '../bizintel-site-audit.mts'
import { createGuardedFetcher } from '../_shared/bizintelAudit/guardedFetcher'
import { GOOD, BAD, LOGIN, memoryFetcher } from '../../../src/lib/bizintel/audit/__tests__/fixtures.js'

const req = (body: unknown, token = 'good') => new Request('https://smartvid.app/api/bizintel/site-audit', { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })
const SITE = { '/': { html: GOOD.replace('</main>', '<a href="/services">S</a><a href="/old">o</a></main>') }, '/services': { html: BAD }, '/robots.txt': { html: 'User-agent: *\nDisallow:', type: 'text/plain' } }
const deps = (over: Partial<Deps> = {}): Deps => ({ fetcher: memoryFetcher(SITE).fetcher, verify: async (t) => (t === 'good' ? { userId: `user_${Math.random()}` } : null), ...over })
let n = 0
beforeEach(() => { n += 1 })

describe('POST /api/bizintel/site-audit', () => {
  it('requires a signed-in user and a POST', async () => {
    expect((await handle(req({ url: 'site.test' }, ''), deps())).status).toBe(401)
    expect((await handle(req({ url: 'site.test' }, 'bad'), deps())).status).toBe(401)
    expect((await handle(new Request('https://x/', { method: 'GET' }), deps())).status).toBe(405)
  })
  it('validates the address', async () => {
    const r = await handle(req({ url: '' }), deps()); expect(r.status).toBe(400); expect((await r.json()).code).toBe('INVALID_URL')
  })
  it('returns a prioritised report (and treats a bare host as https)', async () => {
    const seen: string[] = []
    const m = memoryFetcher(SITE)
    const r = await handle(req({ url: 'site.test', maxPages: 4 }), deps({ fetcher: async (u, o) => { seen.push(u); return m.fetcher(u, o) } }))
    const body = await r.json()
    expect(r.status).toBe(200); expect(body.ok).toBe(true)
    expect(seen[0]).toBe('https://site.test/')
    expect(body.report.summary.total).toBeGreaterThan(5)
    expect(body.report.checklist[0].severity).toBe('high')
    expect(body.report.disclaimers.join(' ')).toMatch(/not measured/i)
  })
  it('answers 422 CONTENT_RESTRICTED for a login wall', async () => {
    const r = await handle(req({ url: 'https://site.test' }), deps({ fetcher: memoryFetcher({ '/': { html: LOGIN } }).fetcher }))
    expect(r.status).toBe(422); expect((await r.json()).code).toBe('CONTENT_RESTRICTED')
  })
  it('refuses private, loopback and metadata addresses through the real SSRF guard', async () => {
    for (const url of ['http://127.0.0.1:8080/', 'http://169.254.169.254/latest/meta-data/', 'http://10.1.2.3/', 'http://localhost/']) {
      const r = await handle(req({ url }), deps({ fetcher: createGuardedFetcher() }))
      expect(r.status, url).toBe(400); expect((await r.json()).code).toBe('ADDRESS_NOT_ALLOWED')
    }
  })
  it('screenshots degrade gracefully: the HTML audit still returns with a note', async () => {
    const noBrowser = await (await handle(req({ url: 'https://site.test', screenshots: true }), deps())).json()
    expect(noBrowser.ok).toBe(true); expect(noBrowser.shotsNote).toMatch(/not available/)
    const failing = await (await handle(req({ url: 'https://site.test', screenshots: true }), deps({ capture: async () => { throw new Error('chromium missing') } }))).json()
    expect(failing.ok).toBe(true); expect(failing.shotsNote).toMatch(/could not be captured/)
    const withShots = await (await handle(req({ url: 'https://site.test', screenshots: true }), deps({ capture: async () => ({ note: '', desktop: { width: 1440, height: 900, image: 'data:image/jpeg;base64,AA', probe: {} as never, contrast: [], tapTargets: [] }, mobile: { width: 390, height: 844, image: 'data:image/jpeg;base64,AA', probe: {} as never, contrast: [], tapTargets: [{ x: 1, y: 1, w: 10, h: 10, label: 'x' }] } }) }))).json()
    expect(withShots.shots.mobile.width).toBe(390)
    expect(withShots.report.accessibility.items.some((i: { id: string }) => i.id === 'browser-tap-targets')).toBe(true)
  })
  it('rate limits per user', async () => {
    const d = { ...deps(), verify: async () => ({ userId: `limited_${n}` }) }
    const codes: number[] = []
    for (let i = 0; i < 14; i += 1) codes.push((await handle(req({ url: 'https://site.test', maxPages: 1 }), d)).status)
    expect(codes.slice(0, 12).every((c) => c === 200)).toBe(true); expect(codes.slice(12)).toEqual([429, 429])
    expect(rateLimited('x', 1)).toBe(false); expect(rateLimited('x', 1)).toBe(true)
  })
})
