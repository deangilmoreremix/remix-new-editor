// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

vi.mock('../ServiceAreaMap', () => ({ default: () => <div data-testid="map-stub" /> }))
import { DiscoveryIntelPanel } from '../DiscoveryIntelPanel'

const biz = [
  { id: '1', name: 'Alpha Plumbing', latitude: 40.01, longitude: -75 },
  { id: '2', name: 'Beta Plumbing', latitude: 40.02, longitude: -75.02 },
  { id: '3', name: 'No coords' },
]

describe('DiscoveryIntelPanel', () => {
  it('renders nothing without coordinates', () => {
    const { container } = render(<DiscoveryIntelPanel businesses={[{ id: 'x', name: 'x' }]} />)
    expect(container.innerHTML).toBe('')
  })
  it('shows stats labelled Found vs Estimate, the formula and the OSM caveat once opened', async () => {
    render(<DiscoveryIntelPanel businesses={biz} radiusMiles={5} niche="Plumbers" location="Austin" />)
    fireEvent.click(screen.getByRole('button', { name: /competitor map and market stats/i }))
    expect(await screen.findByTestId('map-stub')).toBeTruthy()
    expect(screen.getAllByText('Estimate').length).toBeGreaterThanOrEqual(3)
    expect(screen.getAllByText('Found').length).toBe(1)
    expect(screen.getByText(/Saturation = 100 x/)).toBeTruthy()
    expect(screen.getByText(/estimates based on available OpenStreetMap data/)).toBeTruthy()
  })
})
