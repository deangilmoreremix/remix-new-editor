// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createDefaultPreviewSettings } from '../../preview/presets'

const ctx: Record<string, unknown> = {}
const probe = vi.hoisted(() => ({ value: { mp4: { ok: true, codec: 'h264', reason: null }, webm: { ok: true, codec: 'vp9', reason: null } } as unknown }))
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
const quality = vi.hoisted(() => ({ value: {} as Record<string, unknown> }))
vi.mock('../useLayoutQuality', () => ({ useLayoutQuality: () => quality.value }))
vi.mock('../../webExport', () => ({ probeWebExportSupport: async () => probe.value, exportScaleForResolution: () => 1, cancelActiveExport: vi.fn() }))
vi.mock('../../preview/webStill', () => ({ captureCompositionFrame: vi.fn(async () => ({ ok: true, blob: new Blob(['x'], { type: 'image/png' }), width: 1280, height: 720, frame: 20 })) }))
import { AdvancedRenderPanel } from '../AdvancedRenderPanel'
import { ExportSettingsPanel } from '../ExportSettingsPanel'
import { getExportPrefs, resetExportPrefs } from '../../exportPrefs'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
beforeEach(() => { localStorage.clear(); resetExportPrefs(); probe.value = { mp4: { ok: true, codec: 'h264', reason: null }, webm: { ok: true, codec: 'vp9', reason: null } } })
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks() })
const mount = async (node: React.JSX.Element) => { const el = document.createElement('div'); document.body.appendChild(el); await act(async () => { createRoot(el).render(node) }); return el }
const click = (el: Element | null) => act(async () => { (el as HTMLElement).click() })
const q = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null

function setup(over: Record<string, unknown> = {}) {
  const settings = { ...createDefaultPreviewSettings(), width: 1920, height: 1080, fps: 30 }
  const createFinalVideo = vi.fn(async () => {}), cancelExport = vi.fn(), updatePreviewComposition = vi.fn()
  Object.assign(ctx, { previewSettings: settings, clientForm: {}, generation: { status: 'idle', progress: 0 }, result: null, createFinalVideo, cancelExport, updatePreviewComposition, previewApproved: false, ...over })
  quality.value = { report: { issues: [], status: 'ready', blocksExport: false, notes: [], analysis: {} }, rightsNeedConfirmation: false, profile: {}, applyAllSafe: vi.fn() }
  return { settings, createFinalVideo, cancelExport, updatePreviewComposition, inputProps: { settings, brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null }, videoUrl: null } as never }
}

