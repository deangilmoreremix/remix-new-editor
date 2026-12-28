// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { PersonalizationPlanPanel } from '../PersonalizationPlanPanel'
import type { PlanItem } from '../personalizationPlan'

afterEach(cleanup)

const colors = { cyan: '#0cf', muted: '#999', border: '#333' }
const item = (o: Partial<PlanItem> & Pick<PlanItem, 'id' | 'action'>): PlanItem => ({ group: 'text', label: o.id, status: 'ready', selectedByDefault: true, reason: 'because', alternatives: [], ...o })
const catalog = { products: [{ name: 'Green tea', price: 'USD 12.00', source_url: 'https://t.example/' }, { name: 'Black tea', source_url: 'https://t.example/' }], services: [] }

const plan: PlanItem[] = [
  item({ id: 'text.headline', label: 'Headline', proposed: 'Explore Green tea', sourceUrl: 'https://t.example/', action: { type: 'client', patch: { ctaHeadline: 'Explore Green tea' }, layer: 'headline' }, alternatives: [{ label: 'Leaves with a story', text: 'Leaves with a story' }] }),
  item({ id: 'text.offer', label: 'Promotional message', proposed: '10% off', status: 'conflict', selectedByDefault: false, current: 'Mine', action: { type: 'client', patch: { offer: '10% off' }, layer: 'offer' } }),
  item({ id: 'brand.fonts', group: 'brand', label: 'Brand fonts', proposed: 'Playfair', status: 'info', selectedByDefault: false, action: { type: 'copy', text: 'Playfair' } }),
  item({ id: 'products.scene1', group: 'products', label: 'Scene 1: Green tea', status: 'nothing-found', selectedByDefault: false, action: { type: 'none' } }),
]

const result = (applied: string[]) => ({ applied, failed: [], undo: vi.fn() })

describe('PersonalizationPlanPanel', () => {
  it('lets the user pick products and reports the choice', () => {
    const onSel = vi.fn()
    render(<PersonalizationPlanPanel plan={plan} catalog={catalog} selection={{ products: [], services: [] }} onSelectionChange={onSel} assets={[]} onApply={vi.fn()} colors={colors} />)
    fireEvent.click(screen.getByTestId('pick-products-Green tea').querySelector('input')!)
    expect(onSel).toHaveBeenCalledWith({ products: ['Green tea'], services: [] })
    expect(screen.getByTestId('pick-products-Green tea').textContent).toContain('USD 12.00')
  })

  it('ticks only ready, sourced rows by default; conflicts, info and not-found rows cannot be applied by accident', () => {
    render(<PersonalizationPlanPanel plan={plan} catalog={catalog} selection={{ products: [], services: [] }} onSelectionChange={vi.fn()} assets={[]} onApply={vi.fn()} colors={colors} />)
    expect((screen.getByTestId('tick-text.headline') as HTMLInputElement).checked).toBe(true)
    expect((screen.getByTestId('tick-text.offer') as HTMLInputElement).checked).toBe(false)
    expect((screen.getByTestId('tick-brand.fonts') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByTestId('tick-products.scene1') as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByTestId('apply-plan').textContent).toContain('(1)')
    expect(screen.getByText(/Now: Mine/)).toBeTruthy()
  })

  it('applies exactly the ticked rows, with a chosen alternative in place of the suggestion', async () => {
    const onApply = vi.fn(async (items: PlanItem[]) => result(items.map((i) => i.id)))
    render(<PersonalizationPlanPanel plan={plan} catalog={catalog} selection={{ products: [], services: [] }} onSelectionChange={vi.fn()} assets={[]} onApply={onApply} colors={colors} />)
    fireEvent.click(screen.getByTestId('tick-text.offer')) // the user chooses to replace their own offer
    fireEvent.change(screen.getByTestId('alt-text.headline'), { target: { value: '0' } })
    fireEvent.click(screen.getByTestId('apply-plan'))
    await waitFor(() => expect(onApply).toHaveBeenCalled())
    const sent = onApply.mock.calls[0][0]
    expect(sent.map((i) => i.id)).toEqual(['text.headline', 'text.offer'])
    expect(sent[0].action).toEqual({ type: 'client', patch: { ctaHeadline: 'Leaves with a story' }, layer: 'headline' })
    await waitFor(() => expect(screen.getByTestId('plan-result').textContent).toContain('2 applied'))
  })

  it('undo reverts through the result and hides itself', async () => {
    const r = result(['text.headline'])
    render(<PersonalizationPlanPanel plan={plan} catalog={catalog} selection={{ products: [], services: [] }} onSelectionChange={vi.fn()} assets={[]} onApply={async () => r} colors={colors} />)
    fireEvent.click(screen.getByTestId('apply-plan'))
    fireEvent.click(await screen.findByTestId('undo-plan'))
    expect(r.undo).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('undo-plan')).toBeNull()
  })

  it('says what could not be applied', async () => {
    const r = { applied: [], failed: [{ id: 'p', message: 'download blocked' }], undo: vi.fn() }
    render(<PersonalizationPlanPanel plan={plan} catalog={catalog} selection={{ products: [], services: [] }} onSelectionChange={vi.fn()} assets={[]} onApply={async () => r} colors={colors} />)
    fireEvent.click(screen.getByTestId('apply-plan'))
    expect((await screen.findByTestId('plan-result')).textContent).toContain('download blocked')
  })

  it('shows nothing when there is neither a plan nor a catalog', () => {
    const { container } = render(<PersonalizationPlanPanel plan={[]} catalog={{ products: [], services: [] }} selection={{ products: [], services: [] }} onSelectionChange={vi.fn()} assets={[]} onApply={vi.fn()} colors={colors} />)
    expect(container.firstChild).toBeNull()
  })
})

