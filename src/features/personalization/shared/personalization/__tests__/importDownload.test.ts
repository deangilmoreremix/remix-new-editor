/**
 * Importing website images that cannot be linked: which download route is used, and how the URLs are batched
 * for it. Signed-out visitors must never depend on the signed-in route (it answers 401 for them).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  downloadImagesForImport,
  PUBLIC_BATCH_SIZE,
  PUBLIC_DOWNLOAD_ROUTE,
  SIGNED_IN_BATCH_SIZE,
  SIGNED_IN_DOWNLOAD_ROUTE,
} from '../importDownload'

const urlsOf = (n: number) => Array.from({ length: n }, (_, i) => `https://biz.example/img-${i}.png`)

function json(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}
/** Answers every request with one successful result per requested URL. */
const echoOk = (status = 200) => async (_route: string, init: RequestInit) => {
  const sent: string[] = JSON.parse(String(init.body)).urls
  return json(status, { results: sent.map((url) => ({ ok: true, url, dataUrl: `data:image/png;base64,${url.length}` })) })
}

afterEach(() => vi.unstubAllGlobals())

describe('downloadImagesForImport', () => {
  it('signed-in: uses the personalization route, 20 URLs per request', async () => {
    const fetchMock = vi.fn(echoOk())
    vi.stubGlobal('fetch', fetchMock)
    const out = await downloadImagesForImport(urlsOf(45))
    expect(out.ok).toBe(true)
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([SIGNED_IN_DOWNLOAD_ROUTE, SIGNED_IN_DOWNLOAD_ROUTE, SIGNED_IN_DOWNLOAD_ROUTE])
    expect(fetchMock.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)).urls.length)).toEqual([SIGNED_IN_BATCH_SIZE, SIGNED_IN_BATCH_SIZE, 5])
    expect(out.ok && out.results).toHaveLength(45)
  })

  it('anonymous: goes straight to the public route, 5 URLs per request, never the signed-in route', async () => {
    const fetchMock = vi.fn(echoOk())
    vi.stubGlobal('fetch', fetchMock)
    const out = await downloadImagesForImport(urlsOf(12), { anonymous: true })
    expect(out.ok && out.results).toHaveLength(12)
    expect(fetchMock.mock.calls.every((c) => c[0] === PUBLIC_DOWNLOAD_ROUTE)).toBe(true)
    expect(fetchMock.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)).urls.length)).toEqual([PUBLIC_BATCH_SIZE, PUBLIC_BATCH_SIZE, 2])
  })

  it('falls back to the public route when the signed-in route refuses (401), and stays there', async () => {
    const fetchMock = vi.fn(async (route: string, init: RequestInit) =>
      route === SIGNED_IN_DOWNLOAD_ROUTE ? json(401, { error: 'Unauthorized' }) : echoOk()(route, init))
    vi.stubGlobal('fetch', fetchMock)
    const out = await downloadImagesForImport(urlsOf(7))
    expect(out.ok && out.results).toHaveLength(7)
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([SIGNED_IN_DOWNLOAD_ROUTE, PUBLIC_DOWNLOAD_ROUTE, PUBLIC_DOWNLOAD_ROUTE])
  })

  it('falls back on 403 as well', async () => {
    const fetchMock = vi.fn(async (route: string, init: RequestInit) =>
      route === SIGNED_IN_DOWNLOAD_ROUTE ? json(403, {}) : echoOk()(route, init))
    vi.stubGlobal('fetch', fetchMock)
    const out = await downloadImagesForImport(urlsOf(2))
    expect(out.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('reports a failed image without failing the batch', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { results: [{ ok: true, url: 'a', dataUrl: 'data:x' }, { ok: false, url: 'b' }] })))
    const out = await downloadImagesForImport(['a', 'b'], { anonymous: true })
    expect(out.ok && out.results.map((r) => r.ok)).toEqual([true, false])
  })

  it('reports the server error text, and the same wording as before for other statuses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(429, { error: 'Rate limit exceeded. Please try again later.' })))
    expect(await downloadImagesForImport(urlsOf(1), { anonymous: true })).toEqual({ ok: false, error: 'Rate limit exceeded. Please try again later.', results: [] })

    vi.stubGlobal('fetch', vi.fn(async () => json(500, {})))
    expect(await downloadImagesForImport(urlsOf(1), { anonymous: true })).toEqual({ ok: false, error: 'Download failed (HTTP 500)', results: [] })
  })

  it('reports a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    expect(await downloadImagesForImport(urlsOf(1))).toEqual({ ok: false, error: 'offline', results: [] })
  })

  it('tags each result with the route that served it', async () => {
    const fetchMock = vi.fn(async (route: string, init: RequestInit) =>
      route === SIGNED_IN_DOWNLOAD_ROUTE ? json(401, {}) : echoOk()(route, init))
    vi.stubGlobal('fetch', fetchMock)
    const out = await downloadImagesForImport(urlsOf(2))
    expect(out.ok && out.results.every((r) => r.route === PUBLIC_DOWNLOAD_ROUTE)).toBe(true)

    vi.stubGlobal('fetch', vi.fn(echoOk()))
    const signedIn = await downloadImagesForImport(urlsOf(2))
    expect(signedIn.ok && signedIn.results.every((r) => r.route === SIGNED_IN_DOWNLOAD_ROUTE)).toBe(true)
  })

  it('keeps the results of finished batches when a later batch fails', async () => {
    let calls = 0
    vi.stubGlobal('fetch', vi.fn(async (route: string, init: RequestInit) => {
      calls += 1
      return calls === 1 ? echoOk()(route, init) : json(503, { error: 'Service unavailable' })
    }))
    const out = await downloadImagesForImport(urlsOf(6), { anonymous: true })
    expect(out.ok).toBe(false)
    expect(!out.ok && out.error).toBe('Service unavailable')
    expect(!out.ok && out.results).toHaveLength(PUBLIC_BATCH_SIZE)
  })

  it('returns an error, not a rejection, when a 200 body is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <') } }) as unknown as Response))
    expect(await downloadImagesForImport(urlsOf(1), { anonymous: true })).toEqual({
      ok: false,
      error: 'Download service returned an unreadable response',
      results: [],
    })
  })
})
