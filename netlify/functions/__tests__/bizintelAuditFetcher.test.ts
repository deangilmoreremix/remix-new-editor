// @vitest-environment node
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createGuardedFetcher, AUDIT_USER_AGENT, type Fetcher } from '../_shared/bizintelAudit/guardedFetcher'
import { runSiteAudit } from '../../../src/lib/bizintel/audit/runAudit.js'
import { reportToMarkdown } from '../../../src/lib/bizintel/audit/report.js'
import { GOOD, BAD, DUP_A } from '../../../src/lib/bizintel/audit/__tests__/fixtures.js'

const pinnedReturning = (responses: Array<{ status: number; headers?: Record<string, string>; body?: string }>, seen: Array<{ url: string; ua?: string }> = []) => {
  let i = 0
  return () => async (url: string, init?: { headers?: Record<string, string> }) => {
    const r = responses[Math.min(i++, responses.length - 1)]
    seen.push({ url: String(url), ua: init?.headers?.['user-agent'] })
    return new Response(r.body ?? '', { status: r.status, headers: { 'content-type': 'text/html', ...(r.headers || {}) } })
  }
}

describe('guarded fetcher (SSRF guard)', () => {
  it('refuses loopback, private, link-local and metadata addresses and non-http schemes without connecting', async () => {
    let connected = 0
    const f = createGuardedFetcher({ createPinnedFetch: (() => { connected += 1; return async () => new Response('x') }) as never })
    for (const u of ['http://127.0.0.1/', 'http://localhost:3000/', 'http://10.0.0.5/', 'http://192.168.1.1/', 'http://169.254.169.254/latest/meta-data/', 'http://[::1]/', 'http://metadata.google.internal/', 'http://2130706433/', 'file:///etc/passwd', 'ftp://example.com/']) {
      expect(await f(u), u).toMatchObject({ ok: false, error: 'blocked' })
    }
    expect(connected).toBe(0)
  })
  it('re-validates every redirect hop: a public address that redirects to the metadata address is refused', async () => {
    const seen: Array<{ url: string; ua?: string }> = []
    const f = createGuardedFetcher({ createPinnedFetch: pinnedReturning([{ status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } }], seen) as never })
    const r = await f('http://93.184.216.34/')
    expect(r).toMatchObject({ ok: false, error: 'blocked' })
    expect(seen).toHaveLength(1)
  })
  it('follows a safe redirect, sends the identifiable User-Agent and caps the body size', async () => {
    const seen: Array<{ url: string; ua?: string }> = []
    const f = createGuardedFetcher({ createPinnedFetch: pinnedReturning([{ status: 301, headers: { location: 'http://93.184.216.35/final' } }, { status: 200, body: 'A'.repeat(5000) }], seen) as never })
    const r = await f('http://93.184.216.34/', { maxBytes: 1000 })
    expect(r.ok).toBe(true); expect(r.url).toContain('93.184.216.35/final'); expect(r.text).toHaveLength(1000)
    expect(seen.map((s) => s.ua)).toEqual([AUDIT_USER_AGENT, AUDIT_USER_AGENT])
    expect(AUDIT_USER_AGENT).toMatch(/^SmartVideoSiteAuditBot\//)
  })
  it('gives up after too many redirects and reports a timeout without throwing', async () => {
    const loop = createGuardedFetcher({ createPinnedFetch: pinnedReturning([{ status: 302, headers: { location: 'http://93.184.216.34/again' } }]) as never })
    expect(await loop('http://93.184.216.34/')).toMatchObject({ ok: false, error: 'too_many_redirects' })
    const slow = createGuardedFetcher({ createPinnedFetch: (() => async (_u: string, init: { signal: AbortSignal }) => new Promise((_res, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('t'), { name: 'TimeoutError' }))))) as never }, AUDIT_USER_AGENT, 30)
    expect(await slow('http://93.184.216.34/')).toMatchObject({ ok: false, error: 'timeout' })
  })
})

