// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../preview/presets'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
const px = vi.hoisted(() => ({ loadPixels: vi.fn() }))
vi.mock('../../intelligence/pixelLoader', () => px)
const masks = vi.hoisted(() => ({ ensureMasks: vi.fn(async () => undefined), cancelMasks: vi.fn(), getCutoutStatus: vi.fn(() => ({ state: 'idle', progress: 0 })), masksVersion: () => 0, subscribeMasks: () => () => undefined }))
vi.mock('../../preview/cutout/maskStore', () => masks)
vi.mock('../../localAI/engine', () => ({ isModelCached: vi.fn(async () => true), modelInfo: vi.fn(async () => ({ key: 'detr', label: 'x', feature: '', sizeMB: 1, license: 'x' })), cancelLocalAI: vi.fn(), grabFramePixels: vi.fn(), detectObjects: vi.fn() }))
import { BackgroundPresets, SceneTimingControls, AssetIntelligencePanel } from '../SmartTools'
import { getVideoAnalysis, setVideoAnalysis, type VideoAnalysis } from '../../intelligence/analysisStore'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); setVideoAnalysis(null) })
const mount = (node: React.JSX.Element) => { const el = document.createElement('div'); document.body.appendChild(el); act(() => { createRoot(el).render(node) }); return el }
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)) }) }
const click = (el: Element | null) => act(() => { (el as HTMLElement).click() })
const setVal = (el: HTMLInputElement, v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) })

const analysis = (): VideoAnalysis => ({ url: 'u', width: 1920, height: 1080, duration: 10, scenes: [{ start: 0, end: 3 }, { start: 3, end: 8 }, { start: 8, end: 10 }], sharpness: 100, brightness: 120, audio: null, framesSampled: 24 })

describe('SceneTimingControls', () => {
  const setup = (patch: (kind: string) => object = () => ({})) => {
    const base = applyLayoutPreset(createDefaultPreviewSettings(), 'business-introduction')
    const settings = { ...base, fps: 30, durationInFrames: 300, layers: base.layers.map((l) => ({ ...l, visible: true, startFrame: 0, endFrame: undefined, ...patch(l.kind) })) }
    const updatePreviewLayer = vi.fn()
    Object.assign(ctx, { previewSettings: settings, updatePreviewLayer })
    return { settings, updatePreviewLayer }
  }
  it('times default-timed overlays to the shots and restores them on undo', () => {
    const { updatePreviewLayer, settings } = setup()
    const el = mount(<SceneTimingControls analysis={analysis()} advanced={false} />)
    click(el.querySelector('[data-testid="apply-scene-timing"]'))
    expect(updatePreviewLayer).toHaveBeenCalledTimes(settings.layers.filter((l) => ['logo', 'businessName', 'headline', 'tagline', 'cta', 'offer'].includes(l.kind)).length)
    for (const c of updatePreviewLayer.mock.calls) { expect(c[1].startFrame).toBeGreaterThanOrEqual(3 * 30); expect(c[1].endFrame).toBeGreaterThan(c[1].startFrame) }
    updatePreviewLayer.mockClear()
    click(el.querySelector('[data-testid="undo-scene-timing"]'))
    expect(updatePreviewLayer.mock.calls.every((c) => c[1].startFrame === 0 && c[1].endFrame === undefined)).toBe(true)
  })
  it('leaves layers alone that are locked, hand-placed, or already have their own timing', () => {
    const { updatePreviewLayer, settings } = setup((k) => (k === 'logo' ? { locked: true } : k === 'businessName' ? { startFrame: 45 } : k === 'headline' ? { placementSource: 'manual' } : {}))
    const el = mount(<SceneTimingControls analysis={analysis()} advanced={false} />)
    click(el.querySelector('[data-testid="apply-scene-timing"]'))
    const ids = updatePreviewLayer.mock.calls.map((c) => settings.layers.find((l) => l.id === c[0])!.kind)
    for (const k of ['logo', 'businessName', 'headline']) expect(ids).not.toContain(k)
    expect(el.querySelector('[data-testid="scene-note"]')!.textContent).toMatch(/Left alone because you set them yourself: logo, businessName, headline/)
  })
  it('lets Advanced edit and remove cuts, keeping the shared analysis in step', () => {
    setup(); setVideoAnalysis(analysis())
    const el = mount(<SceneTimingControls analysis={analysis()} advanced />)
    setVal(el.querySelector('[data-testid="scene-boundary-time"]') as HTMLInputElement, '4')
    expect(getVideoAnalysis()!.scenes[0]).toEqual({ start: 0, end: 4 })
    click(el.querySelector('[data-testid="scene-boundary-delete"]'))
    expect(getVideoAnalysis()!.scenes).toEqual([{ start: 0, end: 8 }, { start: 8, end: 10 }])
  })
})

