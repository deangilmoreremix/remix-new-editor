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

beforeEach(() => { discover.mockReset(); download.mockReset() })

describe('Find pictures in the designer', () => {
  it('searches the website typed in the contact details and lists what it finds by kind', async () => {
    discover.mockResolvedValue(FOUND)
    const box = await open()
    expect((within(box).getByRole('textbox', { name: /website to search/i }) as HTMLInputElement).value).toBe('nairdental.com')
    await find(box)
    expect(discover.mock.calls[0][0]).toBe('nairdental.com')
    for (const heading of [/Logos \(1\)/, /Products \(1\)/, /Brand and page pictures \(1\)/, /Other images \(1\)/]) expect(within(box).getByText(heading)).toBeTruthy()
  })

  it('puts a picked picture in the chosen slot, which then counts as filled', async () => {
    discover.mockResolvedValue(FOUND)
    const box = await open()
    await find(box)
    expect(within(box).queryByTestId('website-picture-slots')).toBeNull()
    fireEvent.click(within(box).getByRole('button', { name: /Picture logo-ok\.png/ }))
    fireEvent.click(within(box).getByRole('button', { name: 'Business logo' }))
    await waitFor(() => expect(screen.getByTestId('website-picture-done').textContent).toBe('Added as business logo.'))
    expect(within(box).getByRole('button', { name: 'Business logo ✓' })).toBeTruthy()
    expect(screen.getByText(/Business logo ✓/, { selector: 'label' })).toBeTruthy()
    expect(download).not.toHaveBeenCalled()
  })

  it('brings in a picture the site will not share through the app\'s own download route', async () => {
    discover.mockResolvedValue(FOUND)
    download.mockResolvedValue({ ok: true, results: [{ ok: true, url: 'https://nair.example/blocked.png', dataUrl: 'data:image/png;base64,ok' }] })
    const box = await open()
    await find(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture blocked\.png/ }))
    fireEvent.click(within(box).getByRole('button', { name: 'Website screenshot' }))
    await waitFor(() => expect(screen.getByTestId('website-picture-done').textContent).toBe('Added as website screenshot.'))
    expect(download).toHaveBeenCalledWith(['https://nair.example/blocked.png'])
  })

  it('says so, and leaves the slot empty, when a picture cannot be brought in', async () => {
    discover.mockResolvedValue(FOUND)
    download.mockResolvedValue({ ok: false, error: 'Download failed', results: [] })
    const box = await open()
    await find(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture blocked\.png/ }))
    fireEvent.click(within(box).getByRole('button', { name: 'Business photo' }))
    await waitFor(() => expect(within(box).getByRole('alert').textContent).toMatch(/could not be brought in as the business photo.*Upload it instead/))
    expect(within(box).getByRole('button', { name: 'Business photo' })).toBeTruthy()
    expect(within(box).queryByTestId('website-picture-done')).toBeNull()
  })

  it('shows the reason a search failed, such as being signed out', async () => {
    discover.mockRejectedValue(new DiscoveryError('Sign in to find pictures from a website.'))
    const box = await open()
    fireEvent.click(within(box).getByRole('button', { name: 'Find' }))
    await waitFor(() => expect(within(box).getByRole('alert').textContent).toBe('Sign in to find pictures from a website.'))
    expect(within(box).queryByTestId('website-picture-list')).toBeNull()
  })

  it('says when a site has no pictures, and does not offer to search an empty address', async () => {
    discover.mockResolvedValue([])
    const box = await open('')
    expect((within(box).getByRole('button', { name: 'Find' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(within(box).getByRole('textbox', { name: /website to search/i }), { target: { value: 'empty.example' } })
    fireEvent.click(within(box).getByRole('button', { name: 'Find' }))
    await waitFor(() => expect(within(box).getByText(/No pictures were found on that website/)).toBeTruthy())
  })

  it('lists pictures already saved in the asset library next to the website results', async () => {
    discover.mockResolvedValue([])
    // @ts-expect-error plain JS module
    const lib = await import('../../../../../../../components/personalize/assetLibraryStore.js')
    const asset = lib.assetLibraryStore.addAsset({ role: 'logo', name: 'Saved logo', url: 'https://saved.example/logo-ok.png' })
    try {
      const box = await open()
      await waitFor(() => expect(within(box).getByText(/From your asset library \(1\)/)).toBeTruthy())
      fireEvent.click(within(box).getByRole('button', { name: /Picture Saved logo/ }))
      fireEvent.click(within(box).getByRole('button', { name: 'Business logo' }))
      await waitFor(() => expect(screen.getByTestId('website-picture-done').textContent).toBe('Added as business logo.'))
    } finally { lib.assetLibraryStore.removeAsset(asset.id) }
  })

  it('refuses a copy that came from the public, signed-out download route', async () => {
    discover.mockResolvedValue(FOUND)
    download.mockResolvedValue({ ok: true, results: [{ ok: true, url: 'https://nair.example/blocked.png', dataUrl: 'data:image/png;base64,ok', route: '/api/demo/download-image' }] })
    const box = await open()
    await find(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture blocked\.png/ }))
    fireEvent.click(within(box).getByRole('button', { name: 'Business logo' }))
    await waitFor(() => expect(within(box).getByRole('alert').textContent).toMatch(/could not be brought in/))
    expect(within(box).queryByRole('button', { name: 'Business logo ✓' })).toBeNull()
  })

  it('does not show Cancel as an error', async () => {
    let reject: (e: Error) => void = () => {}
    discover.mockImplementation((_a: string, o: { signal: AbortSignal }) => new Promise((_res, rej) => { reject = rej; o.signal.addEventListener('abort', () => rej(new DiscoveryError('Search cancelled.'))) }))
    const box = await open()
    fireEvent.click(within(box).getByRole('button', { name: 'Find' }))
    await waitFor(() => expect(within(box).getByRole('button', { name: 'Cancel' })).toBeTruthy())
    fireEvent.click(within(box).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(within(box).queryByRole('button', { name: 'Cancel' })).toBeNull())
    expect(within(box).queryByRole('alert')).toBeNull()
    reject(new Error('late'))
  })

  it('drops the selection when the selected picture turns out to be broken', async () => {
    discover.mockResolvedValue(FOUND)
    const box = await open()
    await find(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture logo-ok\.png/ }))
    expect(within(box).getByTestId('website-picture-slots')).toBeTruthy()
    fireEvent.error(within(box).getByRole('button', { name: /Picture logo-ok\.png/ }).querySelector('img') as HTMLImageElement)
    await waitFor(() => expect(within(box).queryByTestId('website-picture-slots')).toBeNull())
  })
})
