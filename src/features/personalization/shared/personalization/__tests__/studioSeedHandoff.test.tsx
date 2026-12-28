// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, useMemo } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('@ohb/packages/studio/src/muapi', () => ({ uploadFile: vi.fn() }))
vi.mock('../assetUploadService', () => ({ uploadPersonalizationAsset: vi.fn() }))
vi.mock('../imageLoadProbe', () => ({ imageLoadsInBrowser: vi.fn(async () => false) }))
vi.mock('../useImageSimilarity', () => ({ useImageSimilarity: () => undefined }))
vi.mock('@ohb/lib/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }) }))
vi.mock('@ohb/components/SocialPublishProvider', () => ({
  SocialPublishContext: { Provider: ({ children }: any) => children, Consumer: ({ children }: any) => children(null) } as any,
  useSocialPublish: () => { throw new Error('no provider') },
}))
vi.mock('@ohb/lib/authConfig', () => ({
  useAuthConfig: () => ({ apiKey: 'k', openaiKey: '', setApiKey: vi.fn(), setOpenAiKey: vi.fn(), clearApiKey: vi.fn(), clearOpenAiKey: vi.fn(), clearAllKeys: vi.fn(), hasApiKey: true, hasOpenAiKey: false, isAuthenticated: true }),
}))
vi.mock('../PersonalizationModal', () => ({ default: () => null }))

const { DemoPersonalizeProvider, useDemoPersonalize } = await import('../DemoPersonalizeProvider')
const { buildPracticeInput } = await import('../../../practice/practiceInput.js')

function Probe() {
  const ctx = useDemoPersonalize()
  const ref = useMemo(() => ({ current: ctx as any }), [])
  ref.current = ctx
  ;(window as any).__ctx = ctx
  return null
}

const source = { id: 'demo-seed', title: 'Test', mediaType: 'video', originalPrompt: 't', sourceMedia: null, poster: null, fullPrompt: 't', shortPrompt: 't', sourceType: 'landing-demo', model: 'kling-o1-video-edit', sourceMetadata: {} }
const ctx = () => (window as any).__ctx
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)) })

const studioSettings = () => buildPracticeInput(
  { videoUrl: 'https://cdn.example/v.mp4', title: 'Demo', width: 1080, height: 1920, duration: 12 },
  { inputs: { firstName: 'Dana', company: 'Globex' }, brand: { accent: '#12ab34' } },
  { headline: 'Studio headline', trimStart: 3, length: 5, rate: 1.5, layout: 'business-introduction', videoMuted: true, look: 'vivid', captionWords: [{ text: ' hello', startMs: 3200, endMs: 3600 }, { text: ' world', startMs: 3700, endMs: 4200 }], music: { url: 'blob:http://localhost/music', name: 'Song', volume: 0.4 } },
).settings

describe('studio preview settings seeded into the modal', () => {
  beforeEach(async () => {
    localStorage.clear()
    vi.clearAllMocks()
    const container = document.createElement('div')
    document.body.appendChild(container)
    await act(async () => { createRoot(container).render(<DemoPersonalizeProvider><Probe /></DemoPersonalizeProvider>) })
  })

  it('applies the studio settings once, then leaves later edits alone', async () => {
    const seed = studioSettings()
    await act(async () => { ctx().openPersonalize({ source, initialGuidedStep: 4, initialClient: { name: 'Dana' }, initialPreviewSettings: seed }) })
    await settle()
    const s = ctx().previewSettings
    expect(s.videoTrimStart).toBe(3)
    expect(s.videoRate).toBe(1.5)
    expect(s.videoMuted).toBe(true)
    expect(s.durationInFrames).toBe(seed.durationInFrames)
    expect(s.aspectRatio).toBe(seed.aspectRatio)
    expect(s.layers.find((l: any) => l.kind === 'headline').text).toBe('Studio headline')
    expect(s.audioTracks?.[0]).toMatchObject({ url: 'blob:http://localhost/music', kind: 'music' })
    expect(s.look).toEqual(seed.look)
    expect(s.captions.cues[0].text).toBe('hello world')
    expect(ctx().guidedStep).toBe(4)

    // A later edit in the modal sticks: the seed is not applied a second time.
    await act(async () => { ctx().setPreviewLayout('minimal') })
    await settle()
    expect(ctx().previewSettings.layout).toBe('minimal')
    expect(ctx().previewSettings.videoTrimStart).toBe(3)
    await settle()
    expect(ctx().previewSettings.layout).toBe('minimal')
  })

  it('takes ownership of the studio blob URLs and releases them when the editor closes', async () => {
    const original = (URL as any).revokeObjectURL
    const revoke = vi.fn()
    ;(URL as any).revokeObjectURL = revoke
    try {
      await act(async () => { ctx().openPersonalize({ source, initialGuidedStep: 4, initialPreviewSettings: studioSettings() }) })
      await settle()
      expect(revoke).not.toHaveBeenCalledWith('blob:http://localhost/music')
      await act(async () => { ctx().closePersonalize() })
      await settle()
      expect(revoke).toHaveBeenCalledWith('blob:http://localhost/music')
    } finally {
      ;(URL as any).revokeObjectURL = original
    }
  })

  it('ignores unknown or malformed fields in the seed', async () => {
    await act(async () => { ctx().openPersonalize({ source, initialPreviewSettings: { layout: 'nope', durationInFrames: 'x', bogus: 1, videoTrimStart: 4 } }) })
    await settle()
    expect(ctx().previewSettings.videoTrimStart).toBe(4)
    expect((ctx().previewSettings as any).bogus).toBeUndefined()
    expect(Number.isFinite(ctx().previewSettings.durationInFrames)).toBe(true)
  })

  it('without a seed the modal starts from the source defaults, as before', async () => {
    await act(async () => { ctx().openPersonalize({ source: { ...source, duration: 8 }, initialGuidedStep: 4, initialClient: { name: 'Dana' } }) })
    await settle()
    expect(ctx().previewSettings.videoTrimStart).toBeUndefined()
    expect(ctx().previewSettings.durationInFrames).toBe(8 * ctx().previewSettings.fps)
    expect(ctx().guidedStep).toBe(4)
  })
})
