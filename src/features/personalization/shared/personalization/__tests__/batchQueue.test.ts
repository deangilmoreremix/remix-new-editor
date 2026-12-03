import { describe, it, expect, vi } from 'vitest'
import { BatchPersonalizationQueue, memoryQueueStore, recordFingerprint, type BatchRecord, type Processor } from '../localAI/batch/BatchPersonalizationQueue'
import { speechProcessor, memoryBlobStore } from '../localAI/batch/speechBatch'
import { profileFromLead } from '../registry/variableRegistry'

const rec = (id: string, biz: string, extra: Record<string, string> = {}): BatchRecord => ({ id, profile: { variables: { ...profileFromLead({ businessName: biz, contactName: `Person ${id}` }).variables, ...extra } } })
const settle = async (q: BatchPersonalizationQueue<any>) => { for (let i = 0; i < 200 && q.getState() === 'running'; i++) await new Promise((r) => setTimeout(r, 0)) }
const gate = () => { let open!: () => void; const p = new Promise<void>((r) => { open = r }); return { p, open } }

describe('BatchPersonalizationQueue', () => {
  it('processes every record, in order, one at a time by default', async () => {
    let active = 0, peak = 0; const order: string[] = []
    const processor: Processor<string> = async (r) => { active++; peak = Math.max(peak, active); order.push(r.id); await Promise.resolve(); active--; return `ok-${r.id}` }
    const q = new BatchPersonalizationQueue<string>({ processor })
    q.add([rec('a', 'A Co'), rec('b', 'B Co'), rec('c', 'C Co')])
    q.start(); await settle(q)
    expect(order).toEqual(['a', 'b', 'c'])
    expect(peak).toBe(1)
    expect(q.getState()).toBe('finished')
    expect(q.getJobs().map((j) => j.result)).toEqual(['ok-a', 'ok-b', 'ok-c'])
  })

  it('respects the concurrency limit (memory limit)', async () => {
    let active = 0, peak = 0
    const q = new BatchPersonalizationQueue<number>({ concurrency: 2, processor: async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 2)); active--; return 1 } })
    q.add(['a', 'b', 'c', 'd', 'e'].map((i) => rec(i, `${i} Co`)))
    q.start(); await settle(q)
    expect(peak).toBe(2)
    expect(q.counts().done).toBe(5)
  })

  it('skips duplicates (same email, or same business and website) and reports them', () => {
    const q = new BatchPersonalizationQueue({ processor: async () => 1 })
    const out = q.add([
      rec('a', 'Zed Plumbing', { email: 'Info@Zed.example', website: 'https://www.zed.example/about' }),
      rec('b', 'Other Name', { email: 'info@zed.example' }),
      rec('c', 'ZED  plumbing', { website: 'zed.example/x' }),
      rec('d', 'Zed Plumbing', { website: 'https://www.zed.example' }),
      rec('e', 'Different Co', { website: 'other.example' }),
    ])
    expect(out.duplicates).toEqual([{ id: 'b', of: 'a' }, { id: 'd', of: 'c' }])
    expect(q.counts()).toMatchObject({ queued: 3, duplicate: 2 })
    expect(recordFingerprint(rec('x', 'A', { email: ' A@B.C ' }))).toBe('email:a@b.c')
    expect(q.add([rec('a', 'again')]).queued).toBe(0) // the same record id twice is ignored
  })

  it('pauses without losing work, then resumes', async () => {
    const g = gate(); const started: string[] = []
    const q = new BatchPersonalizationQueue<number>({ processor: async (r) => { started.push(r.id); if (r.id === 'a') await g.p; return 1 } })
    q.add(['a', 'b', 'c'].map((i) => rec(i, `${i} Co`)))
    q.start(); await Promise.resolve()
    q.pause()
    g.open(); await new Promise((r) => setTimeout(r, 5))
    expect(q.getState()).toBe('paused')
    expect(started).toEqual(['a']) // a finished; b and c did not start
    expect(q.counts()).toMatchObject({ done: 1, queued: 2 })
    q.resume(); await settle(q)
    expect(q.counts()).toMatchObject({ done: 3 })
  })

  it('cancel aborts the running job and marks the rest cancelled', async () => {
    let sawAbort = false
    const q = new BatchPersonalizationQueue<number>({ processor: (_r, ctx) => new Promise((_res, rej) => { ctx.signal.addEventListener('abort', () => { sawAbort = true; rej(new Error('aborted')) }) }) })
    q.add(['a', 'b', 'c'].map((i) => rec(i, `${i} Co`)))
    q.start(); await Promise.resolve()
    q.cancel(); await new Promise((r) => setTimeout(r, 5))
    expect(sawAbort).toBe(true)
    expect(q.getState()).toBe('cancelled')
    expect(q.getJobs().map((j) => j.status)).toEqual(['cancelled', 'cancelled', 'cancelled'])
  })

  it('retries a failure automatically within the budget, then reports it; retryFailed gives a fresh budget', async () => {
    const calls: Record<string, number> = {}
    const q = new BatchPersonalizationQueue<string>({ maxRetries: 1, processor: async (r) => { calls[r.id] = (calls[r.id] ?? 0) + 1; if (r.id === 'bad') throw new Error('Missing location'); if (r.id === 'flaky' && calls[r.id] === 1) throw new Error('blip'); return 'ok' } })
    q.add([rec('flaky', 'F Co'), rec('bad', 'B Co'), rec('fine', 'C Co')])
    q.start(); await settle(q)
    expect(calls).toEqual({ flaky: 2, bad: 2, fine: 1 })
    expect(q.getJobs().map((j) => j.status)).toEqual(['done', 'failed', 'done'])
    expect(q.getJobs()[1].error).toBe('Missing location')
    expect(q.retryFailed()).toBe(1)
    q.start(); await settle(q)
    expect(calls.bad).toBe(4)
    expect(q.getJobs()[1].attempts).toBe(2)
  })

  it('checkpoints after every change and recovers: finished jobs kept, interrupted ones requeued, comes back paused', async () => {
    const store = memoryQueueStore<string>(); const g = gate()
    const records = ['a', 'b', 'c'].map((i) => rec(i, `${i} Co`))
    const q1 = new BatchPersonalizationQueue<string>({ store, processor: async (r) => { if (r.id === 'b') await g.p; return `done-${r.id}` } })
    q1.add(records); q1.start(); await new Promise((r) => setTimeout(r, 5)); await q1.flush()
    expect(store.last!.jobs.map((j) => j.status)).toEqual(['done', 'running', 'queued']) // "the tab closed" here
    const processor = vi.fn(async (r: BatchRecord) => `again-${r.id}`)
    const q2 = new BatchPersonalizationQueue<string>({ store, processor, resolveRecord: (id) => records.find((r) => r.id === id) })
    expect(await q2.restore()).toBe(true)
    expect(q2.getState()).toBe('paused')
    expect(q2.getJobs().map((j) => j.status)).toEqual(['done', 'queued', 'queued'])
    expect(q2.getJobs()[0].result).toBe('done-a') // finished work survives
    q2.resume(); await settle(q2)
    expect(processor.mock.calls.map((c) => c[0].id)).toEqual(['b', 'c']) // a is not redone
    expect(q2.counts().done).toBe(3)
    g.open()
  })

  it('does nothing on restore when there is no checkpoint', async () => {
    expect(await new BatchPersonalizationQueue({ store: memoryQueueStore(), processor: async () => 1 }).restore()).toBe(false)
  })
})

