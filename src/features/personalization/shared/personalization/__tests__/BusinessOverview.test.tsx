import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { BusinessOverview } from '../BusinessOverview'
import { getPlanSelection, resetPlanSelection } from '../planUiStore'
import type { BeamBusinessProfile } from '../beamProfileContent'

afterEach(() => { cleanup(); resetPlanSelection() })
const colors = { cyan: '#0cf', muted: '#999', border: '#333' }
const S = 'https://tea.example/'
const profile: BeamBusinessProfile = {
  name: 'Riverside Tea', about_text: 'A small tea shop.', about_source_url: 'https://tea.example/about', phone: { value: '555 0100', source_url: S },
  products: [{ name: 'Green tea', source_url: S }], services: [{ name: 'Tea tasting', source_url: S }],
}

describe('BusinessOverview', () => {
  it('shows the sections and applies only the ticked business details, never replacing a value by default', () => {
    const onApplyClient = vi.fn()
    render(<BusinessOverview profile={profile} client={{ businessName: 'My Shop' }} onApplyClient={onApplyClient} colors={colors} />)
    expect(screen.getByTestId('business-overview')).toBeTruthy()
    expect((screen.getByTestId('info-name') as HTMLInputElement).checked).toBe(false) // would replace “My Shop”
    expect((screen.getByTestId('info-phone') as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByTestId('overview-apply'))
    expect(onApplyClient).toHaveBeenCalledWith({ brandDescription: 'A small tea shop.', phone: '555 0100' })
    expect(screen.getByTestId('overview-applied').textContent).toContain('Description')
    fireEvent.click(screen.getByTestId('info-name'))
    fireEvent.click(screen.getByTestId('overview-apply'))
    expect(onApplyClient).toHaveBeenLastCalledWith({ businessName: 'Riverside Tea', brandDescription: 'A small tea shop.', phone: '555 0100' })
  })
  it('shares the product and service picks with “Prepare this video” through the store', () => {
    render(<BusinessOverview profile={profile} colors={colors} />)
    fireEvent.click(screen.getByLabelText('Feature Green tea'))
    fireEvent.click(screen.getByLabelText('Feature Tea tasting'))
    expect(getPlanSelection()).toEqual({ products: ['Green tea'], services: ['Tea tasting'] })
    fireEvent.click(screen.getByLabelText('Feature Green tea'))
    expect(getPlanSelection().products).toEqual([])
  })
  it('refreshes and saves only through the handlers it is given', () => {
    const onRefresh = vi.fn(), onSave = vi.fn()
    const { rerender } = render(<BusinessOverview profile={profile} colors={colors} />)
    expect(screen.queryByTestId('overview-refresh')).toBeNull()
    rerender(<BusinessOverview profile={profile} colors={colors} onRefresh={onRefresh} onSave={onSave} />)
    fireEvent.click(screen.getByTestId('overview-refresh'))
    fireEvent.click(screen.getByTestId('overview-save'))
    expect(onRefresh).toHaveBeenCalledOnce()
    expect(onSave).toHaveBeenCalledOnce()
  })
  it('renders nothing without a profile', () => {
    const { container } = render(<BusinessOverview profile={null} colors={colors} />)
    expect(container.innerHTML).toBe('')
  })
})
