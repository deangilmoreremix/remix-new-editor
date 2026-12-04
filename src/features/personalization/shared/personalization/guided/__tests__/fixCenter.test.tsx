// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../preview/presets'
import type { AssetReport } from '../../intelligence/imageIntel'
import { duplicateIdsToHide, audioFix, emptyProductAssignment, groupIssues, restorePatch } from '../../intelligence/fixPlan'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
vi.mock('../useLayoutQuality', () => ({ useLayoutQuality: () => ({}) }))
import { FixCenter } from '../FixCenter'
import { setAssetReport } from '../../intelligence/assetReportStore'
import { setVideoAnalysis } from '../../intelligence/analysisStore'
import { setTracking } from '../../intelligence/trackStore'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); setAssetReport(null); setVideoAnalysis(null); setTracking(null) })
const mount = (node: React.JSX.Element) => { const el = document.createElement('div'); document.body.appendChild(el); act(() => { createRoot(el).render(node) }); return el }
const click = (el: Element | null) => act(() => { (el as HTMLElement).click() })

const inputProps = { videoUrl: 'blob:v', isImageSource: false } as never
const issue = (over: object) => ({ code: 'overlay-collision', severity: 'adjust', fixable: false, message: 'x', ...over })

function setup(opts: { issues?: object[]; canFix?: (i: never) => boolean; patch?: object } = {}) {
  const base = applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase')
  const settings = { ...base, aspectRatio: '9:16' as const, width: 1080, height: 1920, fps: 30, durationInFrames: 300, videoVolume: 1, ...opts.patch }
  const updatePreviewLayer = vi.fn(), updatePreviewComposition = vi.fn(), setDiscoveredAssets = vi.fn()
  Object.assign(ctx, { previewSettings: settings, updatePreviewLayer, updatePreviewComposition, setDiscoveredAssets, discoveredAssets: [{ id: 'a', rejected: false }, { id: 'b', rejected: false }] })
  const quality = {
    report: { issues: opts.issues ?? [], status: 'ready', blocksExport: false, notes: [], analysis: {} },
    canFixIssue: vi.fn(opts.canFix ?? (() => true)), applyIssueFix: vi.fn(() => true), applyRecommended: vi.fn(() => 1), show: vi.fn(),
  }
  const el = mount(<FixCenter inputProps={inputProps} quality={quality as never} />)
  return { el, quality, settings, updatePreviewLayer, updatePreviewComposition, setDiscoveredAssets }
}
const row = (el: HTMLElement, id: string) => el.querySelector(`[data-fix="${id}"]`) as HTMLElement

const report = (over: Partial<AssetReport> = {}): AssetReport => ({
  items: [
    { id: 'a', url: 'https://x/a.png', width: 1200, height: 1200, role: 'product', score: 90, flags: [], palette: [] },
    { id: 'b', url: 'https://x/b.png', width: 300, height: 300, role: 'product', score: 40, flags: [], palette: [], duplicateOf: 'a' },
  ],
  duplicateGroups: [['a', 'b']], suggestedPalette: {}, bestByRole: { product: 'a' }, summary: { analyzed: 2, duplicates: 1, blurry: 0, lowRes: 0 }, ...over,
})

describe('fix planning helpers', () => {
  it('groups issues and never calls a missing check "fine"', () => {
    const g = groupIssues([issue({ code: 'off-frame' }), issue({ code: 'low-contrast' }), issue({ code: 'rights-unverified' })] as never)
    expect([g.placement.length, g.readability.length, g.other.length]).toEqual([1, 1, 1])
    expect(audioFix(null, 1)).toBeNull()
    expect(audioFix({ lufs: -14, peakDb: 0, silent: false, clipped: false }, 1)).toBeNull()
  })
  it('only ever lowers the volume to stop clipping, and restores layers field by field', () => {
    const f = audioFix({ lufs: -10, peakDb: 0, silent: false, clipped: true }, 0.8)!
    expect(f.volume).toBeLessThan(0.8); expect(f.volume).toBeGreaterThan(0.2)
    const before = { id: 'l', x: 0.1, y: 0.2 } as never, now = { id: 'l', x: 0.5, y: 0.2, keyframes: [{ frame: 0 }] } as never
    expect(restorePatch(before, now)).toEqual({ x: 0.1, keyframes: undefined })
  })
  it('hides only duplicates, and only fills an empty free product slot', () => {
    expect(duplicateIdsToHide(report())).toEqual(['b']); expect(duplicateIdsToHide(null)).toEqual([])
    const s = applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase')
    const empty = { layers: s.layers.map((l) => (l.kind === 'productImage' ? { ...l, imageUrl: undefined } : l)) }
    expect(emptyProductAssignment(report(), empty)!.url).toBe('https://x/a.png')
    expect(emptyProductAssignment(report(), { layers: empty.layers.map((l) => (l.kind === 'productImage' ? { ...l, imageUrl: 'mine' } : l)) })).toBeNull()
    expect(emptyProductAssignment(report(), { layers: empty.layers.map((l) => (l.kind === 'productImage' ? { ...l, locked: true } : l)) })).toBeNull()
  })
})

