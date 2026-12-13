import { describe, it, expect, vi } from 'vitest'
import { DiscoveryError, MAX_PICTURES, discoverWebsitePictures, normalizeSiteUrl, picturesFromFound, DISCOVERY_ENDPOINT } from '../websiteDiscovery'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const fast = { sleep: async () => {}, pollMs: 0 }

describe('normalizeSiteUrl', () => {
  it('adds https and accepts a bare domain', () => {
    expect(normalizeSiteUrl('nairdental.com')).toBe('https://nairdental.com/')
    expect(normalizeSiteUrl('  http://www.x.co/a ')).toBe('http://www.x.co/a')
  })
  it('refuses anything that is not a plain web address', () => {
    for (const bad of ['', '   ', 'javascript:alert(1)', 'file:///etc/passwd', 'ftp://a.com', 'localhost', 'two words.com', 'https://u:p@a.com']) expect(normalizeSiteUrl(bad)).toBeNull()
  })
  it('refuses numeric and bracketed addresses and over-long input', () => {
    for (const bad of ['http://127.0.0.1', '192.168.1.1', 'https://10.0.0.5/x', 'http://[::1]/', `https://a.com/${'x'.repeat(2100)}`]) expect(normalizeSiteUrl(bad)).toBeNull()
    expect(normalizeSiteUrl('nairdental.com/about')).toBe('https://nairdental.com/about')
  })
})

describe('picturesFromFound', () => {
  it('keeps each address once, with a logo staying a logo, and ignores junk', () => {
    const out = picturesFromFound({ logos: ['https://a.com/l.png', 5, 'javascript:x'], products: ['https://a.com/p.jpg', 'https://a.com/l.png'], brandReferences: ['https://a.com/b.webp'], urls: ['https://a.com/p.jpg', 'https://a.com/o.png'] })
    expect(out).toEqual([
      { url: 'https://a.com/l.png', kind: 'logo' }, { url: 'https://a.com/p.jpg', kind: 'product' },
      { url: 'https://a.com/b.webp', kind: 'reference' }, { url: 'https://a.com/o.png', kind: 'other' },
    ])
  })
  it('caps one search and tolerates a missing answer', () => {
    const many = Array.from({ length: MAX_PICTURES + 25 }, (_, i) => `https://a.com/${i}.png`)
    expect(picturesFromFound({ urls: many })).toHaveLength(MAX_PICTURES)
    expect(picturesFromFound(null)).toEqual([])
    expect(picturesFromFound('nope')).toEqual([])
  })
})