describe('ExportSettingsPanel', () => {
  it('stores the size, format and quality choices and shows the resulting pixel size', async () => {
    const s = setup()
    const el = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
    expect(el.textContent).toContain('1920 × 1080')
    await click(q(el, 'export-res-720p'))
    expect(getExportPrefs().resolution).toBe('720p')
    expect(q(el, 'export-size-note')!.textContent).toContain('1280 × 720')
    await click(q(el, 'export-format-webm'))
    expect(getExportPrefs().format).toBe('webm')
    const sel = q(el, 'export-quality') as unknown as HTMLSelectElement
    await act(async () => { sel.value = 'low'; sel.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(getExportPrefs().quality).toBe('low')
  })
  it('frame rate is the project setting', async () => {
    const s = setup()
    const el = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
    await click(q(el, 'export-fps-60'))
    expect(s.updatePreviewComposition).toHaveBeenCalledWith({ fps: 60 })
  })
  it('disables a format the browser cannot encode and says why, naming the alternative', async () => {
    probe.value = { mp4: { ok: false, codec: null, reason: 'This browser cannot encode MP4 (H.264) here. WebM is available instead; for MP4 use a recent Chrome, Edge or Safari.' }, webm: { ok: true, codec: 'vp9', reason: null } }
    const s = setup()
    const el = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
    expect(q(el, 'export-format-mp4')!.disabled).toBe(true)
    expect(q(el, 'export-format-webm')!.disabled).toBe(false)
    expect(q(el, 'export-format-unsupported')!.textContent).toMatch(/WebM is available instead/)
  })
  it('says the browser cannot encode video when neither format works', async () => {
    probe.value = { mp4: { ok: false, codec: null, reason: 'This browser cannot encode video right now.' }, webm: { ok: false, codec: null, reason: 'This browser cannot encode video right now.' } }
    const el = await mount(<ExportSettingsPanel inputProps={setup().inputProps} />)
    expect(q(el, 'export-format-mp4')!.disabled && q(el, 'export-format-webm')!.disabled).toBe(true)
    expect(q(el, 'export-format-unsupported')!.textContent).toMatch(/cannot encode video/)
  })
  it('shows the browser compatibility message (WebGL missing) in the panel and disables both formats', async () => {
    const msg = 'Safari cannot export video in the page: WebGL on an OffscreenCanvas is not available here. The video is not rendered on a server instead.'
    probe.value = { mp4: { ok: false, codec: null, reason: msg }, webm: { ok: false, codec: null, reason: msg }, environment: { ok: false, message: msg, issues: ['webgl-unsupported'] } }
    const el = await mount(<ExportSettingsPanel inputProps={setup().inputProps} />)
    expect(q(el, 'export-format-mp4')!.disabled && q(el, 'export-format-webm')!.disabled).toBe(true)
    expect(q(el, 'export-format-unsupported')!.textContent).toMatch(/not rendered on a server instead/)
  })
  it('makes a still as PNG or JPEG with a thumbnail', async () => {
    const s = setup()
    ;(URL as unknown as { createObjectURL: () => string }).createObjectURL = () => 'blob:thumb'
    const el = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
    await click(q(el, 'export-still-make'))
    expect(q(el, 'export-still-thumb')!.textContent).toMatch(/1280 × 720 PNG/)
  })
})

describe('AdvancedRenderPanel', () => {
  it('one click approves and renders without AI through the shared branded-render path', async () => {
    const s = setup()
    const el = await mount(<AdvancedRenderPanel inputProps={s.inputProps} />)
    await click(q(el, 'adv-render-download'))
    expect(s.createFinalVideo).toHaveBeenCalledWith({ path: 'branded-render', approveNow: true })
  })
  it('shows progress and a working cancel while rendering, and never starts a second render', async () => {
    const s = setup({ generation: { status: 'processing', progress: 42, progressMessage: 'Rendering your branded video… 42%' } })
    const el = await mount(<AdvancedRenderPanel inputProps={s.inputProps} />)
    expect(q(el, 'adv-render-progress')!.textContent).toContain('42%')
    expect(q(el, 'adv-render-download')!.disabled).toBe(true)
    await click(q(el, 'adv-render-cancel'))
    expect(s.cancelExport).toHaveBeenCalled()
  })
  it('is blocked by a raw placeholder or a confirmed critical failure, and by unconfirmed clip rights', async () => {
    const s = setup()
    quality.value = { ...quality.value, report: { issues: [{ code: 'missing-media', severity: 'critical', message: 'Logo cannot load.' }], status: 'needs-adjustment', blocksExport: true, notes: [], analysis: {} } }
    let el = await mount(<AdvancedRenderPanel inputProps={s.inputProps} />)
    expect(q(el, 'adv-render-download')!.disabled).toBe(true)
    expect(q(el, 'adv-export-blocked')!.textContent).toContain('Logo cannot load.')
    document.body.innerHTML = ''
    setup()
    quality.value = { ...quality.value, rightsNeedConfirmation: true, profile: { rightsNote: 'Third-party clip.' } }
    el = await mount(<AdvancedRenderPanel inputProps={s.inputProps} />)
    expect(q(el, 'adv-render-download')!.disabled).toBe(true)
    await click(el.querySelector('[data-testid="adv-rights-confirm"] input'))
    expect(q(el, 'adv-render-download')!.disabled).toBe(false)
  })
  it('shows a render error in place, and lets the person try again', async () => {
    const s = setup({ generation: { status: 'error', progress: 0, errorMessage: 'This browser cannot encode WebM (VP9).', source: 'branded-render' } })
    const el = await mount(<AdvancedRenderPanel inputProps={s.inputProps} />)
    expect(q(el, 'adv-render-error')!.textContent).toContain('cannot encode WebM')
    expect(q(el, 'adv-render-download')!.disabled).toBe(false)
  })
})
