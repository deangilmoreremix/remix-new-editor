// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { addImageLayer, applyLayoutPreset, createDefaultPreviewSettings } from '../../preview/presets'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
import { CutoutPicturesPanel } from '../CutoutPicturesPanel'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
afterEach(() => { document.body.innerHTML = '' })

const asset = (id: string, extra: Record<string, unknown> = {}) => ({ id, role: 'product_image', name: `pic-${id}`, url: `https://x/${id}.png`, isPrimary: false, createdAt: '', ...extra })
const add = vi.fn(() => true)
const remove = vi.fn()

function mount(products: unknown[], settings = applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase')) {
  ctx.assets = { logos: [], products }
  ctx.previewSettings = settings
  ctx.addImageLayer = add; ctx.removeImageLayer = remove; ctx.addedImageError = null
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el)
  act(() => { root.render(<CutoutPicturesPanel />) })
  return { el, rerender: () => act(() => { root.render(<CutoutPicturesPanel />) }) }
}

describe('CutoutPicturesPanel (Step 4)', () => {
  it('renders nothing when there are no pictures and none added', () => {
    expect(mount([]).el.querySelector('[data-testid="cutout-pictures-panel"]')).toBeNull()
  })
  it('points to the Asset finder when pictures exist but none has its background removed', () => {
    const { el } = mount([asset('a')])
    expect(el.querySelector('[data-testid="cutout-empty"]')!.textContent).toMatch(/Asset finder/)
    expect(el.querySelector('[data-testid="cutout-a"]')).toBeNull()
  })
  it('lists only background-removed pictures and adds one with its own url', () => {
    const { el } = mount([asset('a'), asset('c', { edited: true, hasTransparency: true, url: 'data:image/png;base64,CUT' })])
    expect(el.querySelector('[data-testid="cutout-a"]')).toBeNull()
    expect(el.querySelector('[data-testid="cutout-c"]')!.textContent).toMatch(/Cutout/)
    act(() => { (el.querySelector('[data-testid="add-cutout-c"]') as HTMLButtonElement).click() })
    expect(add).toHaveBeenCalledWith('data:image/png;base64,CUT')
  })
  it('shows each added picture with Remove and how to move it', () => {
    const base = applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase')
    const settings = (addImageLayer(base, 'data:image/png;base64,CUT') as { settings: typeof base }).settings
    const { el } = mount([asset('c', { hasTransparency: true })], settings)
    expect(el.querySelector('[data-testid="added-images"]')!.textContent).toMatch(/Drag one on the video to move it/)
    act(() => { (el.querySelector('[data-testid="remove-added-image-1"]') as HTMLButtonElement).click() })
    expect(remove).toHaveBeenCalledWith('image-1')
  })
  it('disables Add at the cap and shows the limit message', () => {
    let s = applyLayoutPreset(createDefaultPreviewSettings(), 'product-showcase')
    for (let i = 0; i < 6; i += 1) s = (addImageLayer(s, `data:image/png;base64,${i}`) as { settings: typeof s }).settings
    const { el, rerender } = mount([asset('c', { hasTransparency: true })], s)
    ctx.addedImageError = 'A video holds up to 6 added pictures. Remove one first.'
    rerender()
    expect((el.querySelector('[data-testid="add-cutout-c"]') as HTMLButtonElement).disabled).toBe(true)
    expect(el.querySelector('[data-testid="added-image-error"]')!.textContent).toMatch(/up to 6 added pictures/)
  })
})
