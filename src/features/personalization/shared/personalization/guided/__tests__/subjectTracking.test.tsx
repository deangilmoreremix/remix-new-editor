// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../preview/presets'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
vi.mock('../buildPreviewInput', () => ({ buildPreviewInput: () => ({ videoUrl: 'blob:v', isImageSource: false, posterUrl: null, brand: {} }) }))
vi.mock('../../intelligence/videoIntel', () => ({ probeVideo: async () => ({ width: 1920, height: 1080, duration: 6 }), sampleVideo: vi.fn() }))
const seek = vi.hoisted(() => vi.fn())
vi.mock('../../preview/PreviewControls', () => ({ seekPreviewTo: seek }))
const engine = vi.hoisted(() => ({
  isModelCached: vi.fn(async () => true), modelInfo: vi.fn(async () => ({ key: 'detr', label: 'Object finder', feature: '', sizeMB: 40, license: 'Apache-2.0' })), cancelLocalAI: vi.fn(),
  grabFramePixels: vi.fn(async () => ({ width: 640, height: 360, data: new Uint8ClampedArray(4) })),
  detectObjects: vi.fn(),
}))
vi.mock('../../localAI/engine', () => engine)
import { SubjectTrackingPanel } from '../SmartTools'
import { setTracking } from '../../intelligence/trackStore'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); setTracking(null) })
const mount = (node: React.JSX.Element) => { const el = document.createElement('div'); document.body.appendChild(el); act(() => { createRoot(el).render(node) }); return el }
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)) }) }
const click = (el: Element | null) => act(() => { (el as HTMLElement).click() })

/** A person standing at x≈0.25 for the first half of the clip, walking to x≈0.45. */
const personAt = (call: number) => ({ label: 'person', score: 0.92, box: { xmin: 0.15 + call * 0.012, ymin: 0.1, xmax: 0.35 + call * 0.012, ymax: 0.95 } })

function setup(layerPatch: (kind: string) => object = () => ({})) {
  let call = 0
  engine.detectObjects.mockImplementation(async () => [personAt(call++)])
  const base = applyLayoutPreset(createDefaultPreviewSettings(), 'business-introduction')
  const settings = { ...base, aspectRatio: '9:16' as const, width: 1080, height: 1920, fps: 30, durationInFrames: 180, layers: base.layers.map((l) => ({ ...l, visible: true, text: l.text || 'Sample', ...layerPatch(l.kind) })) }
  const updatePreviewLayer = vi.fn(), updatePreviewComposition = vi.fn()
  Object.assign(ctx, { previewSettings: settings, updatePreviewLayer, updatePreviewComposition })
  return { settings, updatePreviewLayer, updatePreviewComposition }
}

