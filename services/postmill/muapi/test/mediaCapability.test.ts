import { describe, expect, it } from 'vitest'
import { FreeModeGenerationError, InMemoryKeyValueStore, MuapiGenerationAdapter, SpendAuthorizationError, UnsupportedOperationError, createMuapiMediaCapability, type GenerationPlan, type SpendAuthorization } from '../src'
import { FakeClock, FakeTransport, IMG, MODELS, authFor, completed, noSleep } from './helpers'

function setup(mode: 'free' | 'hybrid' | 'full' = 'hybrid') {
  const clock = new FakeClock()
  const transport = new FakeTransport()
  const adapter = new MuapiGenerationAdapter({ mode, tenantId: 't1', store: new InMemoryKeyValueStore(), transport, clock, sleep: noSleep })
  let granted: ((plan: GenerationPlan) => SpendAuthorization | null) | null = null
  const cap = createMuapiMediaCapability({ adapter, authorizationFor: (plan) => (granted ? granted(plan) : null) })
  return { clock, transport, adapter, cap, grant: (fn: typeof granted) => (granted = fn) }
}

describe('Postmill media capability over the generation adapter', () => {
  it('reports only what it can really do', () => {
    const { cap } = setup()
    expect(cap).toMatchObject({ identifier: 'muapi', capabilities: { image: true, video: true, audio: false, avatar: false, tts: false } })
  })
  it('free mode throws before planning, validating or calling anything', async () => {
    const { cap, transport } = setup('free')
    await expect(cap.generateVideo('x', { model: MODELS.t2vEnum })).rejects.toBeInstanceOf(FreeModeGenerationError)
    await expect(cap.generateImage('x', { model: MODELS.t2i })).rejects.toBeInstanceOf(FreeModeGenerationError)
    expect(() => cap.prepare('video', 'x', { model: MODELS.t2vEnum })).toThrow(FreeModeGenerationError)
    expect(transport.totalCalls).toBe(0)
  })
  it('refuses a paid call with no authorization, or one for a different plan', async () => {
    const { cap, transport, clock, grant } = setup()
    await expect(cap.generateVideo('x', { model: MODELS.t2vEnum, durationSeconds: 4 })).rejects.toBeInstanceOf(SpendAuthorizationError)
    grant((plan) => authFor(plan, clock, { planHash: 'someone-elses-plan' }))
    await expect(cap.generateVideo('x', { model: MODELS.t2vEnum, durationSeconds: 4 })).rejects.toThrow(/different plan/)
    expect(transport.totalCalls).toBe(0)
  })
  it('does not pick a default model and validates the request', async () => {
    const { cap, clock, grant, transport } = setup()
    grant((plan) => authFor(plan, clock))
    await expect(cap.generateVideo('x')).rejects.toThrow(/does not pick a default model/)
    await expect(cap.generateVideo('x', { model: MODELS.t2vEnum, durationSeconds: 7 })).rejects.toThrow(/Duration 7s/)
    expect(transport.totalCalls).toBe(0)
  })
  it('generateVideo submits one authorized job and pollJob maps the states', async () => {
    const { cap, transport, clock, grant } = setup()
    grant((plan) => authFor(plan, clock))
    const sub = await cap.generateVideo('a dog runs', { model: MODELS.i2vPriced, sourceUrl: IMG, durationSeconds: 8 })
    expect(sub.jobId).toMatch(/^job_/)
    expect(transport.submitCalls).toHaveLength(1)
    expect(transport.submitCalls[0]).toMatchObject({ purpose: 'image-to-video', payload: { prompt: 'a dog runs', image_url: IMG, duration: 8 } })
    expect(await cap.pollJob(sub.jobId)).toMatchObject({ status: 'pending' })
    transport.resultImpl = () => completed(['https://cdn.muapi.ai/assets/a.mp4', 'https://cdn.muapi.ai/assets/b.mp4'])
    expect(await cap.pollJob(sub.jobId)).toMatchObject({ status: 'completed', artifactUrl: 'https://cdn.muapi.ai/assets/a.mp4', extraArtifactUrls: ['https://cdn.muapi.ai/assets/b.mp4'] })
    // the same request again does not call MuAPI again
    await cap.generateVideo('a dog runs', { model: MODELS.i2vPriced, sourceUrl: IMG, durationSeconds: 8 })
    expect(transport.submitCalls).toHaveLength(1)
  })
  it('an uncertain job is reported as pending, never as failed (a blind retry could double-charge)', async () => {
    const { cap, transport, clock, grant } = setup()
    grant((plan) => authFor(plan, clock))
    transport.submitImpl = () => {
      throw new Error('socket hang up')
    }
    const sub = await cap.generateVideo('x', { model: MODELS.t2vEnum, durationSeconds: 4 })
    expect(await cap.pollJob(sub.jobId)).toMatchObject({ status: 'pending' })
  })
  it('generateImage waits and returns the image urls', async () => {
    const { cap, transport, clock, grant } = setup()
    grant((plan) => authFor(plan, clock))
    transport.resultImpl = () => completed(['https://cdn.muapi.ai/assets/i.png'])
    expect(await cap.generateImage('a cat', { model: MODELS.t2i })).toMatchObject({ multi: false, image: 'https://cdn.muapi.ai/assets/i.png', images: ['https://cdn.muapi.ai/assets/i.png'] })
    expect(transport.submitCalls[0]).toMatchObject({ purpose: 'text-to-image' })
  })
  it('lists only verified models by default and does not do audio or avatars', async () => {
    const { cap } = setup()
    const video = await cap.listModels('video')
    expect(video.map((m) => m.id)).toContain(MODELS.t2vEnum)
    expect(await cap.listModels('audio')).toEqual([])
    await expect(cap.generateAudio('x')).rejects.toBeInstanceOf(UnsupportedOperationError)
    await expect(cap.generateAvatar('x')).rejects.toBeInstanceOf(UnsupportedOperationError)
  })
})
