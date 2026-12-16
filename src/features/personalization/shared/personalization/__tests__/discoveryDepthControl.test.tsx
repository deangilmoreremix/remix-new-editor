// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { DiscoveryDepthControl, depthScopeHint, clampPageLimit, clampAssetLimit } from '../DiscoveryDepthControl'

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

describe('page limit', () => {
  it('keeps a typed limit inside what the depth allows, and treats empty or unusable input as the default', () => {
    expect(clampPageLimit('deep', 10)).toBe(10)
    expect(clampPageLimit('deep', 999)).toBe(24)
    expect(clampPageLimit('complete_profile', 999)).toBe(40)
    expect(clampPageLimit('deep', 0)).toBe(2)
    expect(clampPageLimit('deep', 7.9)).toBe(7)
    expect(clampPageLimit('deep', null)).toBeNull()
    expect(clampPageLimit('deep', Number.NaN)).toBeNull()
    expect(clampPageLimit('quick', 10)).toBeNull()
  })
  it('shows the field only in Advanced (when a handler is given) and only for deep or complete', async () => {
    const { fireEvent } = await import('@testing-library/react')
    const seen: Array<number | null> = []
    const { rerender } = render(<DiscoveryDepthControl value="deep" onChange={() => {}} colors={colors} />)
    expect(screen.queryByTestId('discovery-max-pages')).toBeNull()
    rerender(<DiscoveryDepthControl value="quick" onChange={() => {}} colors={colors} maxPages={null} onMaxPagesChange={(n) => seen.push(n)} />)
    expect(screen.queryByTestId('discovery-max-pages')).toBeNull()
    rerender(<DiscoveryDepthControl value="deep" onChange={() => {}} colors={colors} maxPages={null} onMaxPagesChange={(n) => seen.push(n)} />)
    const input = screen.getByTestId('discovery-max-pages') as HTMLInputElement
    fireEvent.change(input, { target: { value: '12' } })
    fireEvent.change(input, { target: { value: '500' } })
    rerender(<DiscoveryDepthControl value="deep" onChange={() => {}} colors={colors} maxPages={12} onMaxPagesChange={(n) => seen.push(n)} />)
    fireEvent.change(screen.getByTestId('discovery-max-pages'), { target: { value: '' } })
    expect(seen).toEqual([12, 24, null])
  })
  it('lets a number such as 15 be typed one digit at a time instead of rewriting the first digit', async () => {
    const { fireEvent } = await import('@testing-library/react')
    const { useState } = await import('react')
    const seen: Array<number | null> = []
    const Wrapper = () => {
      const [n, setN] = useState<number | null>(null)
      return <DiscoveryDepthControl value="deep" onChange={() => {}} colors={colors} maxPages={n} onMaxPagesChange={(v) => { seen.push(v); setN(v) }} />
    }
    render(<Wrapper />)
    const input = () => screen.getByTestId('discovery-max-pages') as HTMLInputElement
    fireEvent.change(input(), { target: { value: '1' } })
    expect(input().value).toBe('1')
    expect(seen).toEqual([])
    fireEvent.change(input(), { target: { value: '15' } })
    expect(input().value).toBe('15')
    expect(seen).toEqual([15])
    fireEvent.change(input(), { target: { value: '1' } })
    fireEvent.blur(input())
    expect(input().value).toBe('2')
  })
})

describe('photo limit', () => {
  it('keeps the typed number inside 6-200 and treats empty or unusable input as the default', () => {
    expect(clampAssetLimit(3)).toBe(6)
    expect(clampAssetLimit(40.9)).toBe(40)
    expect(clampAssetLimit(9999)).toBe(200)
    expect(clampAssetLimit(null)).toBeNull()
    expect(clampAssetLimit(Number.NaN)).toBeNull()
  })
  it('shows the field only for deep or complete, and reports what was typed', () => {
    const seen: Array<number | null> = []
    const { rerender } = render(<DiscoveryDepthControl value="quick" onChange={() => {}} colors={colors} maxAssets={null} onMaxAssetsChange={(n) => seen.push(n)} />)
    expect(screen.queryByTestId('discovery-max-assets')).toBeNull()
    rerender(<DiscoveryDepthControl value="deep" onChange={() => {}} colors={colors} maxAssets={null} onMaxAssetsChange={(n) => seen.push(n)} />)
    const input = screen.getByTestId('discovery-max-assets') as HTMLInputElement
    fireEvent.change(input, { target: { value: '30' } })
    expect(seen.at(-1)).toBe(30)
    fireEvent.change(input, { target: { value: '' } })
    expect(seen.at(-1)).toBeNull()
  })
})
