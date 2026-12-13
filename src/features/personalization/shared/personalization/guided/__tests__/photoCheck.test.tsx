// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { PhotoCheck } from '../PhotoCheck'
import { IMAGE_PROMPTS, LocalImageClassifier } from '../../localAI/vision/LocalImageClassifier'
import type { DiscoveredAsset } from '../../types'

const asset = (id: string, category: string): DiscoveredAsset => ({
  id, category, sourceUrl: `https://acme.example/${id}.jpg`, previewUrl: `https://acme.example/${id}.jpg`, confidence: 0.5, qualityScore: 0.5, relevanceScore: 0.5,
  recommended: false, rejected: false, assignedSection: null, autoAssigned: false,
} as DiscoveredAsset)
const prompt = (c: string) => IMAGE_PROMPTS.find((p) => p.category === c)!.prompt
const engine = (answer: (u: string) => Array<{ label: string; score: number }> | Error, confirm = async () => true) =>
  new LocalImageClassifier({ load: async () => async (u: string) => { const r = answer(u); if (r instanceof Error) throw r; return r } }, confirm)

let root: Root | null = null
let container: HTMLDivElement | null = null
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; container = null })
async function render(props: Parameters<typeof PhotoCheck>[0]) {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  await act(async () => { root!.render(<PhotoCheck {...props} />) })
  return container
}
const click = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click() }) }

describe('PhotoCheck', () => {
  it('renders nothing without photos', async () => {
    const view = await render({ assets: [], onCategoryChange: vi.fn() })
    expect(view.querySelector('[data-testid="photo-check"]')).toBeNull()
  })

  it('lists photos it reads differently and changes one only when its button is pressed', async () => {
    const onCategoryChange = vi.fn()
    const view = await render({
      assets: [asset('a', 'product'), asset('b', 'logo')], onCategoryChange,
      classifier: engine((u) => (u.includes('a.jpg') ? [{ label: prompt('storefront'), score: 0.9 }] : [{ label: prompt('logo'), score: 0.95 }])),
    })
    await click(view.querySelector('[data-testid="photo-check-run"]'))
    expect(onCategoryChange).not.toHaveBeenCalled()
    expect(view.querySelector('[data-testid="photo-check-result"]')?.textContent).toMatch(/1 photo may be sorted wrongly/)
    expect(view.querySelector('[data-testid="photo-check-item-a"]')?.textContent).toMatch(/Sorted as a product; this looks like a storefront \(90% sure\)/)
    expect(view.querySelector('[data-testid="photo-check-item-b"]')).toBeNull()
    await click(view.querySelector('[data-testid="photo-check-change-a"]'))
    expect(onCategoryChange).toHaveBeenCalledWith('a', 'storefront')
    expect(view.querySelector('[data-testid="photo-check-item-a"]')).toBeNull()
  })

  it('says it agrees when nothing differs, and reports unreadable pictures', async () => {
    const view = await render({
      assets: [asset('a', 'logo'), asset('bad', 'logo')], onCategoryChange: vi.fn(),
      classifier: engine((u) => (u.includes('bad') ? new Error('no') : [{ label: prompt('logo'), score: 0.9 }])),
    })
    await click(view.querySelector('[data-testid="photo-check-run"]'))
    expect(view.querySelector('[data-testid="photo-check-result"]')?.textContent).toMatch(/Checked 1 photo: it agrees/)
    expect(view.querySelector('[data-testid="photo-check-result"]')?.textContent).toMatch(/1 could not be read/)
  })

  it('shows a plain message and changes nothing when the download is declined', async () => {
    const onCategoryChange = vi.fn()
    const view = await render({ assets: [asset('a', 'logo')], onCategoryChange, classifier: engine(() => [], async () => false) })
    await click(view.querySelector('[data-testid="photo-check-run"]'))
    expect(view.querySelector('[data-testid="photo-check-error"]')?.textContent).toMatch(/was not downloaded/)
    expect(onCategoryChange).not.toHaveBeenCalled()
  })
})
