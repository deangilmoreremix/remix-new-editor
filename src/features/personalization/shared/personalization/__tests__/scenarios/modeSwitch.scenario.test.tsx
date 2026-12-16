// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const DEBOUNCE_MS = 40

const persistenceSpy = vi.hoisted(() => ({
  persist: vi.fn(),
  flush: vi.fn(),
  cancel: vi.fn(),
  loadProject: vi.fn(),
}))

vi.mock('../../supabaseProjectPersistence', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../supabaseProjectPersistence')>()
  return {
    ...actual,
    loadProject: persistenceSpy.loadProject,
    createProjectPersistence: () => {
      const real = actual.createProjectPersistence({ debounceMs: DEBOUNCE_MS })
      return {
        persist: (state: Parameters<typeof real.persist>[0]) => {
          persistenceSpy.persist(state)
          real.persist(state)
        },
        flush: (state: Parameters<typeof real.flush>[0]) => {
          persistenceSpy.flush(state)
          real.flush(state)
        },
        cancel: () => {
          persistenceSpy.cancel()
          real.cancel()
        },
        setProjectId: real.setProjectId,
        getProjectId: real.getProjectId,
      }
    },
  }
})

vi.mock('studio/src/muapi', () => ({ uploadFile: vi.fn() }))
vi.mock('../../assetUploadService', () => ({ uploadPersonalizationAsset: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}))
vi.mock('@/components/SocialPublishProvider', () => ({
  SocialPublishContext: {
    Provider: ({ children }: { children: React.ReactNode }) => children,
    Consumer: ({ children }: { children: (value: null) => React.ReactNode }) => children(null),
  },
  useSocialPublish: () => { throw new Error('useSocialPublish must be used within a <SocialPublishProvider>') },
}))
vi.mock('@/lib/authConfig', () => ({
  useAuthConfig: () => ({ apiKey: 'test-key', openaiKey: '', setApiKey: vi.fn(), setOpenAiKey: vi.fn(), clearApiKey: vi.fn(), clearOpenAiKey: vi.fn(), clearAllKeys: vi.fn(), hasApiKey: true, hasOpenaiKey: false, isAuthenticated: true }),
}))
vi.mock('../../promptPersonalizer', () => ({ personalizePrompt: vi.fn(), regeneratePrompt: vi.fn() }))
vi.mock('../../generationRouter', () => ({ runGeneration: vi.fn() }))
vi.mock('../../postProcessor', () => ({ applyPostProcessing: vi.fn(), generateEndCardImage: vi.fn() }))
vi.mock('../../PersonalizationModal', () => ({ default: () => null }))
vi.mock('../../editedAssetPersistence', () => ({ persistEditedPersonalizationAsset: vi.fn() }))

const { DemoPersonalizeProvider, useDemoPersonalize } = await import('../../DemoPersonalizeProvider')

/**
 * Scenario H: Simple and Advanced Mode share one source-video selection. This mounts the real provider (the state both modes read), picks a
 * video as Simple Mode does, switches to Advanced and back, and checks the video and what the customer typed are the same on each side. Both
 * modes mount the same StepChooseVideo over this state (PersonalizationModal), so what is proved here is the shared state, not a second copy.
 */
const SOURCE = {
  id: 'demo-h-1', title: 'Scenario H', mediaType: 'video', originalPrompt: 'Original prompt', sourceMedia: 'https://cdn.example.com/original.mp4',
  poster: null, fullPrompt: 'Original prompt', shortPrompt: 'Original prompt', sourceType: 'go-ai-viral-video', model: 'kling-o1-video-edit', sourceMetadata: {},
}
const DEMO_A = { url: 'https://cdn.example.com/a.mp4', poster: null, title: 'Restaurant tour', kind: 'demo' as const, demoId: 'demo-a' }
const DEMO_B = { url: 'https://cdn.example.com/b.mp4', poster: null, title: 'Service promotion', kind: 'demo' as const, demoId: 'demo-b' }

type Ctx = ReturnType<typeof useDemoPersonalize>
let captured: Ctx | null = null
const ctx = (): Ctx => { if (!captured) throw new Error('provider not mounted'); return captured }
function Capture() { captured = useDemoPersonalize(); return null }

let root: Root | null = null
let container: HTMLDivElement | null = null

beforeEach(() => {
  localStorage.clear()
  persistenceSpy.loadProject.mockReset()
  persistenceSpy.loadProject.mockResolvedValue({ ok: true, data: undefined })
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) })))
})
afterEach(async () => {
  if (root) await act(async () => root!.unmount())
  container?.remove(); root = null; container = null; captured = null
  vi.unstubAllGlobals()
})

async function mountOpen() {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  await act(async () => { root!.render(<DemoPersonalizeProvider><Capture /></DemoPersonalizeProvider>) })
  await act(async () => { ctx().openPersonalize({ source: SOURCE }) })
  await act(async () => { await new Promise((r) => setTimeout(r, 120)) })
}
const run = (fn: () => void) => act(async () => { fn() })

describe('Scenario H: Simple and Advanced Mode share one video selection', () => {
  it('a video chosen in Simple Mode is still the chosen video in Advanced Mode, and back', async () => {
    await mountOpen()
    expect(ctx().viewMode).toBe('simple')
    await run(() => ctx().setPreviewVideo(DEMO_A))
    await run(() => ctx().setViewMode('advanced'))
    expect(ctx().viewMode).toBe('advanced')
    expect(ctx().previewVideo).toMatchObject({ demoId: 'demo-a', url: DEMO_A.url })
    await run(() => ctx().setViewMode('simple'))
    expect(ctx().previewVideo).toMatchObject({ demoId: 'demo-a' })
  })

  it('choosing another video in Advanced Mode is what Simple Mode shows afterwards', async () => {
    await mountOpen()
    await run(() => ctx().setPreviewVideo(DEMO_A))
    await run(() => ctx().setViewMode('advanced'))
    await run(() => ctx().setPreviewVideo(DEMO_B))
    await run(() => ctx().setViewMode('simple'))
    expect(ctx().previewVideo).toMatchObject({ demoId: 'demo-b', title: 'Service promotion' })
  })

  it('what the customer typed survives changing mode and changing the video', async () => {
    await mountOpen()
    await run(() => ctx().updateClientForm({ businessName: 'Riverside Plumbing', phone: '+1 813 555 0142' }))
    await run(() => ctx().setPreviewVideo(DEMO_A))
    await run(() => ctx().setViewMode('advanced'))
    await run(() => ctx().setPreviewVideo(DEMO_B))
    await run(() => ctx().setViewMode('simple'))
    expect(ctx().clientForm).toMatchObject({ businessName: 'Riverside Plumbing', phone: '+1 813 555 0142' })
  })

  it('an uploaded video is shared the same way', async () => {
    await mountOpen()
    const upload = { url: 'blob:https://app.example/u1', poster: null, title: 'My clip', kind: 'uploaded' as const }
    await run(() => ctx().setViewMode('advanced'))
    await run(() => ctx().setPreviewVideo(upload))
    await run(() => ctx().setViewMode('simple'))
    expect(ctx().previewVideo).toMatchObject({ kind: 'uploaded', title: 'My clip' })
  })
})