describe('FixCenter', () => {
  it('says "not checked" for fixes whose data was never gathered, instead of claiming all is well', () => {
    const { el } = setup()
    for (const id of ['cropping', 'audio', 'assets']) expect(row(el, id).getAttribute('data-pending')).toBe('unchecked')
    expect(row(el, 'placement').getAttribute('data-pending')).toBe('0')
    expect(el.querySelector('[data-testid="fix-summary"]')!.textContent).toMatch(/Nothing to fix · 3 not checked/)
    expect((el.querySelector('[data-testid="fix-all"]') as HTMLButtonElement).disabled).toBe(true)
  })

  it('fixes placement: subject/OCR issues through their own fix, static ones through the recommended placement, once per layer', () => {
    const { el, quality } = setup({ issues: [issue({ code: 'text-over-subject', layerId: 'L1', source: 'track' }), issue({ code: 'off-frame', layerId: 'L2', fixable: true }), issue({ code: 'off-frame', layerId: 'L1', fixable: true })] })
    expect(row(el, 'placement').getAttribute('data-pending')).toBe('3')
    click(el.querySelector('[data-testid="fix-placement"]'))
    expect(quality.applyIssueFix).toHaveBeenCalledTimes(1)
    expect(quality.applyRecommended.mock.calls.map((c) => c[0])).toEqual(['L2'])   // L1 was already handled
    expect(el.querySelector('[data-testid="fix-note"]')!.textContent).toMatch(/moved 2 overlays clear/)
  })

  it('leaves placement problems it cannot fix safely and says so', () => {
    const { el, quality } = setup({ issues: [issue({ code: 'text-over-subject', layerId: 'L1', source: 'track' })], canFix: () => false })
    expect(row(el, 'placement').getAttribute('data-pending')).toBe('0')
    expect(row(el, 'placement').textContent).toMatch(/locked or placed by hand/)
    expect((el.querySelector('[data-testid="fix-placement"]') as HTMLButtonElement).disabled).toBe(true)
    expect(quality.applyIssueFix).not.toHaveBeenCalled()
  })

  it('fixes readability only for issues with a safe fix', () => {
    const { el, quality } = setup({ issues: [issue({ code: 'reading-speed', layerId: 'L1' }), issue({ code: 'low-contrast', layerId: 'L2' })], canFix: (i: never) => (i as { layerId: string }).layerId === 'L1' })
    click(el.querySelector('[data-testid="fix-readability"]'))
    expect(quality.applyIssueFix).toHaveBeenCalledTimes(1)
  })

  it('lowers the volume only when the sound clips, and undo restores it', () => {
    setVideoAnalysis({ url: 'blob:v', width: 1920, height: 1080, duration: 5, scenes: [], sharpness: 100, brightness: 120, framesSampled: 8, audio: { durationSec: 5, peakDb: 0, rmsDb: -10, lufs: -10, clippedSamples: 40, clipped: true, nearClipping: false, silent: false, silences: [] } })
    const { el, updatePreviewComposition } = setup()
    click(el.querySelector('[data-testid="fix-audio"]'))
    expect(updatePreviewComposition.mock.calls[0]![0].videoVolume).toBeLessThan(1)
    click(el.querySelector('[data-testid="fix-undo"]'))
    expect(updatePreviewComposition).toHaveBeenLastCalledWith(expect.objectContaining({ videoVolume: 1 }))
  })

  it('hides duplicates and fills the empty product slot, and undo brings the duplicates back', () => {
    setAssetReport(report())
    const { el, setDiscoveredAssets, updatePreviewLayer, settings } = setup({ patch: { layers: applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase').layers.map((l) => (l.kind === 'productImage' ? { ...l, imageUrl: undefined } : l)) } })
    click(el.querySelector('[data-testid="fix-assets"]'))
    expect(setDiscoveredAssets.mock.calls[0]![0]).toEqual([{ id: 'a', rejected: false }, { id: 'b', rejected: true }])
    const pid = settings.layers.find((l) => l.kind === 'productImage')!.id
    expect(updatePreviewLayer).toHaveBeenCalledWith(pid, { imageUrl: 'https://x/a.png', visible: true })
    click(el.querySelector('[data-testid="fix-undo"]'))
    expect(setDiscoveredAssets.mock.calls.at(-1)![0].find((a: { id: string }) => a.id === 'b').rejected).toBe(false)
  })

  it('review all lists every issue with a Show button and reports checks that did not run', () => {
    const { el, quality } = setup({ issues: [issue({ code: 'off-frame', layerId: 'L1', message: 'Logo runs past the edge.' })] })
    click(el.querySelector('[data-testid="review-all"]'))
    expect(el.querySelector('[data-testid="review-list"]')!.textContent).toMatch(/Logo runs past the edge\./)
    expect(el.querySelector('[data-testid="review-list"]')!.textContent).toMatch(/3 checks have not been run/)
    click(el.querySelector('[data-testid="review-issue"] button'))
    expect(quality.show).toHaveBeenCalledWith('L1', undefined)
  })

  it('"Fix all" runs every safe fix once, with a single undo that restores layers exactly', () => {
    setAssetReport(report())
    const { el, quality, updatePreviewLayer, settings } = setup({ issues: [issue({ code: 'off-frame', layerId: 'LX', fixable: true })] })
    click(el.querySelector('[data-testid="fix-all"]'))
    expect(quality.applyRecommended).toHaveBeenCalledWith('LX')
    expect(el.querySelector('[data-testid="fix-note"]')!.textContent).toMatch(/left alone/)
    updatePreviewLayer.mockClear()
    click(el.querySelector('[data-testid="fix-undo"]'))
    // the layers did not actually change in this mock, so nothing needs restoring
    expect(updatePreviewLayer).not.toHaveBeenCalled()
    expect(el.querySelector('[data-testid="fix-note"]')!.textContent).toMatch(/back as it was/)
    void settings
  })
})