describe('SubjectTrackingPanel', () => {
  it('tracks through the on-device detector and shows coverage, confidence and where the subject was', async () => {
    setup()
    const el = mount(<SubjectTrackingPanel advanced />)
    click(el.querySelector('[data-testid="track-subject"]')); await flush()
    expect(engine.detectObjects).toHaveBeenCalledTimes(8)
    expect(el.querySelector('[data-testid="track-summary"]')!.textContent).toMatch(/Followed a person in 100% of 8 sampled frames/)
    expect(el.querySelector('[data-testid="track-confidence"]')!.textContent).toBe('High')
    expect(el.querySelectorAll('[data-testid="track-preview"] circle').length).toBeGreaterThanOrEqual(8)
    const scrub = el.querySelector('[data-testid="track-scrub"]') as HTMLInputElement
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(scrub, '3'); scrub.dispatchEvent(new Event('input', { bubbles: true })) })
    expect(seek).toHaveBeenCalledWith(90)
    expect(el.querySelector('[data-testid="track-scrub-state"]')!.textContent).toMatch(/found at \d+%/)
  })
  it('makes the crop follow the subject and can undo it', async () => {
    const { updatePreviewComposition } = setup()
    const el = mount(<SubjectTrackingPanel />)
    click(el.querySelector('[data-testid="track-subject"]')); await flush()
    click(el.querySelector('[data-testid="track-apply-crop"]'))
    const patch = updatePreviewComposition.mock.calls[0]![0]
    expect(patch.videoFocusTrack.length).toBeGreaterThan(1)
    expect(patch.videoFocusTrack.every((p: { x: number }) => p.x >= 0 && p.x <= 1)).toBe(true)
    expect(patch.videoFocusTrack[patch.videoFocusTrack.length - 1].x).toBeGreaterThan(patch.videoFocusTrack[0].x) // the person walked right
    click(el.querySelector('[data-testid="track-undo"]'))
    expect(updatePreviewComposition).toHaveBeenLastCalledWith({ videoFocus: undefined, videoFocusTrack: undefined })
  })
  it('says there is nothing to follow when the shape already shows the whole picture', async () => {
    const { settings } = setup()
    Object.assign(settings, { aspectRatio: '16:9', width: 1920, height: 1080 })
    const el = mount(<SubjectTrackingPanel />)
    click(el.querySelector('[data-testid="track-subject"]')); await flush()
    click(el.querySelector('[data-testid="track-apply-crop"]'))
    expect(el.querySelector('[data-testid="track-note"]')!.textContent).toMatch(/whole picture/)
  })
  it('moves free overlays with keyframes, leaves locked and hand-placed ones alone, and undo restores them', async () => {
    const { updatePreviewLayer, settings } = setup((kind) => (kind === 'logo' ? { locked: true } : kind === 'headline' ? { placementSource: 'manual' } : {}))
    const el = mount(<SubjectTrackingPanel advanced />)
    click(el.querySelector('[data-testid="track-subject"]')); await flush()
    click(el.querySelector('[data-testid="track-apply-avoid"]'))
    const touched = updatePreviewLayer.mock.calls.map((c) => settings.layers.find((l) => l.id === c[0])!.kind)
    expect(touched).toEqual(['businessName'])
    const note = el.querySelector('[data-testid="track-note"]')!.textContent!;
    expect(note).toMatch(/logo: left alone \(locked\)/)
    expect(note).toMatch(/headline: left alone \(you placed it by hand\)/)
    for (const c of updatePreviewLayer.mock.calls) { expect(c[1].keyframes.length).toBeGreaterThan(0); expect(c[1].keyframes.length).toBeLessThanOrEqual(24) }
    expect(updatePreviewLayer).toHaveBeenCalledTimes(1)
    updatePreviewLayer.mockClear()
    click(el.querySelector('[data-testid="track-undo"]'))
    expect(updatePreviewLayer).toHaveBeenCalledTimes(1)
    expect(updatePreviewLayer.mock.calls[0]![1]).toEqual({ keyframes: undefined })
  })
  it('includes a locked layer only after the customer approves it', async () => {
    const { updatePreviewLayer, settings } = setup((kind) => (kind === 'headline' ? { locked: true } : {}))
    const el = mount(<SubjectTrackingPanel advanced />)
    click(el.querySelector('[data-testid="track-subject"]')); await flush()
    const row = [...el.querySelectorAll('[data-testid="track-layer"]')].find((r) => r.getAttribute('data-eligibility') === 'locked')
    expect(row).toBeTruthy()
    click(row!.querySelector('[data-testid="track-approve"]'))
    click(el.querySelector('[data-testid="track-apply-avoid"]'))
    const lockedId = settings.layers.find((l) => l.kind === 'headline')!.id
    const note = el.querySelector('[data-testid="track-note"]')!.textContent!;
    expect(note).not.toMatch(/headline: left alone/)
    expect(updatePreviewLayer.mock.calls.map((c) => c[0])).toContain(lockedId)
    expect(updatePreviewLayer.mock.calls.find((c) => c[0] === lockedId)![1].keyframes.length).toBeGreaterThan(0)
  })
  it('reports when no subject is found and changes nothing', async () => {
    const { updatePreviewLayer, updatePreviewComposition } = setup()
    engine.detectObjects.mockResolvedValue([])
    const el = mount(<SubjectTrackingPanel />)
    click(el.querySelector('[data-testid="track-subject"]')); await flush()
    expect(el.querySelector('[data-testid="track-note"]')!.textContent).toMatch(/No clear person/)
    expect(el.querySelector('[data-testid="track-report"]')).toBeNull()
    expect(updatePreviewLayer).not.toHaveBeenCalled(); expect(updatePreviewComposition).not.toHaveBeenCalled()
  })
  it('asks before downloading the detector', async () => {
    setup()
    engine.isModelCached.mockResolvedValue(false)
    const el = mount(<SubjectTrackingPanel />)
    click(el.querySelector('[data-testid="track-subject"]')); await flush()
    expect(engine.detectObjects).not.toHaveBeenCalled()
    expect(el.querySelector('[data-testid="local-ai-notice"]')!.getAttribute('data-phase')).toBe('confirm')
    engine.isModelCached.mockResolvedValue(true)
  })
})
