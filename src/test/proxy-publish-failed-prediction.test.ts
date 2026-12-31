import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest'
import { MuapiClient } from '../lib/muapi.js'
import { apiKeyManager } from '../lib/apiKeyManager.js'
import { createProxyPublishDeps } from '../lib/postmill/proxyPublishDeps'

// Patch 0143 D4: a prediction that ends `failed` / `error` with an `error` text is final. The real `proxyJson` throws on any answer that carries
// an `error` field, and the poll used to treat that throw as transient and ask again up to 120 times, 2 s apart (about 4 minutes).
describe('publish poll through the real proxyJson', () => {
  let fetchMock: ReturnType<typeof vi.fn>
  const answer = (body: unknown) => ({ ok: true, json: async () => body })
  const deps = () => {
    const client = new MuapiClient()
    return createProxyPublishDeps({ proxyJson: (e, o, s) => client.proxyJson(e, o, s), sleep: async () => {}, maxAttempts: 120, intervalMs: 2000 })
  }

  beforeEach(() => {
    vi.spyOn(apiKeyManager, 'getMuapiKey').mockReturnValue('user-muapi-key-123')
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  test.each(['failed', 'error', 'FAILED'])('status %s with an error text stops at the first answer and reports that text', async (status) => {
    fetchMock.mockResolvedValue(answer({ status, error: 'Instagram rejected the media' }))
    const err: any = await deps().poll('', 'req-1').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(Error)
    expect(err.message).toBe('Instagram rejected the media')
    expect(err.isRejected).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test('an error text inside an error object is reported too', async () => {
    fetchMock.mockResolvedValue(answer({ status: 'failed', error: { message: 'Bad aspect ratio' } }))
    // proxyJson formats a non-string error into its message; the failure is still terminal after one answer.
    const err: any = await deps().poll('', 'req-1').catch((e: unknown) => e)
    expect(err.isRejected).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  test('an `error` answer WITHOUT a terminal status is still treated as transient (shape not established), then completes', async () => {
    fetchMock
      .mockResolvedValueOnce(answer({ error: 'upstream hiccup' }))
      .mockResolvedValueOnce(answer({ status: 'processing' }))
      .mockResolvedValueOnce(answer({ status: 'completed', outputs: ['https://x.test/p'] }))
    const out = await deps().poll('', 'req-1')
    expect(out.status).toBe('completed')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  test('a failed status without an error field keeps its existing stop-at-once behaviour', async () => {
    fetchMock.mockResolvedValue(answer({ status: 'failed' }))
    const err: any = await deps().poll('', 'req-1').catch((e: unknown) => e)
    expect(err.isRejected).toBe(true)
    expect(err.message).toBe('The platform rejected the post.')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
