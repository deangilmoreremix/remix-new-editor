import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { InMemoryKeyValueStore, MuapiGenerationAdapter, MuapiPublishService, KeyedMutex, type KeyValueStore } from '../src'
import { createFileKeyValueStore } from '../src/fileStore'
import { FakeClock, FakeTransport, MODELS, authFor, completed, noSleep } from './helpers'
import { fakeEngine, content, humanApproval } from './publishHelpers'

const dirs: string[] = []
const tmp = async () => {
  const d = await mkdtemp(join(tmpdir(), 'muapi-store-'))
  dirs.push(d)
  return d
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })))
})

function storeContract(name: string, make: () => Promise<KeyValueStore>) {
  describe(`${name} KeyValueStore contract`, () => {
    it('get/put/delete/list with prefixes, sorted', async () => {
      const s = await make()
      expect(await s.get('a')).toBeUndefined()
      await s.put('t/1/x', '1')
      await s.put('t/1/a', '2')
      await s.put('t/2/x', '3')
      await s.put('t/1/x', '4')
      expect(await s.get('t/1/x')).toBe('4')
      expect(await s.list('t/1/')).toEqual(['t/1/a', 't/1/x'])
      await s.delete('t/1/a')
      await s.delete('missing')
      expect(await s.list('t/1/')).toEqual(['t/1/x'])
    })
    it('putIfAbsent is atomic under concurrency', async () => {
      const s = await make()
      const outcomes = await Promise.all(Array.from({ length: 25 }, (_, i) => s.putIfAbsent('k', String(i))))
      const winners = outcomes.flatMap((won, i) => (won ? [i] : []))
      expect(winners).toHaveLength(1)
      expect(await s.get('k')).toBe(String(winners[0]))
      expect(await s.putIfAbsent('k', 'again')).toBe(false)
    })
    it('handles awkward keys and values', async () => {
      const s = await make()
      const key = 't/tenant:1@x/job/../weird key?&=%2F'
      await s.put(key, '{"é":"日本"}')
      expect(await s.get(key)).toBe('{"é":"日本"}')
      expect(await s.list('t/tenant:1@x/')).toEqual([key])
    })
  })
}
storeContract('in-memory', async () => new InMemoryKeyValueStore())
storeContract('file', async () => createFileKeyValueStore(await tmp()))

describe('records survive a restart (file store)', () => {
  it('a new adapter on the same directory sees the job, does not resend it, and keeps the ledger', async () => {
    const dir = await tmp()
    const clock = new FakeClock()
    const t1 = new FakeTransport()
    const a1 = new MuapiGenerationAdapter({ mode: 'hybrid', tenantId: 'tenant-a', store: createFileKeyValueStore(dir), transport: t1, clock, sleep: noSleep })
    const plan = a1.plan({ rowKeys: ['r1', 'r2'], shared: { model: MODELS.t2i, prompt: 'durable' } })
    const auth = authFor(plan, clock)
    const first = await a1.submitJob(plan, plan.jobs[0].jobId, auth)

    // "restart": new objects, same directory
    const t2 = new FakeTransport()
    t2.resultImpl = () => completed(['https://cdn.muapi.ai/assets/d.png'])
    const a2 = new MuapiGenerationAdapter({ mode: 'hybrid', tenantId: 'tenant-a', store: createFileKeyValueStore(dir), transport: t2, clock, sleep: noSleep })
    expect((await a2.getJob(plan.jobs[0].jobId))?.requestId).toBe(first.record.requestId)
    const again = await a2.submitJob(plan, plan.jobs[0].jobId, auth)
    expect(again.reused).toBe(true)
    expect(t2.submitCalls).toHaveLength(0)
    const done = await a2.pollJob(plan.jobs[0].jobId)
    expect(done.status).toBe('succeeded')
    expect(await a2.usage(plan.planHash)).toMatchObject({ jobsCounted: 1, completed: 1, reused: 1 })
  })
})

describe('publish records survive a restart (file store)', () => {
  it('a published destination is never re-sent by a new service instance', async () => {
    const dir = await tmp()
    const clock = new FakeClock()
    const c = content()
    const approval = humanApproval(c, clock)
    const e1 = fakeEngine()
    const s1 = new MuapiPublishService({ store: createFileKeyValueStore(dir), engine: e1.engine, requireDiscoveredAccounts: false, clock })
    expect((await s1.publishNow({ content: c, approval, trigger: { source: 'publish_now_ui' } })).summary.published).toBe(1)
    const e2 = fakeEngine()
    const s2 = new MuapiPublishService({ store: createFileKeyValueStore(dir), engine: e2.engine, requireDiscoveredAccounts: false, clock })
    const again = await s2.publishNow({ content: c, approval, trigger: { source: 'publish_now_ui' } })
    expect(again.summary).toMatchObject({ duplicate: 1, published: 0 })
    expect(e2.publishCalls).toHaveLength(0)
  })
})

describe('KeyedMutex', () => {
  it('serialises per key, runs different keys concurrently, and survives a throwing task', async () => {
    const m = new KeyedMutex()
    const order: string[] = []
    const slow = (tag: string, ms: number, fail = false) =>
      m.run('k', async () => {
        order.push(`${tag}:start`)
        await new Promise((r) => setTimeout(r, ms))
        order.push(`${tag}:end`)
        if (fail) throw new Error(tag)
      })
    const results = await Promise.allSettled([slow('a', 15, true), slow('b', 1)])
    expect(order).toEqual(['a:start', 'a:end', 'b:start', 'b:end'])
    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled'])
    let overlap = 0
    await Promise.all([m.run('x', async () => { overlap++; await new Promise((r) => setTimeout(r, 10)); expect(overlap).toBe(2); overlap-- }), m.run('y', async () => { overlap++; await new Promise((r) => setTimeout(r, 10)); overlap-- })])
  })
})
