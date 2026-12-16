// @vitest-environment jsdom
/**
 * The host wiring of the Openverse audio + provenance work: the modal offers free audio, an imported track goes through the
 * normal audio upload path with its provenance saved under the durable URL, a refused licence adds nothing, and an Openverse
 * image pick is saved with the next image added.
 */
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest'
import { useEffect } from 'react'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { screen, configure, fireEvent } from '@testing-library/react'
import { DemoPersonalizeProvider, useDemoPersonalize } from '../DemoPersonalizeProvider'
import { creditsForInput } from '../provenanceWiring'
import type { AssetProvenance } from '../assetProvenance'

beforeAll(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
  URL.createObjectURL = vi.fn(() => 'blob:http://localhost/track')
  URL.revokeObjectURL = vi.fn()
})
configure({ defaultIgnore: '' })

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }) }))
vi.mock('@ohb/components/SocialPublishProvider', () => ({
  SocialPublishContext: { Provider: ({ children }: any) => children, Consumer: ({ children }: any) => children(null) } as any,
  useSocialPublish: () => { throw new Error('no provider') },
}))
vi.mock('@ohb/lib/authConfig', () => ({
  useAuthConfig: () => ({ apiKey: 'test-key', openaiKey: '', setApiKey: vi.fn(), setOpenAiKey: vi.fn(), clearApiKey: vi.fn(), clearOpenAiKey: vi.fn(), clearAllKeys: vi.fn(), hasApiKey: true, hasOpenAiKey: false, isAuthenticated: true }),
}))
vi.mock('@ohb/packages/studio/src/muapi', () => ({ uploadFile: vi.fn() }))
vi.mock('../assetUploadService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../assetUploadService')>()),
  uploadPersonalizationAsset: vi.fn().mockResolvedValue({ url: 'https://uploaded.example.com/track.mp3' }),
}))
// The real picker searches Openverse; this one offers a track whose licence the test chooses and reports the host's answer.
let nextProvenance: AssetProvenance
vi.mock('../OpenverseAudioPicker', () => ({
  OpenverseAudioPicker: ({ onImport, onClose }: any) => (
    <div data-testid="oa-picker">
      <button data-testid="oa-import" onClick={() => Promise.resolve(onImport({ file: new File(['x'], 'song.mp3', { type: 'audio/mpeg' }), item: { id: 'a1' }, provenance: nextProvenance })).then(() => onClose(), (e: Error) => { (document.getElementById('oa-err') as HTMLElement).textContent = e.message })}>import</button>
      <span id="oa-err" data-testid="oa-err" />
    </div>
  ),
}))
vi.mock('../../../../../cinegen/components/edit/stock-media-popup', () => ({
  StockMediaPopup: ({ onAdd }: any) => (
    <div>
      <button data-testid="pick-ok" onClick={() => Promise.resolve(onAdd({ id: 'o1', source: 'openverse', name: 'Pic', src: 'https://x/p.jpg', mustCopy: true, commercialOk: true, creditLine: '"Pic" by Z', provenance: { ...nextProvenance, assetId: 'img1' } }, 'images')).catch((e: Error) => { (document.getElementById('pop-err') as HTMLElement).textContent = e.message })}>ok</button>
      <button data-testid="pick-nd" onClick={() => Promise.resolve(onAdd({ id: 'o2', source: 'openverse', name: 'Nd', src: 'https://x/n.jpg', mustCopy: true, commercialOk: true, creditLine: '"Nd" by Z', provenance: { ...nextProvenance, assetId: 'img2', license: 'by-nd 2.0' } }, 'images')).catch((e: Error) => { (document.getElementById('pop-err') as HTMLElement).textContent = e.message })}>nd</button>
      <span id="pop-err" data-testid="pop-err" />
    </div>
  ),
}))

const prov = (license: string, extra: Partial<AssetProvenance> = {}): AssetProvenance => ({
  provider: 'openverse:jamendo', assetId: 'a1', creator: 'Zed', license, creditLine: license === 'cc0 1.0' ? '' : `"Song" by Zed (${license})`, sourceUrl: 'https://openverse.org/audio/a1', importedAt: '2026-12-16T10:00:00.000Z', ...extra,
})

function Exposer() {
  const ctx = useDemoPersonalize()
  ;(window as any).__ctx = ctx
  useEffect(() => {
    if (!ctx.isOpen) return
    const b = screen.queryByRole('button', { name: /advanced editing/i })
    if (b) b.click()
  }, [ctx.isOpen])
  return null
}

const roots: Array<ReturnType<typeof createRoot>> = []
const SOURCE = { id: 'demo-1', title: 'Test', mediaType: 'video', originalPrompt: 'test', sourceMedia: null, poster: null, fullPrompt: 'test', shortPrompt: 'test', sourceType: 'landing-demo', sourceMetadata: {} }

async function openModal() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  roots.push(root)
  await act(async () => { root.render(<DemoPersonalizeProvider><Exposer /></DemoPersonalizeProvider>) })
  await act(async () => { (window as any).__ctx.openPersonalize({ source: SOURCE }) })
  await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
}
const ctx = () => (window as any).__ctx as ReturnType<typeof useDemoPersonalize>

