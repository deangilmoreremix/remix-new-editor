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
import { getExportPrefs, resetExportPrefs, setExportPrefs } from '../../exportPrefs'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
beforeEach(() => { localStorage.clear(); resetExportPrefs(); probe.value = { mp4: { ok: true, codec: 'h264', reason: null }, webm: { ok: true, codec: 'vp9', reason: null } } })
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks() })
const mount = async (node: React.JSX.Element) => { const el = document.createElement('div'); document.body.appendChild(el); await act(async () => { createRoot(el).render(node) }); return el }
const cleanupDom = () => { document.body.innerHTML = '' }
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
  it('offers codecs gated by the browser probe: HEVC is greyed out with the compatibility message, AV1 can be chosen and is stored', async () => {
    probe.value = {
      mp4: { ok: true, codec: 'h264', reason: null }, webm: { ok: true, codec: 'vp9', reason: null }, mkv: { ok: true, reason: null }, mov: { ok: true, reason: null },
      codecs: { h264: { ok: true, reason: null }, h265: { ok: false, reason: 'This browser cannot encode HEVC (H.265). Use H.264 (MP4) or AV1/VP9 instead.' }, vp9: { ok: true, reason: null }, vp8: { ok: true, reason: null }, av1: { ok: true, reason: null } },
    }
    const s = setup()
    const el = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
    const sel = q(el, 'export-codec') as unknown as HTMLSelectElement
    const hevc = Array.from(sel.options).find((o) => o.value === 'h265')!
    expect(hevc.disabled).toBe(true)
    expect(hevc.title).toMatch(/cannot encode HEVC/)
    expect(q(el, 'export-codec-unsupported')!.textContent).toMatch(/HEVC \(H\.265\)/)
    await act(async () => { sel.value = 'av1'; sel.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(getExportPrefs().codec).toBe('av1')
    expect(q(el, 'export-codec-note')!.textContent).toMatch(/MP4, WebM, MKV, MOV/)
    await click(q(el, 'export-format-mkv'))
    expect(getExportPrefs()).toMatchObject({ format: 'mkv', codec: 'av1' })
    // H.264 cannot go in WebM: choosing WebM drops the codec rather than failing at render time.
    await act(async () => { sel.value = 'h264'; sel.dispatchEvent(new Event('change', { bubbles: true })) })
    await click(q(el, 'export-format-webm'))
    expect(getExportPrefs().format).toBe('webm')
    expect(getExportPrefs().codec).toBeUndefined()
  })
  it('a stored HEVC choice this browser cannot encode shows the message instead of silently falling back', async () => {
    probe.value = { mp4: { ok: true, codec: 'h264', reason: null }, webm: { ok: true, codec: 'vp9', reason: null }, codecs: { h264: { ok: true, reason: null }, h265: { ok: false, reason: 'This browser cannot encode HEVC (H.265).' }, vp9: { ok: true, reason: null }, vp8: { ok: true, reason: null }, av1: { ok: true, reason: null } } }
    setExportPrefs({ codec: 'h265' })
    const s = setup()
    const el = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
    expect(q(el, 'export-codec-missing')!.textContent).toMatch(/cannot encode HEVC.*never swaps in another codec silently/)
  })
  it('an exact bitrate in kbps or Mbps is stored (kbps) beside the presets, can be cleared, and out-of-range values are flagged and not stored', async () => {
    const s = setup()
    const el = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
    const input = q(el, 'export-bitrate') as unknown as HTMLInputElement
    const unit = q(el, 'export-bitrate-unit') as unknown as HTMLSelectElement
    const type = async (v: string) => act(async () => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!; set.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await type('2500')
    expect(getExportPrefs().bitrateKbps).toBe(2500)
    expect((q(el, 'export-quality') as unknown as HTMLSelectElement).disabled).toBe(true)
    expect(q(el, 'export-bitrate-note')!.textContent).toMatch(/2\.5 Mbps.*MB for 5\.0 s/)
    await act(async () => { unit.value = 'mbps'; unit.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(getExportPrefs().bitrateKbps).toBeUndefined() // 2500 Mbps is out of range: flagged, not stored
    expect(q(el, 'export-bitrate-invalid')).not.toBeNull()
    await type('4')
    expect(getExportPrefs().bitrateKbps).toBe(4000)
    await type('0.01')
    expect(q(el, 'export-bitrate-invalid')).not.toBeNull()
    await type('4')
    await click(q(el, 'export-bitrate-clear'))
    expect(getExportPrefs().bitrateKbps).toBeUndefined()
  })
  it('transparent is offered for WebM/MKV with VP9, and for MP4 or H.264 the panel explains why not and offers transparent WebM', async () => {
    const s = setup()
    const el = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
    expect((q(el, 'export-transparent') as unknown as HTMLInputElement).disabled).toBe(false)
    await click(q(el, 'export-format-mp4'))
    expect((q(el, 'export-transparent') as unknown as HTMLInputElement).disabled).toBe(true)
    expect(q(el, 'export-transparent-note')!.textContent).toMatch(/H\.264 has no alpha channel/)
    await click(q(el, 'export-transparent-switch'))
    expect(getExportPrefs()).toMatchObject({ format: 'webm', transparent: true })
    expect(getExportPrefs().codec).toBeUndefined()
    await click(q(el, 'export-format-mkv'))
    expect((q(el, 'export-transparent') as unknown as HTMLInputElement).disabled).toBe(false)
  })
  it('Animated WebP is greyed out with the reason in a browser whose canvas cannot save WebP, and chosen once it can (final27)', async () => {
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    try {
      toDataURL.mockImplementation((type?: string) => (type === 'image/webp' ? 'data:image/png;base64,AAAA' : 'data:image/png;base64,AAAA')) // Safari: a PNG comes back
      const s = setup()
      const el = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
      expect(q(el, 'export-format-webp')!.disabled).toBe(true)
      expect(q(el, 'export-format-webp')!.title).toMatch(/cannot save WebP/)
      expect(q(el, 'export-format-gif')!.disabled).toBe(false) // GIF does not need it
      cleanupDom()
      toDataURL.mockImplementation((type?: string) => `data:${type ?? 'image/png'};base64,AAAA`) // Chrome: WebP comes back
      const el2 = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
      expect(q(el2, 'export-format-webp')!.disabled).toBe(false)
      await click(q(el2, 'export-format-webp'))
      expect(getExportPrefs().format).toBe('webp')
      expect(el2.textContent).toContain('Animated WebP: no sound')
    } finally { toDataURL.mockRestore() }
  })
  it('a stored Animated WebP choice in a browser that cannot encode it shows the clear message', async () => {
    const toDataURL = vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => 'data:image/png;base64,AAAA')
    try {
      setExportPrefs({ format: 'webp' })
      const s = setup()
      const el = await mount(<ExportSettingsPanel inputProps={s.inputProps} />)
      expect(q(el, 'export-format-missing')!.textContent).toMatch(/Animated GIF or MP4/)
    } finally { toDataURL.mockRestore() }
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
