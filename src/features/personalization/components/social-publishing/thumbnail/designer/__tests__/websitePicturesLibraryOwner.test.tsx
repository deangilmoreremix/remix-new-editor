import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import WebsitePictures from '../WebsitePictures'

// A library whose raw state holds another user's picture, while the owner-filtered selector returns only the current user's.
vi.mock('../../../../../../../components/personalize/assetLibraryStore.js', () => {
  const mine = { id: 'a1', role: 'logo', name: 'My logo', url: 'https://mine.example/logo.png' }
  const theirs = { id: 'a2', role: 'logo', name: 'Someone elses logo', url: 'https://theirs.example/logo.png', ownerId: 'user_other' }
  return {
    assetLibraryStore: {
      getState: () => ({ assets: [mine, theirs] }),
      getAssets: () => [mine],
      subscribe: () => () => {},
    },
  }
})
vi.mock('../personalized/websiteDiscovery', () => ({ discoverWebsitePictures: vi.fn().mockResolvedValue([]), DISCOVERY_ENDPOINT: '', MAX_PICTURES: 60, SIGN_IN_MESSAGE: 'Sign in', EXPIRED_MESSAGE: 'Expired', DiscoveryError: class extends Error {} }))

describe('Find pictures: asset library owner filter', () => {
  it('lists only the signed-in owner’s library pictures, never another user’s', async () => {
    render(<WebsitePictures website="" slots={[{ key: 'logoUrl', label: 'Business logo', suggestFor: ['logo'] }]} onUse={vi.fn()} />)
    const box = screen.getByTestId('website-pictures')
    await waitFor(() => expect(within(box).getByText(/From your asset library \(1\)/)).toBeTruthy())
    expect(within(box).queryByText(/Someone elses logo/)).toBeNull()
    expect(box.innerHTML).not.toContain('theirs.example')
  })
})