describe('speechProcessor', () => {
  const engine = (spoken = (s: string) => s) => ({ synthesize: vi.fn(async (r: { script: string; profile: any }) => ({ samples: new Float32Array(2400).fill(0.2), sampleRate: 24000, durationSec: 0.1, spokenText: spoken(r.script.replace('{{first_name}}', r.profile.variables.firstName).replace('{{business_name}}', r.profile.variables.businessName)) })) })

  it('speaks each prospect their own line and stores the audio under a key', async () => {
    const blobs = memoryBlobStore(); const e = engine()
    const q = new BatchPersonalizationQueue({ processor: speechProcessor({ engine: e as never, blobs, script: 'Hi {{first_name}}, welcome {{business_name}}.', batchId: 'b1' }) })
    q.add([rec('a', 'Zed Plumbing'), rec('b', 'Pine Dental')])
    q.start(); await settle(q)
    const results = q.getJobs().map((j) => j.result as { spokenText: string; audioKey: string; bytes: number })
    expect(results.map((r) => r.spokenText)).toEqual(['Hi Person, welcome Zed Plumbing.', 'Hi Person, welcome Pine Dental.'])
    expect(results[0].audioKey).toBe('b1/a.wav')
    expect((await blobs.get('b1/a.wav'))!.size).toBe(results[0].bytes)
  })

  it('fails a record that lacks a variable, with a clear message and without calling the voice', async () => {
    const e = engine()
    const q = new BatchPersonalizationQueue({ maxRetries: 0, processor: speechProcessor({ engine: e as never, blobs: memoryBlobStore(), script: 'Hi {{first_name}} in {{city}}', batchId: 'b2' }) })
    q.add([{ id: 'x', profile: { variables: { firstName: 'Sam' } } }])
    q.start(); await settle(q)
    expect(q.getJobs()[0]).toMatchObject({ status: 'failed', error: 'Missing location' })
    expect(e.synthesize).not.toHaveBeenCalled()
  })
})