// ---- a real local site on 127.0.0.1. The production fetcher refuses loopback (proved above), so this run injects a
// test-only fetcher that is allowed to reach it; everything else (crawl, robots, link check, rules, report) is the real code.
describe('endpoint logic against a local fixture website', () => {
  let server: http.Server; let origin = ''; const hits: string[] = []
  beforeAll(async () => {
    const pages: Record<string, { type?: string; body: string; status?: number }> = {
      '/': { body: GOOD.replace('</main>', '<a href="/services">S</a><a href="/old-page">old</a><a href="/private/area">p</a></main>') },
      '/services': { body: BAD }, '/contact': { body: DUP_A },
      '/robots.txt': { type: 'text/plain', body: 'User-agent: *\nDisallow: /private/\nSitemap: /sitemap.xml' },
      '/sitemap.xml': { type: 'application/xml', body: '<urlset><url><loc>/contact</loc></url></urlset>' },
      '/private/area': { body: '<html><title>secret</title></html>' },
    }
    server = http.createServer((req, res) => {
      hits.push(`${req.method} ${req.url} UA=${req.headers['user-agent']}`)
      const p = pages[req.url || '/']
      if (!p) { res.writeHead(404, { 'content-type': 'text/html' }); res.end(req.method === 'HEAD' ? undefined : 'nf'); return }
      res.writeHead(p.status ?? 200, { 'content-type': p.type || 'text/html' }); res.end(req.method === 'HEAD' ? undefined : p.body)
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()))
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise<void>((r) => server.close(() => r())))

  const localFetcher: Fetcher = (url, opts = {}) => new Promise((resolve) => {
    const u = new URL(url)
    if (u.hostname !== '127.0.0.1') return resolve({ ok: false, status: 0, url, error: 'blocked' })
    const r = http.request({ host: '127.0.0.1', port: u.port, path: u.pathname + u.search, method: opts.method || 'GET', headers: { 'user-agent': AUDIT_USER_AGENT } }, (res) => {
      const chunks: Buffer[] = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => { const status = res.statusCode || 0; resolve({ ok: status < 400, status, url, contentType: String(res.headers['content-type'] || ''), text: opts.method === 'HEAD' ? undefined : Buffer.concat(chunks).toString('utf8') }) })
    })
    r.on('error', () => resolve({ ok: false, status: 0, url, error: 'network_error' })); r.end()
  })

  it('the production fetcher cannot reach it (loopback is refused)', async () => {
    expect(await createGuardedFetcher()(origin)).toMatchObject({ ok: false, error: 'blocked' })
  })

  it('audits it: crawl, robots honoured, broken link, SEO findings with evidence, a11y, keywords, exports', async () => {
    const out = await runSiteAudit({ url: origin, fetcher: localFetcher, maxPages: 3 })
    expect(out.ok).toBe(true)
    if (!out.ok) return
    const r = out.report!
    const paths = r.site.pages.map((p: { url: string }) => new URL(p.url).pathname).sort()
    expect(paths).toEqual(['/', '/contact', '/services'])
    expect(hits.some((h) => h.includes('/private/area') && h.startsWith('GET'))).toBe(false)
    expect(hits.some((h) => h.startsWith('HEAD /old-page'))).toBe(true)
    expect(hits.every((h) => h.includes('SmartVideoSiteAuditBot'))).toBe(true)
    expect(r.linkReport.broken.map((b: { url: string }) => new URL(b.url).pathname)).toContain('/old-page')
    expect(r.crawlability.sitemap.found).toBe(true)
    const ids = r.checklist.map((i: { id: string }) => i.id)
    expect(ids).toEqual(expect.arrayContaining(['title-long', 'h1-missing', 'img-alt-missing', 'broken-link', 'viewport-missing']))
    expect(r.speedPlan.label).toMatch(/not measured/i)
    expect(r.keywords.label).toBe('Terms found on your pages and suggested topics')
    expect(reportToMarkdown(r)).toContain('# Website audit: ')
    expect(r.truncated).toBe(true) // page limit of 3 reached
    console.log(`LOCAL AUDIT: ${r.site.pagesCrawled} pages, ${r.summary.high} high / ${r.summary.medium} medium / ${r.summary.low} low, broken=${r.linkReport.broken.length}, elapsed ${r.elapsedMs}ms`)
  })
})
