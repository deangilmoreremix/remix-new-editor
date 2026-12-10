// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BusinessProfilePanel } from '../BusinessProfilePanel'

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

afterEach(cleanup)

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
