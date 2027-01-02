// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { installPersonalizationApiAuth, resetClerkWaitForTests } from '../apiAuth'

describe('personalization api auth', () => {
  // Like the browser: a request whose signal is already aborted rejects at once.
  const native = vi.fn(async (_input?: unknown, init?: RequestInit) => { if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError'); return new Response('{}') })
  let wrapped: typeof fetch
  beforeAll(() => { window.fetch = native as unknown as typeof fetch; installPersonalizationApiAuth(); wrapped = window.fetch })
  beforeEach(() => { resetClerkWaitForTests(); native.mockClear(); delete (window as any).Clerk })
  afterEach(() => { vi.useRealTimers() })

  it('waits for Clerk to load, then sends the Bearer token on the first call', async () => {
    const p = wrapped('/api/personalization/business-profiles')
    setTimeout(() => { (window as any).Clerk = { loaded: true, session: { getToken: async () => 'tok' } } }, 120)
    await p
    expect(native).toHaveBeenCalledTimes(1)
    const init = (native.mock.calls[0] as any[])[1]
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer tok')
  })

  it('does not wait when Clerk is loaded and signed out', async () => {
    ;(window as any).Clerk = { loaded: true, session: null }
    const t = Date.now()
    await wrapped('/api/personalization/business-profiles')
    expect(Date.now() - t).toBeLessThan(500)
    const init = (native.mock.calls[0] as any[])[1]
    expect(new Headers(init.headers).has('authorization')).toBe(false)
  })

  it('stops waiting for Clerk when the request is aborted, and the aborted request is not sent', async () => {
    const ctl = new AbortController()
    const t = Date.now()
    const p = wrapped('/api/personalization/business-profiles', { signal: ctl.signal })
    setTimeout(() => ctl.abort(), 100)
    await expect(p).rejects.toMatchObject({ name: 'AbortError' })
    expect(Date.now() - t).toBeLessThan(1500)
    // The aborted request is still handed to the native fetch, but only with the aborted signal and no token (it never reaches a server).
    expect(native).toHaveBeenCalled()
    for (const call of native.mock.calls as any[][]) {
      const init = call[1]
      expect(init?.signal?.aborted).toBe(true)
      expect(init?.headers ? new Headers(init.headers).has('authorization') : false).toBe(false)
    }
  })

  it('an already-aborted request does not wait for Clerk', async () => {
    const ctl = new AbortController(); ctl.abort()
    const t = Date.now()
    await expect(wrapped('/api/personalization/business-profiles', { signal: ctl.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(Date.now() - t).toBeLessThan(500)
  })
})
