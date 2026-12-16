// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createDefaultPreviewSettings } from '../../preview/presets'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
vi.mock('../../localAI/engine', () => ({ isModelCached: vi.fn(async () => true), modelInfo: vi.fn(), cancelLocalAI: vi.fn(), grabFramePixels: vi.fn(), detectObjects: vi.fn(), translateTexts: vi.fn() }))
const audio = vi.hoisted(() => ({ decodeMediaAudio: vi.fn() }))
vi.mock('../../intelligence/audioIntel', async () => ({ ...(await vi.importActual<object>('../../intelligence/audioIntel')), ...audio }))
const vad = vi.hoisted(() => ({ installSileroVad: vi.fn(), runSileroVad: vi.fn() }))
vi.mock('../../../../../../openchatcut/audio/silero-vad', () => vad)
const seek = vi.hoisted(() => vi.fn())
vi.mock('../../preview/PreviewControls', () => ({ seekPreviewTo: seek }))
import { SafeZoneControls, SilenceControls } from '../SmartTools'
import { SafeZoneOverlay } from '../SafeZoneOverlay'
import { __resetSafeZones, effectiveZone, resetMargins, selectPlatform, setMargins } from '../../intelligence/safeZoneStore'
import { PLATFORM_ZONES } from '../../intelligence/safeZones'
import { getVideoAnalysis, setVideoAnalysis, useVideoAnalysis, type VideoAnalysis } from '../../intelligence/analysisStore'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); __resetSafeZones(); setVideoAnalysis(null); try { localStorage.clear() } catch { /* none */ } })
const mount = (node: React.JSX.Element) => { const el = document.createElement('div'); document.body.appendChild(el); act(() => { createRoot(el).render(node) }); return el }
const flush = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)) }) }
const click = (el: Element | null) => act(() => { (el as HTMLElement).click() })
const setVal = (el: HTMLInputElement, v: string) => act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) })

describe('platform safe-zone guides', () => {
  it('draws the shaded app area on the stage only for the chosen platform and the matching video shape, labelled as an estimate', () => {
    expect(mount(<SafeZoneOverlay aspect="9:16" />).innerHTML).toBe('')
    act(() => selectPlatform('reels'))
    const el = mount(<SafeZoneOverlay aspect="9:16" />)
    expect(el.querySelector('[data-testid="safe-zone-overlay"]')!.getAttribute('data-platform')).toBe('reels')
    expect(el.textContent).toMatch(/Instagram Reels app area \(estimate\)/)
    expect(mount(<SafeZoneOverlay aspect="16:9" />).innerHTML).toBe('')   // Reels guides make no sense on a landscape video
  })

  it('lets Advanced change the margins, says they are no longer the platform estimate, and can go back', () => {
    Object.assign(ctx, { previewSettings: { ...createDefaultPreviewSettings(), aspectRatio: '9:16' } })
    act(() => selectPlatform('tiktok'))
    const el = mount(<SafeZoneControls advanced />)
    expect(el.querySelector('[data-testid="zone-note"]')!.textContent).toMatch(/Estimate/)
    setVal(el.querySelector('[data-testid="zone-margin-bottom"]') as HTMLInputElement, '30')
    expect(effectiveZone(PLATFORM_ZONES.find((z) => z.id === 'tiktok')!).bottom).toBeCloseTo(0.3)
    expect(el.querySelector('[data-testid="zone-note"]')!.textContent).toMatch(/You adjusted these margins/)
    click(el.querySelector('[data-testid="zone-reset"]'))
    expect(effectiveZone(PLATFORM_ZONES.find((z) => z.id === 'tiktok')!).adjusted).toBe(false)
  })

  it('offers only the platforms for this video shape, and toggles one off again', () => {
    Object.assign(ctx, { previewSettings: { ...createDefaultPreviewSettings(), aspectRatio: '1:1' } })
    const el = mount(<SafeZoneControls />)
    expect([...el.querySelectorAll('[data-testid="zone-chip"]')].map((c) => c.textContent)).toEqual(['Instagram / Facebook square', 'LinkedIn'])
    click(el.querySelector('[data-testid="zone-chip"]'))
    expect(el.querySelector('[data-testid="zone-note"]')).not.toBeNull()
    click(el.querySelector('[data-testid="zone-chip"]'))
    expect(el.querySelector('[data-testid="zone-note"]')).toBeNull()
  })

  it('keeps margins sane, remembers them, and carries on when storage is unavailable', () => {
    setMargins('reels', { top: 9, bottom: -2 })
    const z = effectiveZone(PLATFORM_ZONES.find((p) => p.id === 'reels')!)
    expect(z.top).toBe(0.45); expect(z.bottom).toBe(0)
    expect(JSON.parse(localStorage.getItem('smartvideo.safeZones.v1')!).overrides.reels.top).toBe(0.45)
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    expect(() => resetMargins('reels')).not.toThrow()
    spy.mockRestore()
  })
})

