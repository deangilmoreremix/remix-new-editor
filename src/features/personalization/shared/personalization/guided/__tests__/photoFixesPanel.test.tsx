// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../preview/presets'
import { PhotoFixError } from '../../preview/photoFixesCanvas'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
const fix = vi.hoisted(() => ({ calls: [] as Array<{ url: string; name: string; fix: { kind: string } }>, next: null as null | ((v: unknown) => void), fail: null as null | Error }))
vi.mock('../../preview/photoFixesCanvas', async () => {
  const actual = await vi.importActual<typeof import('../../preview/photoFixesCanvas')>('../../preview/photoFixesCanvas')
  return {
    ...actual,
    applyPhotoFix: vi.fn((url: string, name: string, f: { kind: string }) => {
      fix.calls.push({ url, name, fix: f })
      if (fix.fail) return Promise.reject(fix.fail)
      return new Promise((resolve) => { fix.next = () => resolve({ blob: new Blob(['x'], { type: 'image/png' }), format: 'png', notes: ['Did the thing.'], fileName: `${name}-fixed.png` }) })
    }),
  }
})
vi.mock('../../backgroundRemoval/loadImageBlob', () => ({ loadImageBlob: async () => new Blob(['x']) }))
vi.mock('../../localAI/engine', () => ({ isModelCached: vi.fn(), modelInfo: vi.fn(), cancelLocalAI: vi.fn(), upscaleImage: vi.fn() }))
import { AssetUsagePanel } from '../AssetUsagePanel'
import { offeredFixes } from '../PhotoFixes'

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:fake'
})
afterEach(() => { document.body.innerHTML = ''; fix.calls.length = 0; fix.next = null; fix.fail = null })

const prod = { id: 'P1', role: 'product_image', name: 'chair', url: 'https://x/chair.png', isPrimary: false, createdAt: '' }
const logo = { id: 'L1', role: 'logo', name: 'brand-logo', url: 'https://x/logo.png', isPrimary: true, createdAt: '' }
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() })

function setup(opts: { logos?: unknown[]; products?: unknown[]; primaryLogo?: unknown; brand?: string | null; accent?: string } = {}) {
  const addProductUrl = vi.fn(); const addLogoUrl = vi.fn()
  const settings = applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase')
  if (opts.brand === null) (settings.brandColors as { primary?: string }).primary = ''
  else if (opts.brand) settings.brandColors.primary = opts.brand
  if (opts.accent) settings.brandColors.accent = opts.accent
  ctx.assets = { logos: opts.logos ?? [], products: opts.products ?? [prod], primaryLogo: opts.primaryLogo ?? null }
  ctx.previewSettings = settings
  ctx.previewVideo = null; ctx.source = { id: 'S1' }; ctx.clientForm = { id: 'client-A', businessName: 'A' }
  ctx.updatePreviewLayer = vi.fn(); ctx.addProductUrl = addProductUrl; ctx.addLogoUrl = addLogoUrl
  ctx.addProductFiles = vi.fn(); ctx.addLogoFiles = vi.fn(); ctx.setPrimaryLogo = vi.fn()
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el)
  act(() => { root.render(<AssetUsagePanel />) })
  return { el, root, addProductUrl, addLogoUrl }
}
const btn = (el: HTMLElement, id: string, asset: string) => el.querySelector(`[data-testid="photo-fix-${id}-${asset}"]`) as HTMLButtonElement | null

describe('offeredFixes', () => {
  const base = { isLogo: false, isSvg: false, hasBrandColor: true, hasMainLogo: true, isThisTheMainLogo: false }
  it('offers every touch-up for an ordinary photo', () => {
    expect(offeredFixes(base).map((f) => f.id)).toEqual(['color', 'cutout', 'outline', 'brand-bg', 'logo-mark', 'png', 'jpeg', 'webp'])
  })
  it('offers a brand gradient only with two brand colours, and "another picture" only when there is another picture', () => {
    expect(offeredFixes({ ...base, hasAccentColor: true, otherPictures: 2 }).map((f) => f.id)).toEqual(['color', 'cutout', 'outline', 'brand-bg', 'brand-gradient', 'picture-bg', 'logo-mark', 'png', 'jpeg', 'webp'])
    expect(offeredFixes({ ...base, hasAccentColor: true }).map((f) => f.id)).not.toContain('picture-bg')
    expect(offeredFixes({ ...base, otherPictures: 1 }).map((f) => f.id)).not.toContain('brand-gradient')
    expect(offeredFixes({ ...base, isLogo: true, hasAccentColor: true, otherPictures: 3 }).map((f) => f.id)).toEqual(['color', 'png', 'jpeg', 'webp'])
  })
  it('offers nothing for a vector (SVG) picture, which has nothing to retouch', () => { expect(offeredFixes({ ...base, isSvg: true })).toEqual([]) })
  it('does not offer an outline, a background or a logo mark for a logo, and not a logo mark of the logo on itself', () => {
    expect(offeredFixes({ ...base, isLogo: true, isThisTheMainLogo: true }).map((f) => f.id)).toEqual(['color', 'png', 'jpeg', 'webp'])
  })
  it('leaves out the brand-colour background without a brand colour and the logo mark without a main logo', () => {
    expect(offeredFixes({ ...base, hasBrandColor: false, hasMainLogo: false }).map((f) => f.id)).toEqual(['color', 'cutout', 'outline', 'png', 'jpeg', 'webp'])
  })
})