describe('PersonalizationModal Openverse wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    ;(globalThis as any).fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, projects: [] }), text: async () => '' }))
    localStorage.clear(); sessionStorage.clear()
  })
  afterEach(() => { while (roots.length) { const r = roots.pop()!; act(() => r.unmount()) } document.body.innerHTML = '' })

  it('offers free audio in the modal and imports a track through the audio path, saving provenance under the durable URL', async () => {
    nextProvenance = prov('by 4.0')
    await openModal()
    const open = await screen.findAllByTestId('pz-audio-open')
    expect(open.length).toBeGreaterThan(0)
    await act(async () => { fireEvent.click(open[0]) })
    await act(async () => { fireEvent.click(await screen.findByTestId('oa-import')) })
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })

    const s = ctx().previewSettings!
    expect(s.audioTracks).toHaveLength(1)
    expect(s.audioTracks![0].kind).toBe('music')
    expect(s.audioTracks![0].url).toBe('https://uploaded.example.com/track.mp3')
    expect(Object.keys(s.assetProvenance ?? {})).toEqual(['https://uploaded.example.com/track.mp3'])
    expect(s.assetProvenance!['https://uploaded.example.com/track.mp3'].creditLine).toBe('"Song" by Zed (by 4.0)')
    // the same record produces the credits that go into the exported MP4's description
    expect(creditsForInput({ settings: s, brand: { logoUrl: null, productUrl: null, serviceUrl: null } as any, audioUrl: null, videoUrl: null })).toContain('"Song" by Zed (by 4.0)')
  })

  it('refuses a no-derivatives track: nothing is added and the reason is shown', async () => {
    nextProvenance = prov('by-nd 4.0')
    await openModal()
    await act(async () => { fireEvent.click((await screen.findAllByTestId('pz-audio-open'))[0]) })
    await act(async () => { fireEvent.click(await screen.findByTestId('oa-import')) })
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    expect(screen.getByTestId('oa-err').textContent).toMatch(/No-derivatives/)
    expect(ctx().previewSettings!.audioTracks ?? []).toHaveLength(0)
    expect(ctx().previewSettings!.assetProvenance).toBeUndefined()
  })

  it('removing the imported track removes its credit', async () => {
    nextProvenance = prov('by 4.0')
    await openModal()
    await act(async () => { await ctx().addOpenverseAudio({ file: new File(['x'], 'song.mp3', { type: 'audio/mpeg' }), item: {} as any, provenance: nextProvenance }) })
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    const id = ctx().previewSettings!.audioTracks![0].id
    await act(async () => { ctx().removeAudioTrack(id) })
    expect(ctx().previewSettings!.assetProvenance).toBeUndefined()
  })

  it('an Openverse image pick is saved with the next image added by link, and a failed pick is not carried over', async () => {
    await openModal()
    await act(async () => { ctx().noteImageProvenance('"Pic" by Z', {}, prov('by 2.0', { assetId: 'img1' })) })
    await act(async () => { ctx().addProductUrl('https://cdn.example.com/pic.jpg') })
    expect(ctx().previewSettings!.assetProvenance!['https://cdn.example.com/pic.jpg'].assetId).toBe('img1')

    await act(async () => { ctx().noteImageProvenance('"Bad" by Z', {}, prov('by 2.0', { assetId: 'img2' })) })
    await act(async () => { ctx().noteImageProvenance(null, {}, undefined) }) // the copy failed
    await act(async () => { ctx().addProductUrl('https://cdn.example.com/other.jpg') })
    expect(ctx().previewSettings!.assetProvenance!['https://cdn.example.com/other.jpg']).toBeUndefined()
  })

  it('end to end through the modal: an Openverse image pick is saved with the image, an ND pick is refused', async () => {
    nextProvenance = prov('by 2.0')
    vi.stubGlobal('DataTransfer', class { files: File[] = []; items = { add: (f: File) => { this.files.push(f) } } })
    ;(globalThis as any).fetch = vi.fn(async (url: string) => (String(url).includes('x/') ? { ok: true, status: 200, blob: async () => new Blob(['x'], { type: 'image/jpeg' }) } : { ok: true, status: 200, json: async () => ({ ok: true, projects: [] }), text: async () => '' }))
    await openModal()
    // the product zone's stock button (the first zone that offers audio is the product zone)
    const stock = await screen.findAllByTestId('pz-stock-open')
    expect(stock.length).toBeGreaterThanOrEqual(5)
    const productZone = (await screen.findAllByTestId('pz-audio-open'))[0].parentElement!
    await act(async () => { fireEvent.click(productZone.querySelector('[data-testid="pz-stock-open"]')!) })
    await act(async () => { fireEvent.click(await screen.findByTestId('pick-nd')) })
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(screen.getByTestId('pop-err').textContent).toMatch(/No-derivatives/)
    expect(ctx().previewSettings!.assetProvenance).toBeUndefined()

    await act(async () => { fireEvent.click(await screen.findByTestId('pick-ok')) })
    await act(async () => { await new Promise((r) => setTimeout(r, 60)) })
    const keys = Object.keys(ctx().previewSettings!.assetProvenance ?? {})
    expect(keys).toEqual(['https://uploaded.example.com/track.mp3']) // blob URL moved to the durable URL after the upload
    expect(ctx().previewSettings!.assetProvenance![keys[0]].assetId).toBe('img1')
    vi.unstubAllGlobals()
  })

  it('an image pick whose licence forbids edits is refused', async () => {
    await openModal()
    expect(() => ctx().noteImageProvenance('x', {}, prov('by-nd 2.0'))).toThrow(/No-derivatives/)
  })
})
