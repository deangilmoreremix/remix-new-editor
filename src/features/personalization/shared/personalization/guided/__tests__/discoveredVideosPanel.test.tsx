// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  setPreviewVideo: vi.fn(), setApprovedFootage: vi.fn(), fit: vi.fn(),
  productService: '' as string, previewVideo: null as any, approved: null as any,
  imp: vi.fn(), probe: vi.fn(),
}))
vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({
    clientForm: { productService: h.productService }, previewVideo: h.previewVideo, setPreviewVideo: h.setPreviewVideo,
    approvedFootage: h.approved, setApprovedFootage: h.setApprovedFootage, previewSettings: { width: 1080, height: 1920 }, fitPreviewToVideo: h.fit,
  }),
}))
vi.mock('../../videoImport', async (orig) => ({ ...(await orig<typeof import('../../videoImport')>()), importVideo: h.imp, probeVideo: h.probe }))

import { DiscoveredVideosPanel } from '../DiscoveredVideosPanel'

const src = { source_url: 'https://shop.example/' }
const vid = (o: Record<string, unknown>) => ({ video_id: 'v' + String(o.url).length, kind: 'direct', import_eligible: true, method: 'json-ld', confidence: 0.9, ...src, ...o })
const profile: any = {
  website: 'https://shop.example/', products: [{ name: 'Walnut desk', ...src }, { name: 'Oak shelf', ...src }],
  video_items: [
    vid({ url: 'https://shop.example/m/desk.mp4', title: 'Walnut desk demonstration', purpose: 'product_demo', product: 'Walnut desk', width: 1920, height: 1080 }),
    vid({ url: 'https://shop.example/m/shelf.mp4', title: 'Oak shelf demo', purpose: 'product_demo', product: 'Oak shelf' }),
    vid({ url: 'https://www.youtube.com/embed/abc', kind: 'embed', provider: 'youtube', import_eligible: false, title: 'Assembly walkthrough', purpose: 'service_demo', service: 'Assembly' }),
    vid({ url: 'https://shop.example/m/intro.mp4', title: 'Meet us', purpose: 'promotional' }),
  ],
}
const titles = () => screen.queryAllByTestId('video-row').map((r) => r.textContent ?? '')

beforeEach(() => { h.productService = ''; h.previewVideo = null; h.approved = null; Object.values(h).forEach((f) => typeof f === 'function' && (f as any).mockReset?.()); URL.revokeObjectURL = vi.fn() })
afterEach(() => cleanup())

