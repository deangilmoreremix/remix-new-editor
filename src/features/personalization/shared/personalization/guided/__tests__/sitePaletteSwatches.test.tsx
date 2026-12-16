// @vitest-environment jsdom
/** Step 3 offers the website's own brand colours as one-click swatches. */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PREVIEW_LAYOUTS } from '../../preview/presets'
import { researchedPalette, MAX_SITE_PALETTE } from '../../researchHelpers'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
vi.mock('../PersonalizationTemplateBrowser', () => ({ PersonalizationTemplateBrowser: () => null }))
vi.mock('../LayoutThumbnails', () => ({ LayoutThumbnails: () => null }))
vi.mock('../AssetUsagePanel', () => ({ AssetUsagePanel: () => null }))

import { StepPersonalize } from '../StepPersonalize'

let root: Root | null = null
let container: HTMLDivElement | null = null

async function render(overrides: Record<string, unknown>) {
  Object.keys(ctx).forEach((k) => delete ctx[k])
  Object.assign(ctx, {
    clientForm: {},
    selectedBusiness: null,
    updateClientForm: vi.fn(),
    assets: { logos: [], products: [], primaryLogo: null },
    previewSettings: {
      layout: PREVIEW_LAYOUTS[0].id,
      layers: [],
      brandColors: { primary: '#29d3f2', accent: '#28c98b', text: '#ffffff', backgroundDim: 0 },
    },
    setPreviewLayout: vi.fn(),
    setRemotionDesign: vi.fn(),
    updatePreviewLayer: vi.fn(),
    updatePreviewBrandColors: vi.fn(),
    updatePreviewComposition: vi.fn(),
    ...overrides,
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => root!.render(<StepPersonalize />))
  return container
}

afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  root = null
  container = null
})

const research = (brandColors: unknown) => ({ businessResearch: { status: 'done', result: { brandColors } } })

describe('researchedPalette', () => {
  it('puts primary and accent first, de-duplicates, drops malformed values and caps the list', () => {
    expect(researchedPalette({ primary: '#E63946', accent: '#1d3557', palette: ['#e63946', 'red', '#2a9d8f', 'url(x)'] }))
      .toEqual(['#e63946', '#1d3557', '#2a9d8f'])
    const many = Array.from({ length: 10 }, (_, i) => `#0000${(i + 10).toString(16).padStart(2, '0')}`)
    expect(researchedPalette({ palette: many })).toHaveLength(MAX_SITE_PALETTE)
    expect(researchedPalette(null)).toEqual([])
    expect(researchedPalette({ palette: [] })).toEqual([])
  })
})

describe('Step 3 website colour swatches', () => {
  it('shows nothing when research found no colours', async () => {
    const none = await render({})
    expect(none.querySelector('[data-testid="pz-site-palette"]')).toBeNull()
    const empty = await render(research({ palette: [], sources: [] }))
    expect(empty.querySelector('[data-testid="pz-site-palette"]')).toBeNull()
  })

  it('applies a swatch to the primary colour by default', async () => {
    const view = await render(research({ primary: '#e63946', accent: '#1d3557', palette: ['#e63946', '#1d3557', '#2a9d8f'] }))
    const swatches = view.querySelectorAll('[data-testid^="pz-site-swatch-"]:not([data-testid^="pz-site-swatch-target-"])')
    expect(swatches).toHaveLength(3)
    await act(async () => (view.querySelector('[data-testid="pz-site-swatch-2a9d8f"]') as HTMLButtonElement).click())
    expect(ctx.updatePreviewBrandColors).toHaveBeenCalledWith({ primary: '#2a9d8f' })
  })

  it('applies a swatch to the accent or text colour when that target is picked', async () => {
    const view = await render(research({ primary: '#e63946', accent: '#1d3557' }))
    await act(async () => (view.querySelector('[data-testid="pz-site-swatch-target-accent"]') as HTMLButtonElement).click())
    await act(async () => (view.querySelector('[data-testid="pz-site-swatch-e63946"]') as HTMLButtonElement).click())
    expect(ctx.updatePreviewBrandColors).toHaveBeenLastCalledWith({ accent: '#e63946' })
    await act(async () => (view.querySelector('[data-testid="pz-site-swatch-target-text"]') as HTMLButtonElement).click())
    await act(async () => (view.querySelector('[data-testid="pz-site-swatch-1d3557"]') as HTMLButtonElement).click())
    expect(ctx.updatePreviewBrandColors).toHaveBeenLastCalledWith({ text: '#1d3557' })
  })
})
