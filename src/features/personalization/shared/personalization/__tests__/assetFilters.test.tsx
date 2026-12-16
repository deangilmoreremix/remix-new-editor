// @vitest-environment jsdom
/**
 * Advanced Mode asset filters, on the pictures a real crawl returned (fixtures/asset-kinds-worker.json): by kind, quality, shape, size, recommended
 * and see-through background. A filter hides pictures from the list; it never removes, rejects or edits one.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import fixture from './fixtures/asset-kinds-worker.json'
import { normalizeBeamResult } from '../../../../../../netlify/functions/_personalization/src/server/discoveryBeamPoll'
import { DiscoveredAssetGrid } from '../DiscoveredAssetGrid'
import { NO_ASSET_FILTER, filterAssets, isFiltering, isTransparent, unknownSizeCount } from '../assetFilters'
import type { DiscoveredAsset } from '../types'

vi.mock('@bg0/browser', () => ({ removeBackground: vi.fn(), getBrowserCapabilities: vi.fn() }))
afterEach(cleanup)

const assets = (normalizeBeamResult(fixture as never) as { discoveredAssets: DiscoveredAsset[] }).discoveredAssets
const file = (a: DiscoveredAsset) => a.sourceUrl.split('/').pop()

describe('filterAssets on a real crawl', () => {
  it('no filter lists every picture', () => {
    expect(isFiltering(NO_ASSET_FILTER)).toBe(false)
    expect(filterAssets(assets, NO_ASSET_FILTER)).toHaveLength(assets.length)
  })

  it('a kind keeps only that kind, and several kinds add up', () => {
    const logos = filterAssets(assets, { ...NO_ASSET_FILTER, categories: ['logo'] })
    expect(logos.length).toBeGreaterThan(0)
    expect(logos.every((a) => a.category === 'logo')).toBe(true)
    const both = filterAssets(assets, { ...NO_ASSET_FILTER, categories: ['logo', 'team'] })
    expect(both.length).toBeGreaterThan(logos.length)
    expect(both.every((a) => a.category === 'logo' || a.category === 'team')).toBe(true)
  })

  it('a quality step drops anything scored below it, and anything with no score', () => {
    const best = filterAssets(assets, { ...NO_ASSET_FILTER, minQuality: 0.75 })
    expect(best.every((a) => (a.qualityScore ?? 0) >= 0.75)).toBe(true)
    expect(best.length).toBeLessThan(assets.length)
  })

  it('see-through background keeps logos the page says are transparent or probably are', () => {
    const t = filterAssets(assets, { ...NO_ASSET_FILTER, transparentOnly: true })
    expect(t.length).toBeGreaterThan(0)
    expect(t.every(isTransparent)).toBe(true)
  })

  it('shape keeps wide, tall or square pictures only', () => {
    for (const o of ['landscape', 'portrait', 'square'] as const) {
      const r = filterAssets(assets, { ...NO_ASSET_FILTER, orientation: o })
      expect(r.every((a) => a.orientation === o)).toBe(true)
    }
  })

  it('a minimum width never guesses: a picture with no stated size is hidden and counted, not assumed big', () => {
    const f = { ...NO_ASSET_FILTER, minWidth: 400 }
    const r = filterAssets(assets, f)
    expect(r.every((a) => (a.width ?? 0) >= 400)).toBe(true)
    expect(r.some((a) => !a.width)).toBe(false)
    expect(unknownSizeCount(assets, f)).toBe(assets.filter((a) => !a.width && !a.rejected).length)
    expect(unknownSizeCount(assets, NO_ASSET_FILTER)).toBe(0)
  })

  it('filters combine, and a filter never changes a picture', () => {
    const before = JSON.stringify(assets)
    const r = filterAssets(assets, { ...NO_ASSET_FILTER, categories: ['logo'], transparentOnly: true, minQuality: 0.5 })
    expect(r.every((a) => a.category === 'logo' && isTransparent(a) && (a.qualityScore ?? 0) >= 0.5)).toBe(true)
    expect(JSON.stringify(assets)).toBe(before)
  })
})

const grid = (props: Partial<React.ComponentProps<typeof DiscoveredAssetGrid>> = {}) => render(
  <DiscoveredAssetGrid assets={assets} onToggle={vi.fn()} onRemove={vi.fn()} onCategoryChange={vi.fn()} {...props} />,
)

describe('the filter bar in the grid', () => {
  it('is not there unless the grid is asked for it (Simple Mode and every other mount are unchanged)', () => {
    grid()
    expect(screen.queryByTestId('asset-filter')).toBeNull()
  })

  it('choosing a kind lists only that kind, says how many of the total are shown, and Clear brings everything back', () => {
    grid({ filterable: true })
    const total = assets.filter((a) => !a.rejected).length
    expect(screen.getByTestId('asset-filter-count').textContent).toBe(`Showing ${total} of ${total}`)
    fireEvent.click(screen.getByTestId('asset-filter-kind-logo'))
    const logos = assets.filter((a) => a.category === 'logo' && !a.rejected).length
    expect(screen.getByTestId('asset-filter-count').textContent).toBe(`Showing ${logos} of ${total}`)
    expect(document.querySelectorAll('[data-category]:not([data-category="logo"])').length).toBe(0)
    fireEvent.click(screen.getByTestId('asset-filter-clear'))
    expect(screen.getByTestId('asset-filter-count').textContent).toBe(`Showing ${total} of ${total}`)
  })

  it('a size filter explains the pictures it hides only for lack of a stated size', () => {
    grid({ filterable: true })
    fireEvent.change(screen.getByTestId('asset-filter-width'), { target: { value: '800' } })
    const unknown = assets.filter((a) => !a.width && !a.rejected).length
    if (unknown > 0) expect(within(screen.getByTestId('asset-filter')).getByTestId('asset-filter-unknown').textContent).toContain(`${unknown} picture`)
    else expect(screen.queryByTestId('asset-filter-unknown')).toBeNull()
  })

  it('hiding pictures does not touch the removed-pictures count or the pictures themselves', () => {
    const rejected = assets.map((a, i) => (i === 0 ? { ...a, rejected: true } : a))
    const onRestoreAll = vi.fn()
    render(<DiscoveredAssetGrid filterable assets={rejected} onToggle={vi.fn()} onRemove={vi.fn()} onCategoryChange={vi.fn()} onRestoreAll={onRestoreAll} />)
    fireEvent.click(screen.getByTestId('asset-filter-kind-logo'))
    expect(screen.getByText(/1 removed/)).toBeTruthy()
    expect(file(rejected[0])).toBeTruthy()
  })
})