describe('Edit image link', () => {
  it('opens the existing editor on that photo and is absent without an opener', () => {
    const item = { id: 'brand.logo', group: 'brand', label: 'Logo', proposed: 'Logo', status: 'ready', selectedByDefault: true, reason: 'r', alternatives: [], action: { type: 'asset', assetId: 'a1', section: 'logo' }, assetId: 'a1', sourceUrl: 'https://x.test' } as never
    const asset = { id: 'a1', previewUrl: 'https://x.test/a.png', sourceUrl: 'https://x.test/a.png' } as never
    const base = { plan: [item], catalog: { products: [], services: [] }, selection: { products: [], services: [] }, onSelectionChange: () => {}, assets: [asset], onApply: async () => ({ applied: [], failed: [], undo: async () => {} }) as never, colors: { cyan: '#0ff', muted: '#888', border: '#333' } }
    const seen: string[] = []
    const { unmount } = render(<PersonalizationPlanPanel {...base} onEditAsset={(a) => seen.push(a.id)} />)
    fireEvent.click(screen.getByTestId('edit-brand.logo'))
    expect(seen).toEqual(['a1'])
    unmount()
    render(<PersonalizationPlanPanel {...base} />)
    expect(screen.queryByTestId('edit-brand.logo')).toBeNull()
  })
})

describe('Use as spoken line', () => {
  it('hands the reviewed line over as text and nothing else', () => {
    const item = { id: 'script.lines', group: 'script', label: 'Script', proposed: 'Hello', status: 'info', selectedByDefault: false, reason: 'r', alternatives: [], action: { type: 'copy', text: 'Hello from Alpha.' } } as never
    const seen: string[] = []
    render(<PersonalizationPlanPanel plan={[item]} catalog={{ products: [], services: [] }} selection={{ products: [], services: [] }} onSelectionChange={() => {}} assets={[]} onApply={async () => ({}) as never} colors={{ cyan: '#0ff', muted: '#888', border: '#333' }} onUseAsScript={(t) => seen.push(t)} />)
    fireEvent.click(screen.getByTestId('use-as-script'))
    expect(seen).toEqual(['Hello from Alpha.'])
  })

  it('shows their own words and our reading apart, and tells the parent which tone was chosen', () => {
    const onChange = vi.fn()
    const guess = { tone: 'luxury' as const, confidence: 'medium' as const, inferred: true as const, basis: 'wording' as const, evidence: ['exclusive', 'bespoke'], alternatives: [] }
    render(<PersonalizationPlanPanel plan={plan} catalog={catalog} selection={{ products: [], services: [] }} onSelectionChange={vi.fn()} assets={[]} onApply={vi.fn()} colors={colors}
      tone={{ guess, active: null, onChange, theirWords: ['Leaves with a story'] }} />)
    expect(screen.getByTestId('tone-their-words').textContent).toContain('Leaves with a story')
    expect(screen.getByTestId('tone-guess').textContent).toMatch(/a guess, not something they stated/)
    expect(screen.getByTestId('tone-guess').textContent).toMatch(/“exclusive”, “bespoke”/)
    fireEvent.click(screen.getByTestId('tone-use-guess'))
    expect(onChange).toHaveBeenCalledWith('luxury')
    fireEvent.change(screen.getByTestId('tone-select'), { target: { value: 'energetic' } })
    expect(onChange).toHaveBeenLastCalledWith('energetic')
    fireEvent.change(screen.getByTestId('tone-select'), { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('asks for permission before a customer’s words can be applied, and reports the confirmation', () => {
    const onPerm = vi.fn()
    const proof = item({ id: 'proof.review.rv_1', group: 'proof', label: 'Customer review', proposed: '“Great.” — Ana', status: 'info', selectedByDefault: false, action: { type: 'none' }, permission: { key: 'rv_1', label: 'I have permission to quote this', granted: false } })
    render(<PersonalizationPlanPanel plan={[proof]} catalog={catalog} selection={{ products: [], services: [] }} onSelectionChange={vi.fn()} assets={[]} onApply={vi.fn()} colors={colors} onPermissionChange={onPerm} />)
    expect((screen.getByTestId('tick-proof.review.rv_1') as HTMLInputElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('permission-proof.review.rv_1'))
    expect(onPerm).toHaveBeenCalledWith('rv_1', true)
  })
})
