// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withWorkerBlobCleanup } from '../workerBlobCleanup'

afterEach(() => { vi.useRealTimers() })

function fakeUrlApi() {
  const live = new Set<string>(); let n = 0
  const api = {
    createObjectURL: (b: Blob | MediaSource) => { void b; const u = `blob:test/${++n}`; live.add(u); return u },
    revokeObjectURL: (u: string) => { live.delete(u) },
  }
  return { api: api as Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>, live }
}

describe('withWorkerBlobCleanup', () => {
  it('revokes only the JavaScript blob URLs made during the render, after it settled, and restores createObjectURL', async () => {
    vi.useFakeTimers()
    const { api, live } = fakeUrlApi(); const original = api.createObjectURL
    let kept = '', worker = ''
    kept = api.createObjectURL(new Blob(['x'], { type: 'image/png' })) // before the render: never touched
    await withWorkerBlobCleanup(async () => {
      worker = api.createObjectURL(new Blob(['postMessage(1)'], { type: 'text/javascript' }))
      api.createObjectURL(new Blob(['y'], { type: 'video/mp4' })) // an ordinary blob made during the render stays
    }, api)
    expect(api.createObjectURL).toBe(original)
    expect(live.has(worker)).toBe(true) // still alive until the worker has had time to read it
    vi.advanceTimersByTime(2000)
    expect(live.has(worker)).toBe(false)
    expect(live.has(kept)).toBe(true)
    expect(live.size).toBe(2)
  })
  it('also cleans up and restores when the render throws', async () => {
    vi.useFakeTimers()
    const { api, live } = fakeUrlApi(); const original = api.createObjectURL
    await expect(withWorkerBlobCleanup(async () => { api.createObjectURL(new Blob(['w'], { type: 'text/javascript' })); throw new Error('boom') }, api)).rejects.toThrow('boom')
    expect(api.createObjectURL).toBe(original)
    vi.advanceTimersByTime(2000)
    expect(live.size).toBe(0)
  })
})
