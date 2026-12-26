import { describe, expect, it, vi } from 'vitest'
import { createMuapiProvider, muapiCatalog, muapiModelIds } from '../bulkGenerationBinding'

const req = (over: Record<string, unknown> = {}) => ({ kind: 'image' as const, model: 'm', prompt: 'p', target: 'productUrl' as const, fingerprint: 'fp', ...over }) as unknown as Parameters<ReturnType<typeof createMuapiProvider>>[0]

describe('MuAPI binding (injected client: no network, no key)', () => {
  it('refuses without a saved key BEFORE any request', async () => {
    const client = { generateImage: vi.fn(), generateVideo: vi.fn() }
    await expect(createMuapiProvider(() => null, client)(req(), new AbortController().signal)).rejects.toThrow(/key/i)
    expect(client.generateImage).not.toHaveBeenCalled()
    expect(client.generateVideo).not.toHaveBeenCalled()
  })
  it('an image request calls generateImage once with the model and prompt, and returns the url (or the first output)', async () => {
    const client = { generateImage: vi.fn(async () => ({ outputs: ['https://x.test/a.png'] })), generateVideo: vi.fn() }
    const out = await createMuapiProvider(() => 'k', client)(req({ params: { aspect_ratio: '16:9' } }), new AbortController().signal)
    expect(out).toEqual({ url: 'https://x.test/a.png' })
    expect(client.generateImage).toHaveBeenCalledTimes(1)
    expect(client.generateImage).toHaveBeenCalledWith('k', expect.objectContaining({ model: 'm', prompt: 'p', aspect_ratio: '16:9' }))
    expect(client.generateVideo).not.toHaveBeenCalled()
  })
  it('a video request calls generateVideo; a missing file is an error, never a guess', async () => {
    const client = { generateImage: vi.fn(), generateVideo: vi.fn(async () => ({ url: 'https://x.test/v.mp4' })) }
    expect(await createMuapiProvider(() => 'k', client)(req({ kind: 'video', target: 'backgroundUrl' }), new AbortController().signal)).toEqual({ url: 'https://x.test/v.mp4' })
    const empty = { generateImage: vi.fn(async () => ({})), generateVideo: vi.fn() }
    await expect(createMuapiProvider(() => 'k', empty)(req(), new AbortController().signal)).rejects.toThrow(/no file/i)
  })
  it('the catalog matches model ids exactly and never falls back to another model', () => {
    expect(muapiCatalog.find('definitely-not-a-model', 'image')).toBeNull()
    expect(muapiCatalog.find('definitely-not-a-model', 'video')).toBeNull()
    const id = muapiModelIds.image[0]
    expect(id).toBeTruthy()
    expect(muapiCatalog.find(id, 'image')?.id).toBe(id)
    expect(muapiCatalog.find(id, 'video')?.id === id).toBe(muapiModelIds.video.includes(id))
  })
})
