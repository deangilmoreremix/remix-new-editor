// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BusinessProfilePanel } from '../BusinessProfilePanel'
import { getPlanSelection, resetPlanSelection } from '../planUiStore'

const colors = { cyan: '#0ff', muted: '#999', border: '#333' }
const src = { source_url: 'https://acme.example/offers' }
const profile = {
  offers: [
    { text: 'Spring 20% off', valid_until: '2099-01-01', ...src },
    { text: 'Old winter deal', valid_until: '2020-01-01', ...src },
    { text: 'Free estimate', ...src },
  ],
  products: [{ name: 'Faucet', price: '$49', ...src }],
  testimonials: [{ text: 'Great work', author: 'Sam', ...src }],
}

afterEach(() => { cleanup(); resetPlanSelection() })

describe('BusinessProfilePanel', () => {
  it('renders nothing without a profile', () => {
    const { container } = render(<BusinessProfilePanel profile={null} onApply={vi.fn()} colors={colors} />)
    expect(container.innerHTML).toBe('')
  })
  it('hides expired offers by default, flags unknown validity, shows the source', () => {
    render(<BusinessProfilePanel profile={profile} onApply={vi.fn()} colors={colors} />)
    expect(screen.queryByText(/Old winter deal/)).toBeNull()
    expect(screen.getByText(/validity unknown/)).toBeTruthy()
    expect(screen.getAllByText('acme.example').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByText(/Show 1 expired/))
    expect(screen.getByText(/Old winter deal/)).toBeTruthy()
  })
  it('lets a product or service be featured in the video from its own row, sharing the pick with “Prepare this video”', () => {
    render(<BusinessProfilePanel profile={{ ...profile, services: [{ name: 'Drain cleaning', ...src }] }} onApply={vi.fn()} colors={colors} />)
    fireEvent.click(screen.getByLabelText('Feature Faucet'))
    fireEvent.click(screen.getByLabelText('Feature Drain cleaning'))
    expect(getPlanSelection()).toEqual({ products: ['Faucet'], services: ['Drain cleaning'] })
    expect(screen.getByLabelText('Feature Faucet').textContent).toBe('Featured')
    fireEvent.click(screen.getByLabelText('Feature Faucet'))
    expect(getPlanSelection().products).toEqual([])
  })
  it('refreshes and saves only through the handlers it is given, next to the downloads', () => {
    const onRefresh = vi.fn(), onSave = vi.fn()
    const { rerender } = render(<BusinessProfilePanel profile={profile} onApply={vi.fn()} colors={colors} />)
    expect(screen.queryByTestId('overview-refresh')).toBeNull()
    rerender(<BusinessProfilePanel profile={profile} onApply={vi.fn()} onRefresh={onRefresh} onSave={onSave} colors={colors} />)
    fireEvent.click(screen.getByTestId('overview-refresh'))
    fireEvent.click(screen.getByTestId('overview-save'))
    expect(onRefresh).toHaveBeenCalledOnce()
    expect(onSave).toHaveBeenCalledOnce()
  })
  it('applies only the clicked fact; quotes are never applicable', () => {
    const onApply = vi.fn()
    render(<BusinessProfilePanel profile={profile} onApply={onApply} colors={colors} />)
    fireEvent.click(screen.getByLabelText('Use: Spring 20% off'))
    expect(onApply).toHaveBeenCalledTimes(1)
    expect(onApply.mock.calls[0][0]).toMatchObject({ kind: 'offer' })
    expect(screen.getByText(/get permission before using/)).toBeTruthy()
    expect(screen.queryByLabelText(/Use: .*Great work/)).toBeNull()
  })
  it('shows when the profile was saved, warns when stale, and lists what a refresh changed', () => {
    const { rerender } = render(
      <BusinessProfilePanel profile={profile} saved={{ savedAt: '2026-12-01T00:00:00Z', stale: true, changes: [{ section: 'products', added: 1, removed: 2 }] }} onApply={vi.fn()} colors={colors} />,
    )
    const note = screen.getByTestId('saved-profile-note').textContent ?? ''
    expect(note).toMatch(/over a week old/)
    expect(note).toMatch(/products \(\+1 −2\)/)
    rerender(<BusinessProfilePanel profile={profile} saved={null} onApply={vi.fn()} colors={colors} />)
    expect(screen.queryByTestId('saved-profile-note')).toBeNull()
  })
  it('downloads the profile as CSV with a safe file name', () => {
    const created: Blob[] = []
    const names: string[] = []
    ;(URL as any).createObjectURL = (b: Blob) => { created.push(b); return 'blob:x' }
    ;(URL as any).revokeObjectURL = () => {}
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { names.push(this.download) }
    try {
      render(<BusinessProfilePanel profile={{ ...profile, name: "Joe's Plumbing" }} onApply={vi.fn()} colors={colors} />)
      fireEvent.click(screen.getByTestId('profile-export-csv'))
      expect(names).toEqual(['joe-s-plumbing-profile.csv'])
      expect(created[0].type).toMatch(/text\/csv/)
    } finally { HTMLAnchorElement.prototype.click = click }
  })
})

describe('BusinessProfilePanel completeness', () => {
  afterEach(cleanup)
  it('lists what was found per kind of content only when assets are given', () => {
    const { rerender } = render(<BusinessProfilePanel profile={profile as never} onApply={() => {}} colors={colors} />)
    expect(screen.queryByTestId('discovery-completeness')).toBeNull()
    rerender(<BusinessProfilePanel profile={profile as never} assets={[]} onApply={() => {}} colors={colors} />)
    expect(screen.getByTestId('discovery-completeness').textContent).toMatch(/Products/)
  })
})

describe('BusinessProfilePanel reviews', () => {
  afterEach(cleanup)
  it('shows a review with its rating and the site’s own average with its source', () => {
    const p = { testimonials: [{ text: 'Great espresso', author: 'Ana', kind: 'review', rating: 5, source_url: 'https://cafe.test/' }], rating_summary: { value: 4.6, count: 128, best: 5, source_url: 'https://cafe.test/' } }
    render(<BusinessProfilePanel profile={p as never} onApply={() => {}} colors={colors} />)
    expect(screen.getByText(/published review, rated 5/)).toBeTruthy()
    expect(screen.getByTestId('rating-summary').textContent).toMatch(/4\.6 out of 5 from 128 reviews/)
  })
  it('lets Advanced Editing correct a found fact by hand', () => {
    const onEdit = vi.fn()
    render(<BusinessProfilePanel profile={profile} onApply={vi.fn()} onEdit={onEdit} colors={colors} />)
    fireEvent.click(screen.getAllByTestId('profile-edit')[0])
    const input = screen.getByTestId('profile-edit-input') as HTMLInputElement
    expect(input.value).toBe('Faucet')
    fireEvent.change(input, { target: { value: 'Brass faucet' } })
    fireEvent.click(screen.getByTestId('profile-edit-save'))
    expect(onEdit).toHaveBeenCalledWith({ kind: 'product', original: 'Faucet', value: 'Brass faucet' })
  })
  it('shows no Edit control when editing is not offered', () => {
    render(<BusinessProfilePanel profile={profile} onApply={vi.fn()} colors={colors} />)
    expect(screen.queryByTestId('profile-edit')).toBeNull()
  })
})
