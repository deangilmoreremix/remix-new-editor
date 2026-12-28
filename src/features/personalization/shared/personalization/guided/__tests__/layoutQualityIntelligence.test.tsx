// @vitest-environment jsdom
/** The layout check joins in what the intelligence tools learned: text inside pictures (OCR) and where the subject goes over time. */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../preview/presets'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
vi.mock('../../localAI/engine', () => ({ isModelCached: vi.fn(async () => true), modelInfo: vi.fn(), cancelLocalAI: vi.fn(), grabFramePixels: vi.fn(), detectObjects: vi.fn() }))
vi.mock('../../preview/PreviewControls', () => ({ seekPreviewTo: vi.fn() }))
vi.mock('../../preview/placement', async () => ({
  ...(await vi.importActual<object>('../../preview/placement')),
  sampleFrames: vi.fn(async () => null), measureImageAspects: vi.fn(async () => ({})),
}))
import { useLayoutQuality } from '../useLayoutQuality'
import { setOcr, clearOcr } from '../../intelligence/ocrStore'
import { setTracking } from '../../intelligence/trackStore'
import { layerBoxMetrics } from '../overlayGeometry'
import { textRegionsInComposition } from '../../intelligence/textCollision'
import type { OcrLine } from '../../intelligence/ocrIntel'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { cleanup(); clearOcr(); setTracking(null); vi.clearAllMocks() })

const URL_ = 'https://x/sign.png'
const line = (text: string, box: { x: number; y: number; w: number; h: number }): OcrLine => ({ text, kind: 'text', needsConfirm: false, confidence: 90, box })

function setup(headlinePatch: object = {}, layout: 'product-showcase' | 'business-introduction' = 'product-showcase') {
  const base = applyLayoutPreset(createDefaultPreviewSettings(), layout)
  const layers = base.layers.map((l) => ({ ...l, visible: true, startFrame: 0, endFrame: undefined,
    ...(l.kind === 'productImage' ? { imageUrl: URL_, x: 0.5, y: 0.1, scale: 0.4 } : {}), ...(l.kind === 'headline' ? { scale: 0.045, ...headlinePatch } : {}) }))
  const settings = { ...base, aspectRatio: '16:9' as const, width: 1920, height: 1080, fps: 30, durationInFrames: 300, layers, protectedZones: [] }
  const updatePreviewLayer = vi.fn()
  Object.assign(ctx, { previewSettings: settings, source: null, setPreviewProtectedZones: vi.fn(), applyPreviewPlacements: vi.fn(), updatePreviewLayer })
  return { settings, updatePreviewLayer }
}
const hook = () => renderHook(() => useLayoutQuality({ videoUrl: 'blob:v', isImageSource: false, brand: { businessName: 'Acme', headline: 'Hi', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null } } as never))

