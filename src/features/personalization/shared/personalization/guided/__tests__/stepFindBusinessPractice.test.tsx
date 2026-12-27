// @vitest-environment jsdom
/**
 * Simple Mode step 1 -> SmartSales AI: a website profile (Scrapling) or found assets (Asset Finder) already in memory, and each Find Business
 * result, get a "Practice Sales Call" action that saves a local briefing (discovered facts labelled 'discovered') and navigates.
 * Nothing is fetched and nobody is contacted.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
vi.mock('../../../../../../lib/smartsalesLinks.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return { ...actual, openBusinessPractice: vi.fn() }
})

import { openBusinessPractice } from '../../../../../../lib/smartsalesLinks.js'
import { peekBriefing, clearBriefing } from '../../../../../../lib/smartsales/briefing'
import { StepFindBusiness } from '../StepFindBusiness'

let root: Root | null = null
let container: HTMLDivElement | null = null

async function render(overrides: Record<string, unknown> = {}) {
  for (const k of Object.keys(ctx)) delete ctx[k]
  Object.assign(ctx, {
    clientForm: { businessName: "Joe's Pizza", website: 'https://joes-pizza.example', industry: 'Restaurant' },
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

beforeEach(() => { vi.clearAllMocks(); clearBriefing() })
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; container = null; clearBriefing() })

describe('StepFindBusiness: Practice Sales Call', () => {
  it('a Scrapling profile in memory saves a scrapling briefing with discovered facts only and opens SmartSales', async () => {
    const view = await render({ discoveredProfile: { services: [{ name: 'Wood-fired pizza' }], about_text: 'Family pizzeria' } })
    const btn = view.querySelector('[data-practice-call]') as HTMLButtonElement
    expect(btn).not.toBeNull()
    expect(btn.getAttribute('data-source')).toBe('scrapling')
    await act(async () => { btn.click() })
    const saved = peekBriefing()
    expect(saved).toMatchObject({ source: 'scrapling', businessName: "Joe's Pizza" })
    expect(saved!.facts.length).toBeGreaterThan(0)
    expect(saved!.facts.every((f) => f.provenance === 'discovered')).toBe(true)
    expect(openBusinessPractice).toHaveBeenCalledWith(expect.objectContaining({ source: 'scrapling', businessName: "Joe's Pizza" }))
  })

  it('found assets without a profile use the assetfinder source', async () => {
    const view = await render({ discoveredAssets: [{ id: 'a1', url: 'https://x/a.jpg', rejected: false }] })
    const btn = view.querySelector('[data-practice-call]') as HTMLButtonElement
    expect(btn.getAttribute('data-source')).toBe('assetfinder')
    await act(async () => { btn.click() })
    expect(peekBriefing()).toMatchObject({ source: 'assetfinder' })
  })

  it('shows nothing before anything is found, and nothing for anonymous visitors', async () => {
    expect((await render()).querySelector('[data-practice-call]')).toBeNull()
    act(() => root?.unmount()); container?.remove()
    expect((await render({ access: 'anonymous', discoveredProfile: { services: [{ name: 'x' }] } })).querySelector('[data-practice-call]')).toBeNull()
  })

  it('each Find Business result carries a leadfinder Practice Sales Call', async () => {
    const view = await render({
      businessSearchResults: [{ id: 'b1', name: 'Bright Smile Dental', category: 'Dentist', city: 'Leeds', website: 'https://bright.example' }],
    })
    const btn = view.querySelector('[data-practice-call][data-source="leadfinder"]') as HTMLButtonElement | null
    expect(btn).not.toBeNull()
    await act(async () => { btn!.click() })
    expect(peekBriefing()).toMatchObject({ source: 'leadfinder', businessName: 'Bright Smile Dental' })
    expect(openBusinessPractice).toHaveBeenCalledWith(expect.objectContaining({ source: 'leadfinder', businessName: 'Bright Smile Dental' }))
  })
})
