import { describe, expect, it, vi } from 'vitest'
import { LipSyncCancelled, lipSyncDisclosure, lipSyncReadiness, runLipSync, toLipSyncModels, type LipSyncModel } from '../lipSyncJob'

const RAW = [
  { id: 'img-model', name: 'Portrait', category: 'image', hasPrompt: true, inputs: { resolution: { enum: ['480p'], default: '480p' } } },
  { id: 'vid-a', name: 'Video A', category: 'video', hasPrompt: false, inputs: { resolution: { enum: ['480p', '720p'], default: '720p' } } },
  { id: 'vid-b', name: 'Video B', category: 'video' },
  { id: '', category: 'video' },
]
const A: LipSyncModel = { id: 'vid-a', name: 'Video A', resolutions: ['480p', '720p'], defaultResolution: '720p', hasPrompt: false }
const audio = new Blob(['wav'], { type: 'audio/wav' })

describe('toLipSyncModels', () => {
  it('keeps only video-to-video models and reads resolutions', () => {
    const m = toLipSyncModels(RAW)
    expect(m.map((x) => x.id)).toEqual(['vid-a', 'vid-b'])
    expect(m[0]).toMatchObject({ resolutions: ['480p', '720p'], defaultResolution: '720p' })
    expect(m[1]).toMatchObject({ resolutions: [], defaultResolution: null })
  })
})

describe('lipSyncReadiness', () => {
  const ok = { hasAudio: true, sampleAudio: false, stale: false, videoUrl: 'https://cdn.test/v.mp4', hasKey: true }
  it('is ready only with real, fresh audio, a hosted https video and a key', () => {
    expect(lipSyncReadiness(ok)).toEqual({ ok: true })
  })
  it.each([
    [{ hasAudio: false }, /Preview the speech first/],
    [{ sampleAudio: true }, /sample data/],
    [{ stale: true }, /changed/],
    [{ videoUrl: null }, /Choose a video/],
    [{ videoUrl: 'blob:http://x/1' }, /Asset Library/],
    [{ videoUrl: 'http://cdn.test/v.mp4' }, /Asset Library/],
    [{ retimed: true }, /trimmed or sped up/],
    [{ hasKey: false }, /MuAPI key/],
  ])('blocks %j', (patch, re) => {
    const r = lipSyncReadiness({ ...ok, ...patch })
    expect(r.ok).toBe(false)
    expect((r as { reason: string }).reason).toMatch(re)
  })
})

describe('lipSyncDisclosure', () => {
  it('names credits, the upload, cancel limits and that nothing auto-starts, without inventing a price', () => {
    const t = lipSyncDisclosure(A)
    expect(t).toMatch(/uses credits/); expect(t).toMatch(/Video A/); expect(t).toMatch(/uploaded/); expect(t).toMatch(/may still finish/); expect(t).toMatch(/Nothing starts until you press Start/)
    expect(t).not.toMatch(/\$\s*\d|\d+\s*credits/)
  })
})

describe('runLipSync', () => {
  const base = { apiKey: 'k', audio, videoUrl: 'https://cdn.test/v.mp4', model: A }
  it('uploads the audio then submits video + audio with the chosen resolution', async () => {
    const uploadFile = vi.fn(async () => 'https://cdn.test/a.wav')
    const processLipSync = vi.fn(async () => ({ url: 'https://cdn.test/out.mp4' }))
    const stages: string[] = []
    const r = await runLipSync({ uploadFile, processLipSync }, { ...base, resolution: '480p', onStage: (s) => stages.push(s) })
    expect(r.url).toBe('https://cdn.test/out.mp4')
    expect(stages).toEqual(['uploading', 'generating'])
    expect(processLipSync).toHaveBeenCalledWith('k', { model: 'vid-a', video_url: 'https://cdn.test/v.mp4', audio_url: 'https://cdn.test/a.wav', resolution: '480p' })
  })
  it('falls back to the default resolution when the chosen one is not offered', async () => {
    const processLipSync = vi.fn(async (_apiKey: string, _params: Record<string, unknown>) => ({ url: 'https://cdn.test/o.mp4' }))
    await runLipSync({ uploadFile: async () => 'https://cdn.test/a.wav', processLipSync }, { ...base, resolution: '4k' })
    expect(processLipSync.mock.calls[0][1]).toMatchObject({ resolution: '720p' })
  })
  it('refuses a video that is not https, before any upload', async () => {
    const uploadFile = vi.fn()
    await expect(runLipSync({ uploadFile, processLipSync: vi.fn() }, { ...base, videoUrl: 'blob:x' })).rejects.toThrow(/https/)
    expect(uploadFile).not.toHaveBeenCalled()
  })
  it('fails clearly when the upload or the provider returns no usable address', async () => {
    await expect(runLipSync({ uploadFile: async () => '', processLipSync: vi.fn() }, base)).rejects.toThrow(/upload did not return/)
    await expect(runLipSync({ uploadFile: async () => 'https://cdn.test/a.wav', processLipSync: async () => ({}) }, base)).rejects.toThrow(/did not return a video/)
    await expect(runLipSync({ uploadFile: async () => 'https://cdn.test/a.wav', processLipSync: async () => ({ url: 'http://x/y.mp4' }) }, base)).rejects.toThrow(/did not return a video/)
  })
  it('cancel rejects at once and does not submit when it happens during the upload', async () => {
    const ctl = new AbortController()
    const processLipSync = vi.fn()
    const p = runLipSync({ uploadFile: () => new Promise(() => {}), processLipSync }, { ...base, signal: ctl.signal })
    ctl.abort()
    await expect(p).rejects.toBeInstanceOf(LipSyncCancelled)
    expect(processLipSync).not.toHaveBeenCalled()
  })
  it('cancel while the provider is working rejects without waiting for it', async () => {
    const ctl = new AbortController()
    const p = runLipSync({ uploadFile: async () => 'https://cdn.test/a.wav', processLipSync: () => new Promise(() => {}) }, { ...base, signal: ctl.signal, onStage: (s) => { if (s === 'generating') queueMicrotask(() => ctl.abort()) } })
    await expect(p).rejects.toBeInstanceOf(LipSyncCancelled)
  })
})
