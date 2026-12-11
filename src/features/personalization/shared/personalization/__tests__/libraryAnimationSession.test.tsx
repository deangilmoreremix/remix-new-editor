// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { DemoPersonalizeProvider, useDemoPersonalize } from '../DemoPersonalizeProvider'

beforeAll(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
})

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
}))

vi.mock('@ohb/components/SocialPublishProvider', () => ({
  SocialPublishContext: { Provider: ({ children }: any) => children, Consumer: ({ children }: any) => children(null) } as any,
  useSocialPublish: () => {
    throw new Error('useSocialPublish must be used within a <SocialPublishProvider>')
  },
}))

vi.mock('@ohb/lib/authConfig', () => ({
  useAuthConfig: () => ({
    apiKey: 'test-key',
    openaiKey: '',
    setApiKey: vi.fn(),
    setOpenAiKey: vi.fn(),
    clearApiKey: vi.fn(),
    clearOpenAiKey: vi.fn(),
    clearAllKeys: vi.fn(),
    hasApiKey: true,
    hasOpenAiKey: false,
    isAuthenticated: true,
  }),
}))

vi.mock('../promptPersonalizer', () => ({
  personalizePrompt: vi.fn(),
  regeneratePrompt: vi.fn(),
}))

vi.mock('../generationRouter', () => ({
  runGeneration: vi.fn(),
}))

// The clip lengths the preview should follow.
const clipSeconds: Record<string, number> = {
  'https://cdn.example.com/recast-20s.mp4': 20,
  'https://cdn.example.com/original-5s.mp4': 5,
}
vi.mock('../preview/fitSettingsToClip', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../preview/fitSettingsToClip')>()),
  readClipMetadata: vi.fn(async (url: string) =>
    clipSeconds[url] ? { durationSeconds: clipSeconds[url], width: 1920, height: 1080 } : null),
}))

vi.mock('../postProcessor', () => ({
  applyPostProcessing: vi.fn(),
  generateEndCardImage: vi.fn(),
}))

vi.mock('@ohb/packages/studio/src/muapi', () => ({
  uploadFile: vi.fn(),
}))

let resolveItem: ReturnType<typeof vi.fn>

vi.mock('../preview/libraryAnimations', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../preview/libraryAnimations')>()),
  resolveLibraryItem: (...a: unknown[]) => resolveItem(...a),
}))

function Capture() {
  ;(window as any).__ctx = useDemoPersonalize()
  return null
}

const ctx = () => (window as any).__ctx
const src = (id: string) => ({ id, title: id, mediaType: 'video', originalPrompt: 'p', sourceMedia: `https://cdn.example.com/${id}.mp4`, poster: null, fullPrompt: 'p', shortPrompt: 'p', sourceType: 'video' }) as any

describe('adding a library animation while the catalog downloads', () => {
  let root: ReturnType<typeof createRoot>
  let container: HTMLDivElement
  let release: (item: unknown) => void

  beforeEach(async () => {
    localStorage.clear()
    resolveItem = vi.fn(() => new Promise((resolve) => { release = resolve }))
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root.render(<DemoPersonalizeProvider><Capture /></DemoPersonalizeProvider>)
    })
    await act(async () => { ctx().openPersonalize({ source: src('project-a') }) })
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
  })

  const item = { title: 'Lower Third', seconds: 3, editables: [], layer: () => ({}) }

  it('adds the animation when the same session is still open', async () => {
    let pending: Promise<void> = Promise.resolve()
    await act(async () => { pending = ctx().addLibraryAnimation('mg:abc') })
    await act(async () => { release(item); await pending })
    expect(ctx().previewSettings.libraryAnimations?.length).toBe(1)
  })

  it('drops the animation when another project was opened before the download finished', async () => {
    let pending: Promise<void> = Promise.resolve()
    await act(async () => { pending = ctx().addLibraryAnimation('mg:abc') })
    await act(async () => { ctx().openPersonalize({ source: src('project-b') }) })
    await act(async () => { release(item); await pending })
    expect(ctx().previewSettings.libraryAnimations ?? []).toHaveLength(0)
  })
})
