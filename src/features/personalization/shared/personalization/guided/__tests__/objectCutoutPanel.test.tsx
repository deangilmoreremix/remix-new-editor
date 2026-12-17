// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../preview/presets'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
const seg = vi.hoisted(() => ({ calls: [] as Array<{ frame: { width: number; height: number }; prompt: { points?: number[][]; labels?: number[] } }>, mask: null as null | { alpha: Uint8Array; width: number; height: number; score: number; bbox: null }, fail: null as null | Error, cached: true }))
vi.mock('../../localAI/engine', () => ({
  isModelCached: vi.fn(async () => seg.cached), modelInfo: vi.fn(async () => ({ key: 'sam', label: 'Object cut-out (SlimSAM)', feature: 'Click an object to cut it out', sizeMB: 15, license: 'Apache-2.0' })),
  cancelLocalAI: vi.fn(), upscaleImage: vi.fn(),
  segmentObject: vi.fn(async (frame: { width: number; height: number }, prompt: { points?: number[][]; labels?: number[] }) => { seg.calls.push({ frame, prompt }); if (seg.fail) throw seg.fail; return seg.mask }),
}))
// Real picture reading needs a browser; the panel's own logic is what is under test.
vi.mock('../../preview/photoFixesCanvas', async () => {
  const actual = await vi.importActual<typeof import('../../preview/photoFixesCanvas')>('../../preview/photoFixesCanvas')
  const px = { data: new Uint8ClampedArray(40 * 30 * 4).fill(255), width: 40, height: 30 }
  return { ...actual, readPixels: vi.fn(async () => px), encodePixels: vi.fn(async () => new Blob(['png'], { type: 'image/png' })), applyPhotoFix: vi.fn() }
})
import { AssetUsagePanel } from '../AssetUsagePanel'
import { cutoutFileName } from '../ObjectCutout'

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:fake'
  // jsdom lays nothing out: the picture is "200 x 100" on screen, at the page's origin.
  HTMLElement.prototype.getBoundingClientRect = function () { return { left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, x: 0, y: 0, toJSON: () => ({}) } as DOMRect }
})
afterEach(() => { document.body.innerHTML = ''; seg.calls.length = 0; seg.fail = null; seg.cached = true; seg.mask = null })

const prod = { id: 'P1', role: 'product_image', name: 'chair', url: 'https://x/chair.png', isPrimary: false, createdAt: '' }
const maskAt = (x0: number, y0: number, x1: number, y1: number) => { const alpha = new Uint8Array(40 * 30); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) alpha[y * 40 + x] = 255; return { alpha, width: 40, height: 30, score: 0.9, bbox: null } }
const settle = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve() })

function setup(opts: { clientId?: string } = {}) {
  const addProductUrl = vi.fn()
  ctx.assets = { logos: [], products: [prod], primaryLogo: null }
  ctx.previewSettings = applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase')
  ctx.previewVideo = null; ctx.source = { id: 'S1' }; ctx.clientForm = { id: opts.clientId ?? 'client-A', businessName: 'A' }
  ctx.updatePreviewLayer = vi.fn(); ctx.addProductUrl = addProductUrl; ctx.addLogoUrl = vi.fn(); ctx.addProductFiles = vi.fn(); ctx.addLogoFiles = vi.fn(); ctx.setPrimaryLogo = vi.fn()
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el)
  act(() => { root.render(<AssetUsagePanel />) })
  return { el, root, addProductUrl }
}
const q = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
const open = (el: HTMLElement) => act(() => { q(el, 'photo-fix-cutout-P1')!.click() })
const clickImage = (el: HTMLElement, x: number, y: number) => act(() => { q(el, 'object-cutout-image')!.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y })) })
const note = (el: HTMLElement) => q(el, 'logo-trace-note')?.textContent ?? ''

describe('cutoutFileName', () => {
  it('adds the cutout tag once and always makes a PNG', () => {
    expect(cutoutFileName('chair.jpg')).toBe('chair-cutout.png')
    expect(cutoutFileName('chair-cutout.png')).toBe('chair-cutout.png')
    expect(cutoutFileName('')).toBe('image-cutout.png')
  })
})

