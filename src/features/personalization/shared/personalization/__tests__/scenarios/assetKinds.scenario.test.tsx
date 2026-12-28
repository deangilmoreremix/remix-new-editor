// @vitest-environment jsdom
/**
 * Scenario: a website with every kind of picture, as the worker really returned it (fixtures/asset-kinds-worker.json is the
 * output of services/scrapling-worker/tests/test_asset_kinds.py), carried through the app: the server mapping, the Asset Finder's
 * groups, and the choices the personalization plan makes from them.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import fixture from '../fixtures/asset-kinds-worker.json'
import { normalizeBeamResult } from '../../../../../../../netlify/functions/_personalization/src/server/discoveryBeamPoll'
import { DiscoveredAssetGrid } from '../../DiscoveredAssetGrid'
import { rankLogos, spokespersonCandidates } from '../../personalizationPlan'
import type { DiscoveredAsset } from '../../types'

vi.mock('@bg0/browser', () => ({ removeBackground: vi.fn(), getBrowserCapabilities: vi.fn() }))
afterEach(cleanup)

const assets = (normalizeBeamResult(fixture as never) as { discoveredAssets: DiscoveredAsset[] }).discoveredAssets
const named = (file: string) => assets.find((a) => a.sourceUrl.endsWith(`/${file}`))!

describe('every kind of picture the worker found reaches the app intact', () => {
  it('keeps kind, subtype, page, caption, size and scores for each picture', () => {
    expect(assets).toHaveLength(22)
    const owner = named('owner-john-smith.jpg')
    expect(owner).toMatchObject({ category: 'team', subtype: 'owner', sourcePage: 'https://acme.example/', altText: 'John Smith, owner and founder' })
    expect(owner.reason).toMatch(/owner/)
    expect(owner.qualityScore).toBeGreaterThan(0)
    expect(owner.relevanceScore).toBeGreaterThan(0)
    expect(named('logo.png')).toMatchObject({ width: 600, height: 200, orientation: 'landscape' })
    expect(named('pic0.jpg')).toMatchObject({ category: 'completed_work', sourcePage: 'https://acme.example/gallery' })
  })
})

describe('the Asset Finder groups them', () => {
  const handlers = { onToggle: vi.fn(), onRemove: vi.fn(), onCategoryChange: vi.fn(), onEdit: vi.fn() }
  const counts = () => Object.fromEntries(Array.from(document.querySelectorAll('[data-group]')).map((n) => [n.getAttribute('data-group'), n.querySelectorAll('img').length]))

  it('lists logos as logos, and promotional, lifestyle and background pictures as brand pictures instead of logos', () => {
    render(<DiscoveredAssetGrid variant="simple" assets={assets} {...handlers} />)
    expect(counts()).toMatchObject({ logos: 5, brand: 3, people: 3, places: 5 })
  })
  it('lists products, services and gallery work together', () => {
    render(<DiscoveredAssetGrid variant="simple" assets={assets} {...handlers} />)
    expect(counts().products).toBe(2 + 1 + 3)
  })
})

describe('the personalization choices made from them', () => {
  it('proposes the large transparent logo first and keeps a white-on-dark logo as an alternative, not the default', () => {
    const order = rankLogos(assets).map((a) => a.sourceUrl.split('/').pop())
    expect(order[0]).toBe('logo-transparent.png')
    expect(order.indexOf('logo.png')).toBeLessThan(order.indexOf('logo-white-horizontal.svg'))
    expect(order[order.length - 1]).toBe('logo-icon.png')
  })
  it('offers the owner, the spokesperson and the team as people, never choosing one for the video', () => {
    expect(spokespersonCandidates(assets).map((c) => c.label.split(' · ')[0]).sort()).toEqual(['Owner', 'Spokesperson', 'Team'])
  })
})
