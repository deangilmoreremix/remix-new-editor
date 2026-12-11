import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The cancel call is bounded like the start and status calls: a worker that stops answering must not hold its caller.
describe('cancelBeamJob', () => {
  beforeEach(() => {
    vi.resetModules()
    process.env.BEAM_DISCOVERY_URL = 'https://worker.example'
    process.env.BEAM_DISCOVERY_SECRET = 'test-secret'
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    delete process.env.BEAM_DISCOVERY_URL
    delete process.env.BEAM_DISCOVERY_SECRET
  })

  it('gives up and reports false when the worker never answers', async () => {
    const signals: AbortSignal[] = []
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      signals.push(init.signal as AbortSignal)
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
    })))
    const { cancelBeamJob } = await import('../src/server/discoveryBeamClient')
    const pending = cancelBeamJob('job-1')
    await vi.advanceTimersByTimeAsync(31_000)
    expect(await pending).toBe(false)
    expect(signals).toHaveLength(1)
    expect(signals[0].aborted).toBe(true)
  })

  it('reports true when the worker answers, and sends the job id', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const { cancelBeamJob } = await import('../src/server/discoveryBeamClient')
    expect(await cancelBeamJob('job-2')).toBe(true)
    const init = fetchMock.mock.calls[0][1] as unknown as RequestInit
    expect(JSON.parse(String(init.body))).toEqual({ job_id: 'job-2' })
    expect(init.signal).toBeDefined()
  })
})