describe('discoverWebsitePictures', () => {
  it('starts a job, polls it with a fresh token each time and returns what was found', async () => {
    let n = 0
    const getToken = vi.fn(async () => `t${++n}`)
    const seen: Array<{ method: string; auth: string }> = []
    let polls = 0
    const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      seen.push({ method: init?.method || 'GET', auth: String((init?.headers as Record<string, string>)?.Authorization) })
      if (init?.method === 'POST') return json(200, { jobId: 'job 1', status: 'pending' })
      polls += 1
      return polls < 3 ? json(200, { status: 'running' }) : json(200, { status: 'done', found: { logos: ['https://a.com/l.png'], products: [], brandReferences: [], urls: [] } })
    }) as unknown as typeof fetch
    const out = await discoverWebsitePictures('a.com', { fetchImpl, getToken, ...fast })
    expect(out).toEqual([{ url: 'https://a.com/l.png', kind: 'logo' }])
    expect(fetchImpl).toHaveBeenCalledTimes(4)
    expect(String((fetchImpl as unknown as { mock: { calls: unknown[][] } }).mock.calls[1][0])).toBe(`${DISCOVERY_ENDPOINT}?jobId=job%201`)
    // Every request carried a token read just then: a long job outlives a short-lived token.
    expect(new Set(seen.map((s) => s.auth)).size).toBe(seen.length)
    expect(getToken.mock.calls.length).toBeGreaterThanOrEqual(4)
  })

  it('does not call the server when nobody is signed in', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => null, ...fast })).rejects.toThrow(/Sign in/)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects a bad address before anything else', async () => {
    const getToken = vi.fn(async () => 't')
    await expect(discoverWebsitePictures('not a site', { getToken, ...fast })).rejects.toBeInstanceOf(DiscoveryError)
    expect(getToken).not.toHaveBeenCalled()
  })

  it('says so when the session has expired, on the start request or mid-job, and never retries', async () => {
    const start401 = vi.fn(async () => json(401, { error: 'Unauthorized' })) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl: start401, getToken: async () => 't', ...fast })).rejects.toThrow(/session expired/)
    expect(start401).toHaveBeenCalledTimes(1)
    let calls = 0
    const mid = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => (init?.method === 'POST' ? json(200, { jobId: 'j' }) : (calls += 1, json(401, {})))) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl: mid, getToken: async () => 't', ...fast })).rejects.toThrow(/session expired/)
    expect(calls).toBe(1)
  })

  it('keeps what a job found even when the engine calls it failed', async () => {
    const fetchImpl = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => (init?.method === 'POST' ? json(200, { jobId: 'j' })
      : json(200, { status: 'failed', found: { logos: [], products: [], brandReferences: ['https://a.com/b.png'], urls: [] }, errors: ['Sitemap: fetch failed'] }))) as unknown as typeof fetch
    expect(await discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', ...fast })).toEqual([{ url: 'https://a.com/b.png', kind: 'reference' }])
  })

  it('explains a failed job that found nothing, and returns an empty list for a finished one', async () => {
    const make = (status: string, errors: string[]) => vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => (init?.method === 'POST' ? json(200, { jobId: 'j' }) : json(200, { status, found: {}, errors }))) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl: make('failed', ['Blocked by robots']), getToken: async () => 't', ...fast })).rejects.toThrow(/Nothing could be found: Blocked by robots/)
    expect(await discoverWebsitePictures('a.com', { fetchImpl: make('done', []), getToken: async () => 't', ...fast })).toEqual([])
  })

  it('cancels the job on the server when the person cancels', async () => {
    const ctl = new AbortController()
    const methods: string[] = []
    const fetchImpl = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      methods.push(init?.method || 'GET')
      if (init?.method === 'POST') return json(200, { jobId: 'j' })
      if (init?.method === 'DELETE') return json(200, {})
      ctl.abort()
      return json(200, { status: 'running' })
    }) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', signal: ctl.signal, ...fast })).rejects.toThrow(/cancelled/)
    expect(methods).toContain('DELETE')
  })

  it('stops with a clear message when the job takes too long', async () => {
    let t = 0
    const fetchImpl = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => (init?.method === 'POST' ? json(200, { jobId: 'j' }) : json(200, { status: 'running' }))) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', sleep: async () => { t += 60_000 }, now: () => t, timeoutMs: 100_000, pollMs: 0 })).rejects.toThrow(/took too long/)
  })

  it('shows the server\'s reason when the job is refused', async () => {
    const fetchImpl = vi.fn(async () => json(400, { error: 'URL is not allowed' })) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', ...fast })).rejects.toThrow('URL is not allowed')
  })

  it('keeps polling through a cold-start 502 and still returns the pictures', async () => {
    let polls = 0
    const fetchImpl = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') return json(200, { jobId: 'j' })
      polls += 1
      if (polls <= 2) return json(502, { error: 'bad gateway' })
      return json(200, { status: 'done', found: { logos: ['https://a.com/l.png'] } })
    }) as unknown as typeof fetch
    const out = await discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', ...fast })
    expect(out).toEqual([{ url: 'https://a.com/l.png', kind: 'logo' }])
  })

  it('gives up after repeated 5xx polls with a start-up message', async () => {
    const fetchImpl = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => (init?.method === 'POST' ? json(200, { jobId: 'j' }) : json(503, null))) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', ...fast })).rejects.toThrow(/starting up/)
  })

  it('shows the server reason for a refused address, ahead of the generic error', async () => {
    const fetchImpl = vi.fn(async () => json(400, { error: 'Invalid request', reason: 'That address is not allowed.' })) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', ...fast })).rejects.toThrow('That address is not allowed.')
  })

  it('shows the readable message from a busy answer, not the bare code', async () => {
    const fetchImpl = vi.fn(async () => json(429, { error: 'JOB_LIMIT_REACHED', message: 'Too many searches are running. Try again shortly.' })) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', ...fast })).rejects.toThrow('Too many searches are running. Try again shortly.')
  })

  it('does not poll again when the person cancels during the wait between polls', async () => {
    const ctl = new AbortController()
    const methods: string[] = []
    const fetchImpl = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      methods.push(init?.method || 'GET')
      return init?.method === 'POST' ? json(200, { jobId: 'j' }) : json(200, { status: 'done', found: { urls: ['https://a.com/x.png'] } })
    }) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', signal: ctl.signal, pollMs: 0, sleep: async () => { ctl.abort() } })).rejects.toThrow(/cancelled/)
    expect(methods).toContain('DELETE')
    expect(methods).not.toContain('GET')
  })

  it('ends the search at once when less than a poll is left of the deadline', async () => {
    let t = 0
    const methods: string[] = []
    const fetchImpl = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      methods.push(init?.method || 'GET')
      return init?.method === 'POST' ? json(200, { jobId: 'j' }) : json(200, { status: 'running' })
    }) as unknown as typeof fetch
    const sleeps: number[] = []
    // The first wait leaves 200 ms of a 100 s budget: under the 500 ms floor, so no further wait or poll.
    const sleep = async (ms: number) => { sleeps.push(ms); t += 99_800 }
    await expect(discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', sleep, now: () => t, timeoutMs: 100_000, pollMs: 0 })).rejects.toThrow(/took too long/)
    expect(sleeps).toHaveLength(1)
    expect(methods).not.toContain('GET')
    expect(methods).toContain('DELETE')
  })

  it('says busy for a 429 on start', async () => {
    const fetchImpl = vi.fn(async () => json(429, null)) as unknown as typeof fetch
    await expect(discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', ...fast })).rejects.toThrow(/busy/)
  })

  it('does not hang on a cancel when the cleanup request never answers', async () => {
    vi.useFakeTimers()
    try {
      const ctl = new AbortController()
      const fetchImpl = vi.fn((_u: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'POST') return Promise.resolve(json(200, { jobId: 'j' }))
        if (init?.method === 'DELETE') return new Promise<Response>(() => {}) // never answers
        return Promise.resolve(json(200, { status: 'running' }))
      }) as unknown as typeof fetch
      const run = discoverWebsitePictures('a.com', { fetchImpl, getToken: async () => 't', signal: ctl.signal, sleep: async () => { ctl.abort() }, pollMs: 0 })
      const assertion = expect(run).rejects.toThrow('Search cancelled.')
      await vi.advanceTimersByTimeAsync(5000)
      await assertion
    } finally { vi.useRealTimers() }
  })
})
