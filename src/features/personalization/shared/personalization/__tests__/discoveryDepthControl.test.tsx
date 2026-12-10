// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { DiscoveryDepthControl, depthScopeHint } from '../DiscoveryDepthControl'

afterEach(cleanup)
const colors = { cyan: '#0ff', muted: '#999', border: '#333' }

describe('scope hint', () => {
  it('states limits for deep and complete, and no number for quick', () => {
    expect(depthScopeHint('quick')).not.toMatch(/\d/)
    expect(depthScopeHint('deep')).toMatch(/up to 24 pages/)
    expect(depthScopeHint('complete_profile')).toMatch(/up to 40 pages/)
  })
  it('renders the hint for the selected depth', () => {
    render(<DiscoveryDepthControl value="deep" onChange={() => {}} colors={colors} />)
    expect(screen.getByTestId('discovery-scope-hint').textContent).toMatch(/24 pages/)
  })
})

describe('content checklist', () => {
  it('lists the twelve content types, only for deep/complete, and toggles them', async () => {
    const { fireEvent } = await import('@testing-library/react')
    const seen: string[][] = []
    const { rerender } = render(<DiscoveryDepthControl value="quick" onChange={() => {}} colors={colors} categories={[]} onCategoriesChange={(c) => seen.push(c)} />)
    expect(screen.queryByTestId('discovery-categories')).toBeNull()
    rerender(<DiscoveryDepthControl value="deep" onChange={() => {}} colors={colors} categories={['logos']} onCategoriesChange={(c) => seen.push(c)} />)
    expect(screen.getByTestId('discovery-categories').querySelectorAll('button[aria-pressed]').length).toBe(12)
    fireEvent.click(screen.getByText('Product images'))
    fireEvent.click(screen.getByText('Logos & branding'))
    fireEvent.click(screen.getByText('Clear all'))
    expect(seen).toEqual([['logos', 'products'], [], []])
    expect(screen.getByTestId('discovery-selection-summary').textContent).toBe('1 of 12 selected')
  })
  it('says everything is searched when nothing is chosen', () => {
    render(<DiscoveryDepthControl value="complete_profile" onChange={() => {}} colors={colors} categories={[]} onCategoriesChange={() => {}} />)
    expect(screen.getByTestId('discovery-selection-summary').textContent).toMatch(/All 12/)
  })
})