describe('Cut out an object', () => {
  it('opens on the button, shows where each click landed (green keeps, red leaves out), and Undo / Clear take them back', () => {
    const { el } = setup()
    expect(q(el, 'object-cutout')).toBeNull()
    open(el)
    expect(q(el, 'object-cutout')).not.toBeNull()
    expect((q(el, 'object-cutout-run') as HTMLButtonElement).disabled).toBe(true) // nothing clicked yet
    clickImage(el, 100, 50)
    expect(q(el, 'object-cutout-point-0')!.getAttribute('data-include')).toBe('yes')
    act(() => { q(el, 'object-cutout-exclude')!.click() })
    clickImage(el, 20, 20)
    expect(q(el, 'object-cutout-point-1')!.getAttribute('data-include')).toBe('no')
    act(() => { q(el, 'object-cutout-undo')!.click() })
    expect(q(el, 'object-cutout-point-1')).toBeNull()
    act(() => { q(el, 'object-cutout-clear')!.click() })
    expect(q(el, 'object-cutout-point-0')).toBeNull()
  })

  it('sends the clicks in the picture\'s own pixels with their labels, then adds the cut-out as a NEW picture and says the original is kept', async () => {
    seg.mask = maskAt(10, 8, 30, 22)
    const { el, addProductUrl } = setup()
    open(el)
    clickImage(el, 100, 50) // the middle of the picture: (20, 15) of 40 x 30
    act(() => { q(el, 'object-cutout-exclude')!.click() })
    clickImage(el, 0, 0)
    act(() => { q(el, 'object-cutout-run')!.click() }); await settle()
    expect(seg.calls).toHaveLength(1)
    expect(seg.calls[0].prompt.points).toEqual([[20, 15], [0, 0]])
    expect(seg.calls[0].prompt.labels).toEqual([1, 0])
    expect(addProductUrl).toHaveBeenCalledTimes(1)
    expect(note(el)).toMatch(/Cut out the object\..*chair-cutout\.png.*original, which is still there/)
    expect(q(el, 'object-cutout')).toBeNull() // closed after a successful cut-out
  })

  it('says so, and adds nothing, when the click selected nothing', async () => {
    seg.mask = maskAt(0, 0, 0, 0)
    const { el, addProductUrl } = setup()
    open(el); clickImage(el, 100, 50)
    act(() => { q(el, 'object-cutout-run')!.click() }); await settle()
    expect(note(el)).toMatch(/Nothing was selected there/)
    expect(addProductUrl).not.toHaveBeenCalled()
    expect(q(el, 'object-cutout')).not.toBeNull() // stays open to try again
  })

  it('will not run on "Leave out" clicks alone', async () => {
    const { el, addProductUrl } = setup()
    open(el)
    act(() => { q(el, 'object-cutout-exclude')!.click() }); clickImage(el, 100, 50)
    act(() => { q(el, 'object-cutout-run')!.click() }); await settle()
    expect(seg.calls).toHaveLength(0)
    expect(note(el)).toMatch(/Click the object you want first/)
    expect(addProductUrl).not.toHaveBeenCalled()
  })

  it('asks before the one-time model download and downloads nothing until the person agrees', async () => {
    seg.cached = false; seg.mask = maskAt(10, 8, 30, 22)
    const { el, addProductUrl } = setup()
    open(el); clickImage(el, 100, 50)
    act(() => { q(el, 'object-cutout-run')!.click() }); await settle()
    expect(seg.calls).toHaveLength(0)
    expect(el.textContent).toMatch(/Object cut-out \(SlimSAM\)/)
    expect(addProductUrl).not.toHaveBeenCalled()
  })

  it('shows the model\'s error in the notice instead of adding anything', async () => {
    seg.fail = new Error('The model could not start on this device.')
    const { el, addProductUrl } = setup()
    open(el); clickImage(el, 100, 50)
    act(() => { q(el, 'object-cutout-run')!.click() }); await settle()
    expect(el.textContent).toMatch(/could not start on this device/)
    expect(addProductUrl).not.toHaveBeenCalled()
  })

  it('drops a cut-out that finishes after the person moved to another business', async () => {
    seg.mask = maskAt(10, 8, 30, 22)
    const { el, root, addProductUrl } = setup()
    open(el); clickImage(el, 100, 50)
    act(() => { q(el, 'object-cutout-run')!.click() })
    ctx.clientForm = { id: 'client-B', businessName: 'B' }
    act(() => { root.render(<AssetUsagePanel />) }); await settle()
    expect(addProductUrl).not.toHaveBeenCalled()
  })

  it('is not offered for a logo', () => {
    const logo = { id: 'L1', role: 'logo', name: 'logo', url: 'https://x/logo.png', isPrimary: true, createdAt: '' }
    ctx.assets = { logos: [logo], products: [], primaryLogo: logo }
    ctx.previewSettings = applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase')
    ctx.clientForm = { id: 'c', businessName: 'A' }; ctx.source = { id: 'S' }
    const el = document.createElement('div'); document.body.appendChild(el)
    act(() => { createRoot(el).render(<AssetUsagePanel />) })
    expect(q(el, 'photo-fix-cutout-L1')).toBeNull()
  })
})
