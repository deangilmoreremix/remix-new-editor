import { afterEach, describe, expect, it, vi } from 'vitest'

describe('blockMediaPipeTelemetry', () => {
  const realFetch = globalThis.fetch
  afterEach(() => { globalThis.fetch = realFetch; vi.resetModules() })

  it('answers the logging host locally and passes every other request through', async () => {
    const calls: string[] = []
    globalThis.fetch = vi.fn(async (u: RequestInfo | URL) => { calls.push(String(u)); return new Response('ok') }) as unknown as typeof fetch
    const { blockMediaPipeTelemetry } = await import('../mediapipeTelemetry')
    blockMediaPipeTelemetry()
    blockMediaPipeTelemetry()
    const logged = await fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST', body: 'x' })
    expect(logged.status).toBe(204)
    expect(await (await fetch('/mediapipe/selfie_segmenter.tflite')).text()).toBe('ok')
    expect(await (await fetch(new URL('https://example.com/odml.pa.googleapis.com/'))).text()).toBe('ok')
    expect(calls).toEqual(['/mediapipe/selfie_segmenter.tflite', 'https://example.com/odml.pa.googleapis.com/'])
  })

  it('wraps again when the host replaces fetch later, and survives a fetch that cannot be replaced', async () => {
    const { blockMediaPipeTelemetry } = await import('../mediapipeTelemetry')
    globalThis.fetch = vi.fn(async () => new Response('a')) as unknown as typeof fetch
    blockMediaPipeTelemetry()
    globalThis.fetch = vi.fn(async () => new Response('b')) as unknown as typeof fetch
    blockMediaPipeTelemetry()
    expect((await fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' })).status).toBe(204)
    expect(await (await fetch('/x')).text()).toBe('b')
    Object.defineProperty(globalThis, 'fetch', { value: vi.fn(async () => new Response('c')), writable: false, configurable: true })
    expect(() => blockMediaPipeTelemetry()).not.toThrow()
    Object.defineProperty(globalThis, 'fetch', { value: realFetch, writable: true, configurable: true })
  })
})
