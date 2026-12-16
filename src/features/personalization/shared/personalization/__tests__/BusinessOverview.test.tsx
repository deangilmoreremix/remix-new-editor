// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BusinessOverview } from '../BusinessOverview'
import { resetPlanSelection } from '../planUiStore'
import type { BeamBusinessProfile } from '../beamProfileContent'

afterEach(() => { cleanup(); resetPlanSelection() })
const colors = { cyan: '#0cf', muted: '#999', border: '#333' }
const S = 'https://tea.example/'
const profile: BeamBusinessProfile = {
  name: 'Riverside Tea', about_text: 'A small tea shop.', about_source_url: 'https://tea.example/about', phone: { value: '555 0100', source_url: S },
  products: [{ name: 'Green tea', source_url: S }], services: [{ name: 'Tea tasting', source_url: S }],
}

describe('BusinessOverview', () => {
  it('lists each business detail with a Use button and never replaces a value on its own', () => {
    const onApplyClient = vi.fn()
    render(<BusinessOverview profile={profile} client={{ businessName: 'My Shop' }} onApplyClient={onApplyClient} colors={colors} />)
    expect(screen.getByTestId('business-overview')).toBeTruthy()
    expect(screen.getByTestId('overview-apply-info').textContent).toContain('replaces “My Shop”')
    // "Use all" skips anything that would replace a value the person already has.
    fireEvent.click(screen.getByTestId('overview-apply'))
    expect(onApplyClient).toHaveBeenCalledWith({ brandDescription: 'A small tea shop.', phone: '555 0100' })
    expect(screen.getByTestId('info-phone').textContent).toBe('Used')
    fireEvent.click(screen.getByTestId('info-name'))
    expect(onApplyClient).toHaveBeenLastCalledWith({ businessName: 'Riverside Tea' })
  })
  it('keeps products, services and offers to their own lists in the panel', () => {
    render(<BusinessOverview profile={profile} colors={colors} />)
    expect(document.querySelector('[data-section="products"]')).toBeNull()
    expect(document.querySelector('[data-section="services"]')).toBeNull()
    expect(document.querySelector('[data-section="identity"]')).toBeTruthy()
  })
  it('renders nothing without a profile', () => {
    const { container } = render(<BusinessOverview profile={null} colors={colors} />)
    expect(container.innerHTML).toBe('')
  })
})
