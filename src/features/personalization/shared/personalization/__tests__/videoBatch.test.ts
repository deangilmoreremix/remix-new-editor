import { describe, it, expect, vi } from 'vitest'
import { talkingVideoProcessor, once, type VideoBatchOptions } from '../localAI/batch/videoBatch'
import { BatchPersonalizationQueue, type BatchRecord } from '../localAI/batch/BatchPersonalizationQueue'
import { memoryBlobStore } from '../localAI/batch/speechBatch'
import { profileFromLead } from '../registry/variableRegistry'
import { AUDIO2FACE } from '../localAI/face/AudioToFaceEngine'

const rec = (id: string, biz: string, name: string): BatchRecord => ({ id, profile: profileFromLead({ businessName: biz, contactName: name }) })
const settle = async (q: BatchPersonalizationQueue<any>) => { for (let i = 0; i < 300 && q.getState() === 'running'; i++) await new Promise((r) => setTimeout(r, 0)) }

const setup = (over: Partial<VideoBatchOptions> = {}) => {
  const engine = { synthesize: vi.fn(async (r: { script: string; profile: any }) => ({ samples: new Float32Array(24000), sampleRate: 24000, durationSec: 1, spokenText: r.script.replace('{{first_name}}', r.profile.variables.firstName).replace('{{business_name}}', r.profile.variables.businessName) })) }
  const runner = { run: vi.fn(async () => new Float32Array(AUDIO2FACE.windowFrames * AUDIO2FACE.channels)) }
  const loadRunner = vi.fn(async () => runner)
  const recorded: string[] = []
  const record = vi.fn(async () => { recorded.push('rec'); return new Blob(['webm-bytes'], { type: 'video/webm' }) })
  const blobs = memoryBlobStore()
  const opts: VideoBatchOptions = {
    engine: engine as never, blobs, script: 'Hi {{first_name}}, welcome {{business_name}}.', batchId: 'v1',
    spokesperson: { image: {} as never, imageSize: { w: 100, h: 100 }, geometry: { centerX: 50, topY: 60, leftX: 40, rightX: 60, width: 20, faceHeight: 80, chinY: 90 } },
    getRunner: once(loadRunner as never), canvas: () => ({}) as never, record: record as never, ...over,
  }
  return { opts, engine, runner, loadRunner, record, blobs }
}

describe('talkingVideoProcessor (batch video rendering)', () => {
  it('renders one video per contact with their own spoken line, and stores each under a key', async () => {
    const { opts, engine, record, blobs } = setup()
    const q = new BatchPersonalizationQueue({ processor: talkingVideoProcessor(opts) })
    q.add([rec('a', 'Zed Plumbing', 'Sam Lee'), rec('b', 'Pine Dental', 'Maria Garcia')])
    q.start(); await settle(q)
    const out = q.getJobs().map((j) => j.result as { spokenText: string; videoKey: string; bytes: number })
    expect(out.map((r) => r.spokenText)).toEqual(['Hi Sam, welcome Zed Plumbing.', 'Hi Maria, welcome Pine Dental.'])
    expect(out.map((r) => r.videoKey)).toEqual(['v1/a.webm', 'v1/b.webm'])
    expect((await blobs.get('v1/a.webm'))!.size).toBe(out[0].bytes)
    expect(record).toHaveBeenCalledTimes(2)
    expect(engine.synthesize).toHaveBeenCalledTimes(2)
  })

  it('loads the face-animation model once and reuses the same spokesperson photo for every contact', async () => {
    const { opts, loadRunner, record } = setup()
    const q = new BatchPersonalizationQueue({ processor: talkingVideoProcessor(opts) })
    q.add(['a', 'b', 'c'].map((i) => rec(i, `${i} Co`, `P ${i}`)))
    q.start(); await settle(q)
    expect(loadRunner).toHaveBeenCalledTimes(1)
    const images = record.mock.calls.map((c) => (c[0] as { image: unknown }).image)
    expect(new Set(images).size).toBe(1)
    expect(q.counts().done).toBe(3)
  })

  it('fails a contact with a missing value clearly, without speaking, animating or recording', async () => {
    const { opts, engine, record } = setup({ script: 'Hi {{first_name}} in {{city}}' })
    const q = new BatchPersonalizationQueue({ maxRetries: 0, processor: talkingVideoProcessor(opts) })
    q.add([{ id: 'x', profile: { variables: { firstName: 'Sam' } } }])
    q.start(); await settle(q)
    expect(q.getJobs()[0]).toMatchObject({ status: 'failed', error: 'Missing location' })
    expect(engine.synthesize).not.toHaveBeenCalled()
    expect(record).not.toHaveBeenCalled()
  })

  it('does not store a video when recording was cancelled', async () => {
    const { opts, blobs } = setup({ record: (async () => null) as never })
    const q = new BatchPersonalizationQueue({ maxRetries: 0, processor: talkingVideoProcessor(opts) })
    q.add([rec('a', 'A Co', 'A B')])
    q.start(); await settle(q)
    expect(q.getJobs()[0].status).toBe('failed')
    expect(await blobs.get('v1/a.webm')).toBeUndefined()
  })

  it('retries loading the model after a failure instead of caching the failure', async () => {
    let n = 0
    const load = once(async () => { if (++n === 1) throw new Error('offline'); return n })
    await expect(load()).rejects.toThrow('offline')
    await expect(load()).resolves.toBe(2)
    await expect(load()).resolves.toBe(2)
  })

  it('stops between jobs when the queue is paused, and records nothing extra', async () => {
    const { opts, record } = setup()
    const q = new BatchPersonalizationQueue({ processor: talkingVideoProcessor(opts) })
    q.add(['a', 'b', 'c'].map((i) => rec(i, `${i} Co`, `P ${i}`)))
    q.start(); await Promise.resolve(); q.pause()
    await new Promise((r) => setTimeout(r, 20))
    expect(record.mock.calls.length).toBeLessThan(3)
    expect(q.getState()).toBe('paused')
  })
})
