import { describe, expect, it } from 'vitest'
import { createGuardedTextFetcher, createRobotsLookup, type NetSafety } from '../guardedText'
import { createMemoryCache } from '../publicIntelCore'
import { clientRateLimited, handlePublicIntel, parseInput } from '../publicIntelHandler'

const fakeNet = (routes: Record<string, () => Response>, blocked: string[] = []): NetSafety & { seen: string[]; uas: string[] } => {
  const seen: string[] = [], uas: string[] = []
  return {
    seen, uas, MAX_REDIRECT_HOPS: 3,
    isRedirectStatus: (s) => [301, 302].includes(s),
    checkDestination: async (u) => (blocked.some((b) => u.includes(b)) ? { ok: false, reason: 'blocked_address' } : { ok: true, url: u }),
    createPinnedFetch: () => async (u, init) => { seen.push(u); uas.push(String((init.headers as Record<string, string>)['user-agent'])); return routes[u]?.() ?? new Response('', { status: 404 }) },
  }
}

describe('guarded text fetcher', () => {
  it('refuses blocked destinations without fetching, including after a redirect', async () => {
    const net = fakeNet({ 'https://ok.example/': () => new Response('', { status: 302, headers: { location: 'http://169.254.169.254/latest' } }) }, ['169.254', '127.0.0.1'])
    const f = createGuardedTextFetcher(net, 'TestBot/1.0 (+https://x.example)')
    expect((await f('http://127.0.0.1/', { maxBytes: 100, accept: '*/*' })).status).toBeNull()
    expect((await f('https://ok.example/', { maxBytes: 100, accept: '*/*' })).status).toBeNull()
    expect(net.seen).toEqual(['https://ok.example/'])
    expect(net.uas[0]).toMatch(/TestBot/)
  })
  it('caps the body at maxBytes and follows safe redirects', async () => {
    const net = fakeNet({ 'https://a.example/': () => new Response('', { status: 301, headers: { location: '/b' } }), 'https://a.example/b': () => new Response('x'.repeat(5000), { headers: { 'content-type': 'text/plain' } }) })
    const r = await createGuardedTextFetcher(net, 'B')('https://a.example/', { maxBytes: 1000, accept: '*/*' })
    expect(r.finalUrl).toBe('https://a.example/b')
    expect(r.body.length).toBeLessThanOrEqual(1000)
  })
  it('reads robots rules through the guard and remembers them', async () => {
    let n = 0
    const fetchText = async () => { n += 1; return { status: 200, contentType: 'text/plain', body: 'User-agent: *\nDisallow: /private', finalUrl: '' } }
    const robots = createRobotsLookup(fetchText, (_s, body) => ({ crawlDelaySec: null, isAllowed: (p) => !body.includes(`Disallow: ${p}`) }), 'Bot')
    expect((await robots('https://a.example')).isAllowed('/private')).toBe(false)
    await robots('https://a.example')
    expect(n).toBe(1)
  })
})

describe('handler', () => {
  it('validates input and rate-limits per client', async () => {
    expect(parseInput(null)).toMatchObject({ error: expect.any(String) })
    expect(parseInput({ competitorUrl: 'x'.repeat(3000) })).toMatchObject({ error: expect.any(String) })
    const deps = { fetchText: async () => ({ status: 404, contentType: '', body: '', finalUrl: '' }), robots: async () => ({ crawlDelaySec: null, isAllowed: () => true }), now: () => 1_000, sleep: async () => {}, cache: createMemoryCache() }
    expect((await handlePublicIntel({}, 'c1', deps)).status).toBe(400)
    for (let i = 0; i < 10; i += 1) clientRateLimited('c2', 1_000)
    expect((await handlePublicIntel({ gdeltQuery: 'abc def' }, 'c2', deps)).status).toBe(429)
  })
})