describe('SilenceControls', () => {
  const analysis = (): VideoAnalysis => {
    const envelope = new Float32Array(400)
    return { url: 'blob:v', width: 1280, height: 720, duration: 20, scenes: [], sharpness: 100, brightness: 120, audio: null, framesSampled: 8, silence: { envelope, windowMs: 50, speechProtected: false, regions: [{ id: 'a', startMs: 2000, endMs: 4000, source: 'auto' }, { id: 'b', startMs: 10000, endMs: 13000, source: 'auto' }] } }
  }
  // As in the app, the parent re-reads the shared analysis after every edit.
  const Live = ({ advanced }: { advanced: boolean }) => { const a = useVideoAnalysis('blob:v'); return a ? <SilenceControls analysis={a} advanced={advanced} url="blob:v" /> : null }
  const setup = (advanced: boolean) => { setVideoAnalysis(analysis()); Object.assign(ctx, { previewSettings: { ...createDefaultPreviewSettings(), fps: 30 } }); return mount(<Live advanced={advanced} />) }

  it('summarises the pauses and says nothing is cut', () => {
    const el = setup(false)
    expect(el.querySelector('[data-testid="silence-summary"]')!.textContent).toMatch(/2 pauses you could trim \(5 s\)\. Nothing is cut here/)
    click(el.querySelector('[data-testid="silence-show"]'))
    expect(seek).toHaveBeenCalledWith(60)
    expect(el.querySelector('[data-testid="silence-start"]')).toBeNull()   // editing is an Advanced feature
  })

  it('lets Advanced edit a pause, mark it "not a pause", and add one', () => {
    const el = setup(true)
    setVal(el.querySelector('[data-testid="silence-end"]') as HTMLInputElement, '5')
    expect(getVideoAnalysis()!.silence!.regions[0]).toMatchObject({ id: 'a', startMs: 2000, endMs: 5000, source: 'manual' })
    click(el.querySelector('[data-testid="silence-remove"]'))
    expect(getVideoAnalysis()!.silence!.regions.map((r) => r.id)).toEqual(['b'])
    click(el.querySelector('[data-testid="silence-add"]'))
    expect(getVideoAnalysis()!.silence!.regions).toHaveLength(2)
  })

  it('copies the list of pauses', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const el = setup(false)
    click(el.querySelector('[data-testid="silence-copy"]')); await flush()
    expect(writeText.mock.calls[0]![0]).toMatch(/Total saved: 5 s/)
  })

  it('asks before the speech check, and only ever removes pauses that overlap detected speech', async () => {
    audio.decodeMediaAudio.mockResolvedValue({ samples: new Float32Array(10), sampleRate: 16000 })
    vad.runSileroVad.mockResolvedValue({ speechSpans: [{ startMs: 10500, endMs: 11000, confidence: 0.9 }], confidence: 0.8 })
    const el = setup(true)
    click(el.querySelector('[data-testid="silence-vad"]'))
    expect(vad.runSileroVad).not.toHaveBeenCalled()
    expect(el.querySelector('[data-testid="silence-consent"]')!.textContent).toMatch(/about 2 MB.*huggingface\.co.*not uploaded/)
    click(el.querySelector('[data-testid="silence-consent-yes"]')); await flush()
    expect(vad.runSileroVad).toHaveBeenCalledWith(expect.any(Float32Array), 16000, 0.3, expect.anything())
    expect(getVideoAnalysis()!.silence!.regions.map((r) => r.id)).toEqual(['a'])    // 'b' had speech in it
    expect(el.querySelector('[data-testid="silence-note"]')!.textContent).toMatch(/1 pause removed because speech was heard there.*can miss quiet or noisy speech/)
    expect(el.querySelector('[data-testid="silence-vad"]')).toBeNull()               // already checked
  })

  it('reports a sound that could not be read instead of a made-up result', async () => {
    audio.decodeMediaAudio.mockResolvedValue(null)
    const el = setup(true)
    click(el.querySelector('[data-testid="silence-vad"]')); click(el.querySelector('[data-testid="silence-consent-yes"]')); await flush()
    expect(el.querySelector('[data-testid="smart-job-error"]')!.textContent).toMatch(/could not be read/)
    expect(getVideoAnalysis()!.silence!.regions).toHaveLength(2)
  })
})
