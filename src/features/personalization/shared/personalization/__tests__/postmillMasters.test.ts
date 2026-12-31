import { describe, it, expect } from 'vitest'
import { loadMasterCatalog, masterLabel, projectToMaster, MAX_MASTERS } from '../postmillMasters'
import type { PersonalizationProjectState } from '../supabaseProjectPersistence'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const settings = { layout: 'business-introduction', layers: [{ id: 'headline', kind: 'headline', text: 'Hi' }], brandColors: { primary: '#d9ff00', accent: '#28c98b', text: '#fff' }, aspectRatio: '16:9', fps: 30, durationInFrames: 150, showEndCard: false, width: 1280, height: 720, audio: null } as never
const project = (n: number, over: Partial<PersonalizationProjectState> = {}): PersonalizationProjectState => ({
  id: id(n), sourceType: 'demo', originalPrompt: '', personalizedPrompt: '', identityAssetIds: [], logoAssetIds: ['logo-1'], productAssetIds: ['p-1'], brandReferenceAssetIds: [],
  assetUrls: { 'logo-1': 'https://cdn.example/logo.png', 'p-1': 'https://cdn.example/p.png' }, outputUrls: [], outputType: 'video' as never,
  ctaHeadline: 'Spring sale', callToAction: 'Call now', previewSettings: settings,
  previewVideo: { url: 'https://cdn.example/bg.mp4', poster: 'https://cdn.example/bg.jpg', title: 'bg', kind: 'saved' }, ...over,
})

describe('projectToMaster', () => {
  it('maps a saved project to renderer input props with durable media only', () => {
    const m = projectToMaster(project(1))!
    expect(m.videoUrl).toBe('https://cdn.example/bg.mp4')
    expect(m.posterUrl).toBe('https://cdn.example/bg.jpg')
    expect(m.isImageSource).toBe(false)
    expect(m.settings).toBe(settings)
    expect(m.brand).toMatchObject({ businessName: '', headline: 'Spring sale', cta: 'Call now', logoUrl: 'https://cdn.example/logo.png', productUrl: 'https://cdn.example/p.png', serviceUrl: 'https://cdn.example/p.png' })
  })
  it('uses an image source as the background picture, not a video', () => {
    const m = projectToMaster(project(1, { previewVideo: null, sourceMedia: 'https://cdn.example/bg.JPG?x=1' }))!
    expect(m).toMatchObject({ videoUrl: null, isImageSource: true, posterUrl: 'https://cdn.example/bg.JPG?x=1' })
  })
  it('refuses projects that cannot be rendered somewhere else', () => {
    expect(projectToMaster(null)).toBeNull()
    expect(projectToMaster(project(1, { id: 'not-a-uuid' }))).toBeNull()
    expect(projectToMaster(project(1, { previewSettings: null }))).toBeNull()
    expect(projectToMaster(project(1, { previewSettings: { ...(settings as object), width: 0 } as never }))).toBeNull()
    expect(projectToMaster(project(1, { previewVideo: { url: 'blob:https://x/1', poster: null, title: '', kind: 'uploaded' }, sourceMedia: null }))).toBeNull()
    expect(projectToMaster(project(1, { previewVideo: null, sourceMedia: 'data:video/mp4;base64,AAA' }))).toBeNull()
  })
  it('drops non-durable asset and audio urls', () => {
    const m = projectToMaster(project(1, { assetUrls: { 'logo-1': 'blob:x' } as never, previewSettings: { ...(settings as object), audio: { url: 'blob:y', name: 'a' } } as never }))!
    expect(m.brand.logoUrl).toBeNull()
    expect(m.audioUrl).toBeNull()
  })
})

describe('loadMasterCatalog', () => {
  it('lists usable masters (id + label only) and resolves only those it offered', async () => {
    const loaded: string[] = []
    const cat = await loadMasterCatalog({
      list: async () => [project(1), project(2, { previewSettings: null }), project(1), project(3, { ctaHeadline: null, sourceDemoSlug: 'roofing' })],
      load: async (pid) => { loaded.push(pid); return project(pid === id(1) ? 1 : 3) },
    })
    expect(cat.masters).toEqual([{ id: id(1), label: 'Spring sale (000000)' }, { id: id(3), label: 'roofing (000000)' }])
    expect(masterLabel(project(1))).toBe('Spring sale (000000)')
    expect((await cat.resolve(id(1)))?.brand.cta).toBe('Call now')
    // resolve() loads any valid id by its saved row (the bridge's own masters check decides what a NEW batch may use; a stored batch's
    // master may have dropped out of the newest-50 list). The server scopes the row to the signed-in person.
    expect(await cat.resolve(id(2))).not.toBeNull()
    expect(await cat.resolve('anything-else')).toBeNull()
    expect(loaded).toEqual([id(1), id(2)])
  })
  it('a master that was deleted or became unusable since the page opened resolves to null', async () => {
    const cat = await loadMasterCatalog({ list: async () => [project(1)], load: async () => null })
    expect(await cat.resolve(id(1))).toBeNull()
    const broken = await loadMasterCatalog({ list: async () => [project(1)], load: async () => { throw new Error('offline') } })
    expect(await broken.resolve(id(1))).toBeNull()
    const gone = await loadMasterCatalog({ list: async () => [project(1)], load: async () => project(1, { previewSettings: null }) })
    expect(await gone.resolve(id(1))).toBeNull()
  })
  it('a failed list is an empty catalog, and the list is capped', async () => {
    expect((await loadMasterCatalog({ list: async () => { throw new Error('x') } })).masters).toEqual([])
    const many = await loadMasterCatalog({ list: async () => Array.from({ length: MAX_MASTERS + 20 }, (_, i) => project(i + 1)) })
    expect(many.masters).toHaveLength(MAX_MASTERS)
  })
})
