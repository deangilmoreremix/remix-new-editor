import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

// Real decoding needs a browser; here a picture "loads" when its address contains "ok" and fails otherwise.
vi.mock('../designerAssets', async (orig) => {
  const real = await orig<typeof import('../designerAssets')>()
  return { ...real, loadImage: vi.fn(async (src: string) => { if (!/ok/.test(src)) throw new Error('blocked'); const c = document.createElement('canvas'); c.width = 400; c.height = 300; return c as unknown as HTMLImageElement }) }
})
const discover = vi.fn()
vi.mock('../personalized/websiteDiscovery', async (orig) => ({ ...(await orig<typeof import('../personalized/websiteDiscovery')>()), discoverWebsitePictures: (...a: unknown[]) => discover(...a) }))
const download = vi.fn()
vi.mock('@ohb/shared/personalization/importDownload', () => ({ PUBLIC_DOWNLOAD_ROUTE: '/api/demo/download-image', downloadImagesForImport: (...a: unknown[]) => download(...a) }))

import PersonalizePanel from '../PersonalizePanel'
import { DiscoveryError } from '../personalized/websiteDiscovery'

const measure = (t: string, f: string) => t.length * Number(/(\d+)px/.exec(f)?.[1] ?? 16) * 0.55
const FOUND = [
  { url: 'https://nair.example/logo-ok.png', kind: 'logo' }, { url: 'https://nair.example/chair-ok.jpg', kind: 'product' },
  { url: 'https://nair.example/home-ok.webp', kind: 'reference' }, { url: 'https://nair.example/blocked.png', kind: 'other' },
]

async function open(website = 'nairdental.com') {
  render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={() => {}} initialData={{ website }} />)
  fireEvent.click(screen.getByRole('tab', { name: /Contact details/ }))
  return screen.getByTestId('website-pictures')
}
const find = async (box: HTMLElement) => { fireEvent.click(within(box).getByRole('button', { name: 'Find' })); await waitFor(() => expect(within(box).getByTestId('website-picture-list')).toBeTruthy()) }

beforeEach(() => { discover.mockReset(); download.mockReset(); localStorage.clear() })

describe('approving, rejecting and giving roles to found pictures', () => {
  it('hides a rejected picture, keeps it hidden after a new search, and can show it again', async () => {
    discover.mockResolvedValue(FOUND)
    const box = await open()
    await find(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture chair-ok\.jpg/ }))
    fireEvent.click(within(box).getByTestId('asset-reject'))
    expect(within(box).queryByRole('button', { name: /Picture chair-ok\.jpg/ })).toBeNull()
    expect(within(box).getByText(/Hidden pictures \(1\)/)).toBeTruthy()
    await find(box) // searching again must not bring it back
    expect(within(box).queryByRole('button', { name: /Picture chair-ok\.jpg/ })).toBeNull()
    fireEvent.click(within(box).getByTestId('asset-restore'))
    expect(within(box).getByRole('button', { name: /Picture chair-ok\.jpg/ })).toBeTruthy()
    expect(within(box).queryByTestId('asset-rejected')).toBeNull()
  })

  it('remembers the role a picture was approved for and shows it on the tile', async () => {
    discover.mockResolvedValue(FOUND)
    const box = await open()
    await find(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture chair-ok\.jpg/ }))
    fireEvent.click(within(box).getByRole('button', { name: 'Product photo' }))
    await waitFor(() => expect(screen.getByTestId('website-picture-done').textContent).toBe('Added as product photo.'))
    expect(within(box).getByRole('button', { name: /Picture chair-ok\.jpg/ }).textContent).toContain('Product photo')
    expect(JSON.parse(localStorage.getItem('smartvideo-thumb-roles-v1:site:nairdental.com') as string)['https://nair.example/chair-ok.jpg']).toBe('product')
  })

  it('offers your own logo as a destination and rejecting forgets an earlier role', async () => {
    discover.mockResolvedValue(FOUND)
    const box = await open()
    await find(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture logo-ok\.png/ }))
    fireEvent.click(within(box).getByRole('button', { name: 'Your logo' }))
    await waitFor(() => expect(screen.getByTestId('website-picture-done').textContent).toBe('Added as your logo.'))
    fireEvent.click(within(box).getByRole('button', { name: /Picture logo-ok\.png/ }))
    fireEvent.click(within(box).getByTestId('asset-reject'))
    expect(JSON.parse(localStorage.getItem('smartvideo-thumb-roles-v1:site:nairdental.com') as string)).toEqual({})
  })

  it('a picture used as a product photo reaches the layouts as a product, not a generic photo', async () => {
    discover.mockResolvedValue(FOUND)
    const onApply = vi.fn()
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={onApply} initialData={{ website: 'nairdental.com', businessName: 'Nair Dental' }} />)
    fireEvent.click(screen.getByRole('tab', { name: /Contact details/ }))
    const box = screen.getByTestId('website-pictures')
    await find(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture chair-ok\.jpg/ }))
    fireEvent.click(within(box).getByRole('button', { name: 'Product photo' }))
    await waitFor(() => expect(screen.getByTestId('website-picture-done').textContent).toBe('Added as product photo.'))
    fireEvent.click(screen.getByRole('tab', { name: /Choose a layout/ }))
    fireEvent.click(screen.getAllByRole('button', { name: /^Use / })[0])
    await waitFor(() => expect(onApply).toHaveBeenCalled())
    const data = onApply.mock.calls[0][1].data
    expect(data.productUrls).toEqual(['https://nair.example/chair-ok.jpg']); expect(data.photoUrls).toEqual([]); expect(data.serviceUrls).toEqual([])
  })
})