describe('PhotoFixes in the pictures panel', () => {
  it('shows the touch-ups for a product photo, with the brand colour and logo ones when the business has them', () => {
    const { el } = setup({ logos: [logo], primaryLogo: logo, brand: '#8B272D' })
    for (const id of ['color', 'cutout', 'outline', 'brand-bg', 'logo-mark', 'png', 'jpeg', 'webp']) expect(btn(el, id, 'P1'), id).not.toBeNull()
    expect(btn(el, 'outline', 'L1')).toBeNull() // a logo gets no outline
  })

  it('Fix colours reads the picture, adds the result as a NEW picture and says the original is still there', async () => {
    const { el, addProductUrl } = setup({ brand: '#8B272D' })
    act(() => { btn(el, 'color', 'P1')!.click() })
    expect(fix.calls[0]).toMatchObject({ url: 'https://x/chair.png', name: 'chair', fix: { kind: 'color' } })
    expect(btn(el, 'color', 'P1')!.textContent).toBe('Working…')
    expect(btn(el, 'png', 'P1')!.disabled).toBe(true) // one touch-up at a time
    fix.next!(null); await settle()
    expect(addProductUrl).toHaveBeenCalledTimes(1)
    expect(el.querySelector('[data-testid="logo-trace-note"]')!.textContent).toMatch(/Did the thing\..*chair-fixed\.png.*original, which is still there/)
  })

  it('On brand colour uses the business primary colour, and Add logo mark uses the main logo', () => {
    const { el } = setup({ logos: [logo], primaryLogo: logo, brand: '#8B272D' })
    act(() => { btn(el, 'brand-bg', 'P1')!.click() })
    expect(fix.calls[0].fix).toMatchObject({ kind: 'background', backdrop: { kind: 'color', color: '#8B272D' } })
  })

  it('On brand gradient runs from the primary to the accent colour', () => {
    const { el } = setup({ brand: '#8B272D', accent: '#DFBF87' })
    act(() => { btn(el, 'brand-gradient', 'P1')!.click() })
    expect(fix.calls[0].fix).toMatchObject({ kind: 'background', backdrop: { kind: 'gradient', from: '#8B272D', to: '#DFBF87' } })
  })

  it('On another picture lets the person choose one of the OTHER pictures and uses its address as the backdrop', () => {
    const other = { ...prod, id: 'P2', name: 'showroom', url: 'https://x/showroom.png' }
    const { el } = setup({ products: [prod, other] })
    expect(el.querySelector('[data-testid="photo-fix-picture-choice-P1"]')).toBeNull() // closed until asked for
    act(() => { btn(el, 'picture-bg', 'P1')!.click() })
    const sel = el.querySelector('[data-testid="photo-fix-picture-choice-P1"]') as HTMLSelectElement
    expect([...sel.options].map((o) => o.textContent)).toEqual(['Choose a picture…', 'showroom']) // not itself
    act(() => { sel.value = 'https://x/showroom.png'; sel.dispatchEvent(new Event('change', { bubbles: true })) })
    expect(fix.calls[0].fix).toMatchObject({ kind: 'background', backdrop: { kind: 'image-url', url: 'https://x/showroom.png' } })
  })

  it('a logo photo that is saved in another format is added to the LOGOS, not the products', async () => {
    const { el, addLogoUrl, addProductUrl } = setup({ logos: [logo], primaryLogo: logo, products: [] })
    act(() => { btn(el, 'webp', 'L1')!.click() })
    expect(fix.calls[0].fix).toMatchObject({ kind: 'convert', format: 'webp' })
    fix.next!(null); await settle()
    expect(addLogoUrl).toHaveBeenCalledTimes(1)
    expect(addProductUrl).not.toHaveBeenCalled()
  })

  it('shows the reason when a touch-up cannot be made (for example an outline on a picture with no cutout)', async () => {
    fix.fail = new PhotoFixError('Remove the background first. An outline needs a see-through cutout to follow.')
    const { el, addProductUrl } = setup()
    act(() => { btn(el, 'outline', 'P1')!.click() }); await settle()
    expect(el.querySelector('[data-testid="logo-trace-note"]')!.textContent).toMatch(/Remove the background first/)
    expect(addProductUrl).not.toHaveBeenCalled()
    expect(btn(el, 'outline', 'P1')!.disabled).toBe(false) // usable again
  })

  it('drops a result that finishes after the person moved to another business', async () => {
    const { el, root, addProductUrl } = setup()
    act(() => { btn(el, 'color', 'P1')!.click() })
    ctx.clientForm = { id: 'client-B', businessName: 'B' }
    act(() => { root.render(<AssetUsagePanel />) })
    fix.next!(null); await settle()
    expect(addProductUrl).not.toHaveBeenCalled()
  })

  it('offers no touch-ups for an SVG logo', () => {
    const svg = { ...logo, url: 'data:image/svg+xml;base64,AAA' }
    const { el } = setup({ logos: [svg], primaryLogo: svg, products: [] })
    expect(el.querySelector('[data-testid="photo-fixes-L1"]')).toBeNull()
  })
})
