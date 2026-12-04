// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { DEFAULT_CAPTION_STYLE, type CaptionSettings } from '../../preview/captions'

const engine = vi.hoisted(() => ({
  isModelCached: vi.fn(async () => true),
  modelInfo: vi.fn(async () => ({ key: 'translate', label: 'Translator', feature: '', sizeMB: 480, license: 'MIT' })),
  cancelLocalAI: vi.fn(),
  translateTexts: vi.fn(async (t: string[]) => t.map((x) => `ES:${x}`)),
}))
vi.mock('../../localAI/engine', () => engine)
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({}) }))
const nat = vi.hoisted(() => ({ translateOnDevice: vi.fn(async (): Promise<string | null> => null) }))
vi.mock('../../intelligence/localAvailability', async () => ({ ...(await vi.importActual<object>('../../intelligence/localAvailability')), ...nat }))
import { CaptionTranslateControls } from '../CaptionsPanel'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks() })
const mount = (node: React.JSX.Element) => { const el = document.createElement('div'); document.body.appendChild(el); act(() => { createRoot(el).render(node) }); return el }
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)) }) }
const click = (el: Element | null) => act(() => { (el as HTMLElement).click() })
const caps = (): CaptionSettings => ({ enabled: true, style: DEFAULT_CAPTION_STYLE, cues: [{ id: 'a', start: 0.5, end: 2, text: 'call us today' }, { id: 'b', start: 3, end: 5, text: 'we are open' }] })

describe('CaptionTranslateControls', () => {
  it('uses the on-device model after consent, keeps timing, and keeps the original', async () => {
    engine.isModelCached.mockResolvedValue(false)
    const set = vi.fn()
    const el = mount(<CaptionTranslateControls caps={caps()} set={set} />)
    click(el.querySelector('[data-testid="caption-translate-go"]')); await flush()
    expect(engine.translateTexts).not.toHaveBeenCalled()
    expect(el.querySelector('[data-testid="local-ai-notice"]')!.getAttribute('data-phase')).toBe('confirm')
    engine.isModelCached.mockResolvedValue(true)
    click(el.querySelector('[data-testid="local-ai-confirm"]')); await flush()
    expect(engine.translateTexts).toHaveBeenCalledWith(['call us today', 'we are open'], 'en', 'es', expect.anything())
    const out = set.mock.calls[0]![0] as CaptionSettings
    expect(out.cues.map((c) => [c.start, c.end, c.text])).toEqual([[0.5, 2, 'ES:call us today'], [3, 5, 'ES:we are open']])
    expect(out.variants!.original!.cues[0]!.text).toBe('call us today')
    expect(el.querySelector('[data-testid="caption-translate-note"]')!.textContent).toMatch(/original timing, and the original is kept/)
  })

  it('prefers the browser translator and never calls the model when it works', async () => {
    nat.translateOnDevice.mockImplementation(async (...a: unknown[]) => `NAT:${a[0] as string}`)
    const set = vi.fn()
    const el = mount(<CaptionTranslateControls caps={caps()} set={set} />)
    click(el.querySelector('[data-testid="caption-translate-go"]')); await flush()
    expect(engine.translateTexts).not.toHaveBeenCalled()
    expect((set.mock.calls[0]![0] as CaptionSettings).cues[1]!.text).toBe('NAT:we are open')
    nat.translateOnDevice.mockResolvedValue(null)
  })

  it('offers the stored versions and switches back to the original', () => {
    const translated = { ...caps(), language: 'es', cues: [{ id: 'a', start: 0.5, end: 2, text: 'hola' }], variants: { original: { cues: caps().cues }, es: { cues: [{ id: 'a', start: 0.5, end: 2, text: 'hola' }] } } } as CaptionSettings
    const set = vi.fn()
    const el = mount(<CaptionTranslateControls caps={translated} set={set} />)
    const chips = [...el.querySelectorAll('[data-testid="caption-version"]')]
    expect(chips.map((c) => c.textContent)).toEqual(['Original', 'Spanish'])
    click(chips[0]!)
    const back = set.mock.calls[0]![0] as CaptionSettings
    expect(back.language).toBeUndefined()
    expect(back.cues[0]!.text).toBe('call us today')
  })
})