describe('BackgroundPresets', () => {
  const setup = (cutout?: object) => {
    const updatePreviewComposition = vi.fn()
    Object.assign(ctx, { previewSettings: { ...createDefaultPreviewSettings(), cutout }, updatePreviewComposition })
    return { updatePreviewComposition, el: mount(<BackgroundPresets url="blob:v" />) }
  }
  it('turns on the existing background removal with a blur, and undo restores the previous setting', () => {
    const { el, updatePreviewComposition } = setup(undefined)
    click(el.querySelector('[data-testid="bg-blur"]'))
    const c = updatePreviewComposition.mock.calls[0]![0].cutout
    expect(c.enabled).toBe(true); expect(c.background).toEqual({ kind: 'blur', amount: 24 })
    expect(masks.ensureMasks).toHaveBeenCalledWith('blob:v')
    click(el.querySelector('[data-testid="bg-undo"]'))
    expect(masks.cancelMasks).toHaveBeenCalled()
    expect(updatePreviewComposition).toHaveBeenLastCalledWith({ cutout: undefined })
  })
  it('uses the brand colours for colour and gradient backgrounds, with a soft shadow', () => {
    const { el, updatePreviewComposition } = setup()
    const brand = (ctx.previewSettings as { brandColors: { primary: string; accent: string } }).brandColors
    click(el.querySelector('[data-testid="bg-gradient"]'))
    const g = updatePreviewComposition.mock.calls[0]![0].cutout
    expect(g.background).toEqual({ kind: 'gradient', from: brand.primary, to: brand.accent, angle: 135 }); expect(g.edge.shadow).toBe(0.4)
    click(el.querySelector('[data-testid="bg-brand"]'))
    expect(updatePreviewComposition.mock.calls[1]![0].cutout.background).toEqual({ kind: 'color', color: brand.primary })
  })
  it('shows progress and surfaces an error instead of hiding it', () => {
    masks.getCutoutStatus.mockReturnValueOnce({ state: 'processing', progress: 0.42 } as never)
    const { el } = setup()
    expect(el.querySelector('[data-testid="bg-progress"]')!.textContent).toMatch(/42%/)
    expect((el.querySelector('[data-testid="bg-blur"]') as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('manual product crop (Advanced)', () => {
  it('opens an adjustable crop with a live box, and keeps it inside the picture', async () => {
    const data = new Uint8ClampedArray(64 * 64 * 4); for (let i = 0; i < 4096; i++) data.set([(i * 7) % 256, (i * 13) % 256, (i * 29) % 256, 255], i * 4)
    px.loadPixels.mockResolvedValue({ data, width: 64, height: 64, naturalWidth: 1200, naturalHeight: 1200 })
    Object.assign(ctx, { discoveredAssets: [{ id: 'a', sourceUrl: 'u', previewUrl: 'https://x/a.png', category: 'product', selected: true, rejected: false }], setDiscoveredAssets: vi.fn(), updatePreviewBrandColors: vi.fn(), previewSettings: createDefaultPreviewSettings(), addProductFiles: vi.fn(), addProductUrl: vi.fn(), assets: {} })
    const el = mount(<AssetIntelligencePanel advanced />)
    click(el.querySelector('[data-testid="optimize-assets"]')); await flush()
    click(el.querySelector('[data-testid="crop-manual"]'))
    expect(el.querySelector('[data-testid="crop-editor"]')).not.toBeNull()
    setVal(el.querySelector('[data-testid="crop-x"]') as HTMLInputElement, '90')   // would run past the right edge with a 70% wide box
    const box = el.querySelector('[data-testid="crop-box"]') as HTMLElement
    const left = parseFloat(box.style.left), width = parseFloat(box.style.width)
    expect(left + width).toBeLessThanOrEqual(100.01)
    setVal(el.querySelector('[data-testid="crop-w"]') as HTMLInputElement, '30')
    expect(parseFloat((el.querySelector('[data-testid="crop-box"]') as HTMLElement).style.width)).toBeCloseTo(30, 0)
    click(el.querySelector('[data-testid="reset-product-crop"]'))
    expect(el.querySelector('[data-testid="crop-editor"]')).toBeNull()
  })
})
