// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../preview/presets'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
vi.mock('../../localAI/engine', () => ({ isModelCached: vi.fn(async () => true), modelInfo: vi.fn(), cancelLocalAI: vi.fn(), grabFramePixels: vi.fn(), detectObjects: vi.fn(), translateTexts: vi.fn() }))
const seek = vi.hoisted(() => vi.fn())
vi.mock('../../preview/PreviewControls', () => ({ seekPreviewTo: seek }))
import { FreeContentPanel, TranscriptToolsPanel } from '../SmartTools'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks() })
const mount = (node: React.JSX.Element) => { const el = document.createElement('div'); document.body.appendChild(el); act(() => { createRoot(el).render(node) }); return el }
const click = (el: Element | null) => act(() => { (el as HTMLElement).click() })
const open = (el: HTMLElement) => click(el.querySelector('[data-testid="free-content-toggle"]'))

describe('keyword ideas and text fitting in the free content panel', () => {
  const setup = (layerPatch: object = {}, form: object = {}) => {
    const base = applyLayoutPreset(createDefaultPreviewSettings(), 'business-introduction')
    const layers = base.layers.map((l) => (l.kind === 'headline' ? { ...l, visible: true, text: 'Grand opening this Saturday with free coffee for everyone who visits', startFrame: 0, endFrame: 20, ...layerPatch } : l))
    const updatePreviewLayer = vi.fn(), setPreviewLayout = vi.fn()
    Object.assign(ctx, { previewSettings: { ...base, fps: 30, width: 1080, height: 1920, durationInFrames: 300, layers }, clientForm: { businessName: 'Sweet Wick', industry: 'Candles', brandDescription: 'Handmade candles and soaps. Candles, soaps and gift boxes in small batches.', ...form }, updatePreviewLayer, setPreviewLayout })
    return { updatePreviewLayer, setPreviewLayout, headline: layers.find((l) => l.kind === 'headline')! }
  }

  it('offers a tagline and a layout built from the customer’s own words, applied only on click', () => {
    const { setPreviewLayout } = setup()
    const onPick = vi.fn()
    const el = mount(<FreeContentPanel onPick={onPick} />); open(el)
    const tag = el.querySelector('[data-testid="idea-tagline"]') as HTMLElement
    expect(tag.textContent).toMatch(/Candles, Soaps/)
    expect(onPick).not.toHaveBeenCalled(); expect(setPreviewLayout).not.toHaveBeenCalled()
    click(tag); expect(onPick).toHaveBeenCalledWith('brandDescription', expect.stringMatching(/Candles/), 'tagline')
    const layout = el.querySelector('[data-testid="idea-layout"]') as HTMLElement
    expect(layout.title).toMatch(/Because you mention/)
    click(layout); expect(setPreviewLayout).toHaveBeenCalledWith('product-showcase')
  })

  it('fits text by changing its time or size, never its words', () => {
    const { updatePreviewLayer, headline } = setup()
    const el = mount(<FreeContentPanel onPick={vi.fn()} />); open(el)
    expect(el.querySelector('[data-testid="fc-warnings"]')!.textContent).toMatch(/needs about/)
    click(el.querySelector('[data-testid="fit-text"]'))
    expect(updatePreviewLayer).toHaveBeenCalled()
    for (const [id, patch] of updatePreviewLayer.mock.calls) { expect(id).toBe(headline.id); expect(patch).not.toHaveProperty('text') }
    expect(updatePreviewLayer.mock.calls.some(([, p]) => p.endFrame === undefined || p.endFrame > 20)).toBe(true)
    expect(el.querySelector('[data-testid="fit-note"]')!.textContent).toMatch(/The words themselves were not changed/)
  })

  it('leaves a locked layer alone', () => {
    const { updatePreviewLayer } = setup({ locked: true })
    const el = mount(<FreeContentPanel onPick={vi.fn()} />); open(el)
    click(el.querySelector('[data-testid="fit-text"]'))
    expect(updatePreviewLayer).not.toHaveBeenCalled()
    expect(el.querySelector('[data-testid="fit-note"]')!.textContent).toMatch(/Nothing could be adjusted without changing your words/)
  })

  it('judges by the chosen reading speed, and the button is off when everything already fits', () => {
    setup({ endFrame: undefined, text: 'Call us today' })
    const el = mount(<FreeContentPanel onPick={vi.fn()} />); open(el)
    expect((el.querySelector('[data-testid="fit-text"]') as HTMLButtonElement).disabled).toBe(true)
    expect(el.querySelector('[data-testid="reading-speed"]')).not.toBeNull()
  })
})

describe('suggested cuts from the transcript', () => {
  const w = (text: string, start: number, end: number) => ({ text, start, end })
  const setup = (cues: object[]) => { Object.assign(ctx, { previewSettings: { ...createDefaultPreviewSettings(), fps: 30, captions: { enabled: true, cues } } }) }

  it('lists filler words and long gaps from word timing, with Show and a copyable list', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    setup([{ id: 'a', start: 0, end: 5, text: 'So um we fix roofs', words: [w('So', 0, 0.3), w('um', 0.4, 0.7), w('we', 0.8, 1), w('fix', 1.1, 1.4), w('roofs', 3.6, 4)] }])
    const el = mount(<TranscriptToolsPanel />)
    const rows = [...el.querySelectorAll('[data-testid="transcript-cut"]')]
    expect(rows.map((r) => r.getAttribute('data-reason'))).toEqual(['filler', 'gap'])
    click(rows[0]!.querySelector('button')); expect(seek).toHaveBeenCalledWith(Math.round(0.36 * 30))
    click(el.querySelector('[data-testid="copy-cuts"]')); await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
    expect(writeText.mock.calls[0]![0]).toMatch(/1\. 0:00–0:00 {2}filler: um[\s\S]*2\. .* {2}gap: 2\.2 s pause/)
    expect(el.textContent).toMatch(/Nothing is cut here/)
  })

  it('says why there are no suggestions when the captions have no word timing', () => {
    setup([{ id: 'a', start: 0, end: 5, text: 'um so we fix roofs' }])
    const el = mount(<TranscriptToolsPanel />)
    expect(el.querySelector('[data-testid="cuts-untimed"]')!.textContent).toMatch(/no word timing, so no cuts are suggested rather than guessing/)
    expect(el.querySelector('[data-testid="transcript-cut"]')).toBeNull()
  })
})