describe('DiscoveredVideosPanel', () => {
  it('with a product chosen, lists that product\'s own demonstration and business footage, not the other product\'s', () => {
    h.productService = 'Oak shelf'
    render(<DiscoveredVideosPanel profile={profile} />)
    const t = titles().join(' | ')
    expect(t).toMatch(/Oak shelf demo/); expect(t).toMatch(/Meet us/)
    expect(t).not.toMatch(/Walnut desk demonstration/)
    expect(screen.getByTestId('video-recommendation').textContent).toMatch(/Suggested: Oak shelf demo/)
  })
  it('says so plainly when the chosen item has no demonstration, and calls business footage an alternative', () => {
    h.productService = 'Lamp'
    render(<DiscoveredVideosPanel profile={{ ...profile, products: [...profile.products, { name: 'Lamp', ...src }] }} />)
    expect(screen.getByTestId('video-recommendation').textContent).toMatch(/No demonstration of Lamp was found/)
    expect(titles().join(' ')).not.toMatch(/Oak shelf demo/)
  })
  it('keeps embedded videos reference-only: an Open link and no way to import them', () => {
    render(<DiscoveredVideosPanel profile={profile} />)
    fireEvent.click(screen.getByTestId('video-filter-service_demo'))
    const row = screen.getAllByTestId('video-row')[0]
    expect(row.textContent).toMatch(/reference only/i)
    expect(row.querySelector('[data-testid=video-use]')).toBeNull()
    expect(row.querySelector('a[target=_blank]')?.getAttribute('rel')).toBe('noopener noreferrer')
  })
  it('will not import until the customer confirms the right to use the video', () => {
    render(<DiscoveredVideosPanel profile={profile} />)
    const use = screen.getAllByTestId('video-use')[0] as HTMLButtonElement
    expect(use.disabled).toBe(true)
    fireEvent.click(screen.getAllByTestId('video-rights')[0])
    expect((screen.getAllByTestId('video-use')[0] as HTMLButtonElement).disabled).toBe(false)
  })
  it('imports into the source-footage role, probes it, fits the preview and records the approval', async () => {
    h.imp.mockResolvedValue({ ok: true, blob: new Blob(['x']), objectUrl: 'blob:desk', bytes: 1 })
    h.probe.mockResolvedValue({ playable: true, durationSeconds: 90, width: 1920, height: 1080, hasAudio: null })
    render(<DiscoveredVideosPanel profile={profile} />)
    fireEvent.click(screen.getByTestId('video-filter-all'))
    const row = screen.getAllByTestId('video-row').find((r) => /Walnut desk demonstration/.test(r.textContent ?? ''))!
    fireEvent.click(row.querySelector('[data-testid=video-rights]')!)
    await act(async () => { fireEvent.click(row.querySelector('[data-testid=video-use]')!) })
    await waitFor(() => expect(h.setPreviewVideo).toHaveBeenCalledWith({ url: 'blob:desk', poster: null, title: 'Walnut desk demonstration', kind: 'uploaded' }))
    expect(h.fit).toHaveBeenCalledWith('blob:desk', { durationSec: 90, aspectRatio: '1920:1080' })
    expect(h.setApprovedFootage).toHaveBeenCalledWith(expect.objectContaining({ title: 'Walnut desk demonstration', product: 'Walnut desk', rightsConfirmed: true, durationSeconds: 90, width: 1920 }))
  })
  it('shows an actionable message and changes nothing when the website blocks the import or the browser cannot play the file', async () => {
    h.imp.mockResolvedValueOnce({ ok: false, reason: 'blocked', message: 'This website does not allow its video to be copied from the browser. Use Upload.' })
    render(<DiscoveredVideosPanel profile={profile} />)
    fireEvent.click(screen.getByTestId('video-filter-all'))
    const row = screen.getAllByTestId('video-row')[0]
    fireEvent.click(row.querySelector('[data-testid=video-rights]')!)
    await act(async () => { fireEvent.click(row.querySelector('[data-testid=video-use]')!) })
    expect((await screen.findByTestId('video-import-error')).textContent).toMatch(/does not allow its video/)
    expect(h.setPreviewVideo).not.toHaveBeenCalled(); expect(h.setApprovedFootage).not.toHaveBeenCalled()
    h.imp.mockResolvedValueOnce({ ok: true, blob: new Blob(['x']), objectUrl: 'blob:bad', bytes: 1 }); h.probe.mockResolvedValueOnce({ playable: false, hasAudio: null, message: 'This browser cannot play this video (unsupported format).' })
    await act(async () => { fireEvent.click(row.querySelector('[data-testid=video-use]')!) })
    expect((await screen.findByTestId('video-import-error')).textContent).toMatch(/cannot play/)
    expect(h.setPreviewVideo).not.toHaveBeenCalled()
  })
  it('after a reload the approval remains and the footage can be brought in again without asking for rights again; Remove clears it', async () => {
    h.approved = { videoId: 'v' + 'https://shop.example/m/desk.mp4'.length, url: 'https://shop.example/m/desk.mp4', title: 'Walnut desk demonstration', purpose: 'product_demo', product: 'Walnut desk', sourceUrl: 'https://shop.example/', rightsConfirmed: true, approvedAt: '2026-01-01T00:00:00.000Z' }
    h.imp.mockResolvedValue({ ok: true, blob: new Blob(['x']), objectUrl: 'blob:again', bytes: 1 }); h.probe.mockResolvedValue({ playable: true, durationSeconds: 90, width: 1920, height: 1080, hasAudio: null })
    render(<DiscoveredVideosPanel profile={profile} />)
    expect(screen.getByTestId('approved-footage').textContent).toMatch(/Approved footage.*Walnut desk demonstration/)
    await act(async () => { fireEvent.click(screen.getByTestId('footage-reimport')) })
    await waitFor(() => expect(h.setPreviewVideo).toHaveBeenCalledWith(expect.objectContaining({ url: 'blob:again', kind: 'uploaded' })))
    fireEvent.click(screen.getByTestId('footage-remove'))
    expect(h.setApprovedFootage).toHaveBeenLastCalledWith(null)
  })
  it('shows a plain empty state when no videos were found', () => {
    render(<DiscoveredVideosPanel profile={{ website: 'https://a.example/' } as any} />)
    expect(screen.getByText(/published no videos/)).toBeTruthy()
  })
})