describe('layout check + text found in pictures (OCR)', () => {
  it('flags an overlay that covers the picture’s own text, and its Fix moves it clear without touching a locked layer', () => {
    const { settings, updatePreviewLayer } = setup()
    const img = settings.layers.find((l) => l.kind === 'productImage')!
    const m = layerBoxMetrics(img, 1920, 1080, undefined)
    const entry = { size: { w: 900, h: 500 }, lines: [line('Large pizza $12.99', { x: 0.07, y: 0.4, w: 0.37, h: 0.07 })] }
    const region = textRegionsInComposition(entry, { x: m.leftPx / 1920, y: m.topPx / 1080, w: m.widthPx / 1920, h: m.heightPx / 1080 }, 'contain')[0]!.rect
    // park the headline centered over that line (the box height is the role's real line height now, so a marginal edge overlap no longer counts)
    const head = settings.layers.find((l) => l.kind === 'headline')!
    ;(settings.layers as { id: string; x: number; y: number }[]).forEach((l) => { if (l.id === head.id) { l.x = region.x + region.w / 2; l.y = region.y + region.h / 2 } })
    setOcr(URL_, entry)
    const { result } = hook()
    const issue = result.current.report.issues.find((i) => i.source === 'ocr' && i.layerId === head.id)!
    expect(issue).toBeTruthy(); expect(issue.message).toMatch(/covers text in the product image/)
    expect(result.current.report.status).not.toBe('ready')
    expect(result.current.canFixIssue(issue)).toBe(true)
    act(() => { expect(result.current.applyIssueFix(issue)).toBe(true) })
    const [id, patch] = updatePreviewLayer.mock.calls[0]!
    expect(id).toBe(head.id); expect(patch.placementSource).toBe('recommended')
    expect(patch.x !== head.x || patch.y !== head.y).toBe(true)
  })

  it('never offers to move a locked or hand-placed overlay', () => {
    const { settings } = setup({ locked: true })
    const img = settings.layers.find((l) => l.kind === 'productImage')!
    const m = layerBoxMetrics(img, 1920, 1080, undefined)
    const entry = { size: { w: 900, h: 500 }, lines: [line('Open daily', { x: 0.07, y: 0.4, w: 0.37, h: 0.07 })] }
    const region = textRegionsInComposition(entry, { x: m.leftPx / 1920, y: m.topPx / 1080, w: m.widthPx / 1920, h: m.heightPx / 1080 }, 'contain')[0]!.rect
    const head = settings.layers.find((l) => l.kind === 'headline')!
    ;(settings.layers as { id: string; x: number; y: number }[]).forEach((l) => { if (l.id === head.id) { l.x = region.x + region.w / 2; l.y = region.y + region.h / 2 } })
    setOcr(URL_, entry)
    const { result } = hook()
    const issue = result.current.report.issues.find((i) => i.source === 'ocr')!
    expect(issue).toBeTruthy()
    expect(result.current.canFixIssue(issue)).toBe(false)
    act(() => { expect(result.current.applyIssueFix(issue)).toBe(false) })
  })

  it('reports nothing about pictures that were never read', () => {
    setup()
    expect(hook().result.current.report.issues.filter((i) => i.source === 'ocr')).toEqual([])
  })
})

describe('layout check + the subject followed through the video', () => {
  const walker = () => ({
    url: 'blob:v', duration: 10, src: { w: 1920, h: 1080 }, label: 'person', priority: 'main' as const, smoothing: 0,
    frames: Array.from({ length: 20 }, (_, i) => ({ t: i * 0.5 + 0.25, rects: [{ rect: { x: 0.95 - (i * 0.5 / 10) * 0.9 - 0.1, y: 0.3, w: 0.2, h: 0.45 }, score: 0.9 }] })),
  })

  it('adds time-stamped issues, says the subject was verified, and Fix writes keyframes', () => {
    const { settings, updatePreviewLayer } = setup({}, 'business-introduction')
    // a business name sitting where the subject walks late in the clip
    const name = settings.layers.find((l) => l.kind === 'businessName')!
    setTracking(walker())
    const { result } = hook()
    const issues = result.current.report.issues.filter((i) => i.source === 'track' && i.layerId === name.id)
    expect(issues).toHaveLength(1)
    expect(issues[0]!.message).toMatch(/Business name covers the subject from \d+\.\d s to \d+\.\d s/)
    expect(result.current.report.analysis.subjectVerified).toBe(true)
    expect(result.current.report.notes.join(' ')).toMatch(/followed through 100% of the sampled frames/)
    expect(result.current.canFixIssue(issues[0]!)).toBe(true)
    act(() => { expect(result.current.applyIssueFix(issues[0]!)).toBe(true) })
    const [id, patch] = updatePreviewLayer.mock.calls[0]!
    expect(id).toBe(name.id); expect(patch.keyframes.length).toBeGreaterThan(1)
  })

  it('does not offer to replace keyframes the customer made themselves', () => {
    const { settings } = setup({}, 'business-introduction')
    const name = settings.layers.find((l) => l.kind === 'businessName')!
    ;(settings.layers as { id: string; keyframes?: unknown }[]).forEach((l) => { if (l.id === name.id) l.keyframes = [{ frame: 0, dx: 0.1, easing: 'linear' }] })
    setTracking(walker())
    const { result } = hook()
    const issue = result.current.report.issues.find((i) => i.source === 'track' && i.layerId === name.id)
    expect(issue).toBeTruthy()
    expect(result.current.canFixIssue(issue!)).toBe(false)
  })
})
