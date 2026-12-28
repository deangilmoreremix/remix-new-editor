// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { DEFAULT_CAPTION_STYLE, type CaptionSettings } from '../../preview/captions'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({}) }))
const tl = vi.hoisted(() => ({ translateLine: vi.fn(async (i: { text: string; confirmDownload?: (d: object) => Promise<boolean>; onStatus?: (s: object) => void }) => ({ text: `ES:${i.text}`, engine: 'fake' })) }))
vi.mock('../../../../../../lib/editor/agent/speechTranslate.js', () => tl)
import { CaptionTranslateControls } from '../CaptionsPanel'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks() })
const mount = (node: React.JSX.Element) => { const el = document.createElement('div'); document.body.appendChild(el); act(() => { createRoot(el).render(node) }); return el }
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)) }) }
const click = (el: Element | null) => act(() => { (el as HTMLElement).click() })
const caps = (): CaptionSettings => ({ enabled: true, style: DEFAULT_CAPTION_STYLE, cues: [{ id: 'a', start: 0.5, end: 2, text: 'call us today' }, { id: 'b', start: 3, end: 5, text: 'we are open' }] })

describe('CaptionTranslateControls', () => {
  it('translates line by line, keeps timing and the original, and shows the result', async () => {
    const set = vi.fn()
    const el = mount(<CaptionTranslateControls caps={caps()} set={set} />)
    click(el.querySelector('[data-testid="caption-translate-go"]')); await flush()
    expect(tl.translateLine).toHaveBeenCalledTimes(2)
    const out = set.mock.calls[0]![0] as CaptionSettings
    expect(out.cues.map((c) => [c.start, c.end, c.text])).toEqual([[0.5, 2, 'ES:call us today'], [3, 5, 'ES:we are open']])
    expect(out.variants!.original!.cues[0]!.text).toBe('call us today')
    expect(el.querySelector('[data-testid="caption-translate-note"]')!.textContent).toMatch(/original timing, and the original is kept/)
  })

  it('asks before a model download, and shows a failure instead of waiting for ever', async () => {
    tl.translateLine.mockImplementationOnce(async (i) => { if (!(await i.confirmDownload!({ sizeMB: 120, provider: 'opus-mt', label: 'OPUS-MT' }))) throw Object.assign(new Error('declined'), { name: 'AbortError' }); return { text: 'ES:x', engine: 'fake' } })
    const set = vi.fn()
    const el = mount(<CaptionTranslateControls caps={caps()} set={set} />)
    click(el.querySelector('[data-testid="caption-translate-go"]')); await flush()
    expect(el.querySelector('[data-testid="caption-translate-status"]')!.getAttribute('data-phase')).toBe('confirm')
    click(el.querySelector('[data-testid="caption-translate-decline"]')); await flush()
    expect(set).not.toHaveBeenCalled()
    tl.translateLine.mockRejectedValueOnce(new Error('Translation failed: boom'))
    click(el.querySelector('[data-testid="caption-translate-go"]')); await flush()
    expect(el.querySelector('[data-testid="caption-translate-error"]')!.textContent).toMatch(/boom/)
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
