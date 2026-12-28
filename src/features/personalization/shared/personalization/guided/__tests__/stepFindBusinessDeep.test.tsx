// @vitest-environment jsdom
/**
 * Simple Mode step 1 gets the same Deep / Complete discovery controls as Advanced Editing: depth choice, cancel with pages
 * scanned, the profile review panel and the suggestions panel. Anonymous visitors keep the restricted demo (no controls).
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))

import { StepFindBusiness } from '../StepFindBusiness'

let root: Root | null = null
let container: HTMLDivElement | null = null

async function render(overrides: Record<string, unknown> = {}) {
  for (const k of Object.keys(ctx)) delete ctx[k]
  Object.assign(ctx, {
    previewSettings: { aspectRatio: '16:9', layers: [], showEndCard: false, audioTracks: [] },
    clientForm: { businessName: "Joe's Pizza", website: 'https://joes-pizza.example' },
    access: 'authenticated',
    discoveredAssets: [],
    discoveryStatus: 'idle',
    discoveryError: null,
    toggleDiscoveredAssetSelection: vi.fn(),
    importDiscoveredAssets: vi.fn(),
    saveClient: vi.fn(),
    setViewMode: vi.fn(),
    contactSources: {},
    discoveryDepth: 'quick',
    setDiscoveryDepth: vi.fn(),
    applyProfileFact: vi.fn(),
    cancelDiscovery: vi.fn(),
    ...overrides,
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => { root!.render(<StepFindBusiness />) })
  return container
}

afterEach(() => {
  act(() => root?.unmount())
  container?.remove()
  root = null
  container = null
})

const profile = { offers: [{ text: '10% off', source_url: 'https://joes-pizza.example/offers' }] }

describe('StepFindBusiness: deep discovery in Simple Mode', () => {
  it('lets a signed-in user pick Deep and choose it through the shared provider setter', async () => {
    const setDiscoveryDepth = vi.fn()
    const view = await render({ setDiscoveryDepth })
    const group = view.querySelector('[data-testid="discovery-depth"]')
    expect(group).not.toBeNull()
    const deep = Array.from(group!.querySelectorAll('button')).find((b) => b.textContent === 'Deep')!
    await act(async () => { deep.click() })
    expect(setDiscoveryDepth).toHaveBeenCalledWith('deep')
  })

  it('hides every deep-discovery control for anonymous visitors', async () => {
    const view = await render({ access: 'anonymous', discoveredProfile: profile })
    expect(view.querySelector('[data-testid="discovery-depth"]')).toBeNull()
    expect(view.querySelector('[data-testid="business-profile-panel"]')).toBeNull()
  })

  it('offers Cancel with the pages scanned only while a non-quick run is going', async () => {
    const cancelDiscovery = vi.fn()
    const view = await render({ discoveryDepth: 'deep', discoveryStatus: 'discovering', discoveryPagesCrawled: 7, cancelDiscovery })
    const btn = Array.from(view.querySelectorAll('button')).find((b) => /Cancel/.test(b.textContent || ''))!
    expect(btn.textContent).toMatch(/7 pages scanned/)
    await act(async () => { btn.click() })
    expect(cancelDiscovery).toHaveBeenCalled()
    const quick = await render({ discoveryDepth: 'quick', discoveryStatus: 'discovering', cancelDiscovery })
    expect(Array.from(quick.querySelectorAll('button')).some((b) => /Cancel/.test(b.textContent || ''))).toBe(false)
  })

  it('explains a shared, partial or saved crawl under Cancel while it runs, and says nothing otherwise', async () => {
    const flags = { partial: true, checkpoint: true, shared: true }
    const view = await render({ discoveryDepth: 'deep', discoveryStatus: 'discovering', discoveryPagesCrawled: 3, discoveryJobFlags: flags })
    const note = view.querySelector('[data-testid="discovery-job-note"]')
    expect(note?.textContent).toMatch(/already reading this website/i)
    expect(note?.textContent).toMatch(/read so far/i)
    expect(note?.textContent).toMatch(/Progress is saved/i)
    const plain = await render({ discoveryDepth: 'deep', discoveryStatus: 'discovering', discoveryJobFlags: { partial: false, checkpoint: false, shared: false } })
    expect(plain.querySelector('[data-testid="discovery-job-note"]')).toBeNull()
    const done = await render({ discoveryDepth: 'deep', discoveryStatus: 'reviewing', discoveryJobFlags: flags })
    expect(done.querySelector('[data-testid="discovery-job-note"]')).toBeNull()
    const quick = await render({ discoveryDepth: 'quick', discoveryStatus: 'discovering', discoveryJobFlags: flags })
    expect(quick.querySelector('[data-testid="discovery-job-note"]')).toBeNull()
  })

  it('shows the sourced profile for review', async () => {
    const view = await render({ discoveredProfile: profile })
    expect(view.querySelector('[data-testid="business-profile-panel"]')?.textContent).toMatch(/10% off/)
  })
})
