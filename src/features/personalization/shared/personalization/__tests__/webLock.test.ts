import { afterEach, describe, expect, it, vi } from 'vitest'
import { exclusively } from '../webLock'

const setLocks = (locks: unknown) => Object.defineProperty(navigator, 'locks', { value: locks, configurable: true })
afterEach(() => { Reflect.deleteProperty(navigator, 'locks') })

describe('exclusively', () => {
  it('runs the task directly when the browser has no Web Locks', async () => {
    setLocks(undefined)
    await expect(exclusively('a', async () => 7)).resolves.toBe(7)
  })
  it('holds the named lock while the task runs and returns its result', async () => {
    const request = vi.fn(async (_name: string, cb: () => Promise<unknown>) => cb())
    setLocks({ request })
    await expect(exclusively('pz-x', async () => 'done')).resolves.toBe('done')
    expect(request).toHaveBeenCalledWith('pz-x', expect.any(Function))
  })
  it('lets two callers take turns, never overlapping', async () => {
    let chain: Promise<unknown> = Promise.resolve()
    setLocks({ request: (_n: string, cb: () => Promise<unknown>) => (chain = chain.then(cb)) })
    const log: string[] = []
    const job = (id: string) => exclusively('pz', async () => { log.push(`${id}:start`); await new Promise((r) => setTimeout(r, 5)); log.push(`${id}:end`) })
    await Promise.all([job('a'), job('b')])
    expect(log).toEqual(['a:start', 'a:end', 'b:start', 'b:end'])
  })
  it('runs unlocked when the browser refuses the lock, but never hides the task’s own error', async () => {
    setLocks({ request: async () => { throw new DOMException('no', 'SecurityError') } })
    await expect(exclusively('a', async () => 'ran')).resolves.toBe('ran')
    setLocks({ request: async (_n: string, cb: () => Promise<unknown>) => cb() })
    await expect(exclusively('a', async () => { throw new Error('boom') })).rejects.toThrow('boom')
  })
})
