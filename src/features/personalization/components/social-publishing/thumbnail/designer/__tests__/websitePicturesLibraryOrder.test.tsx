import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import WebsitePictures from '../WebsitePictures'

// 65 saved pictures, appended oldest first (as the store does). The newest must be the ones that show.
vi.mock('../../../../../../../components/personalize/assetLibraryStore.js', () => {
  const assets = Array.from({ length: 65 }, (_, i) => ({
    id: `a${i}`, role: 'product', name: `Picture ${i}`, url: `https://shop.example/p${i}.png`, createdAt: 1_700_000_000_000 + i * 1000,
  }))
  return { assetLibraryStore: { getState: () => ({ assets }), getAssets: () => assets, subscribe: () => () => {} } }
})
vi.mock('../personalized/websiteDiscovery', () => ({ discoverWebsitePictures: vi.fn().mockResolvedValue([]), DISCOVERY_ENDPOINT: '', MAX_PICTURES: 60, SIGN_IN_MESSAGE: 'Sign in' }))

describe('Find pictures: asset library cap', () => {
  it('keeps the latest 60 pictures, not the earliest', async () => {
    render(<WebsitePictures website="" slots={[{ key: 'productUrl', label: 'Product', suggestFor: ['product'] }]} onUse={vi.fn()} />)
    const box = screen.getByTestId('website-pictures')
    await waitFor(() => expect(within(box).getByText(/From your asset library \(latest 60\)/)).toBeTruthy())
    expect(box.innerHTML).toContain('shop.example/p64.png')
    expect(box.innerHTML).not.toContain('shop.example/p0.png')
    expect(box.innerHTML).not.toContain('shop.example/p4.png')
  })
})
