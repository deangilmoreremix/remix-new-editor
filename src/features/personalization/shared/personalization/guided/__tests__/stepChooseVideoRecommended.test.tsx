// @vitest-environment jsdom
/**
 * "Recommended for this business" inside the real Your Video step: it appears only when the business is known,
 * picking from it sets the preview video, the chosen video is never replaced on its own, and the
 * "suited to this business" filter narrows the same gallery.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const { ctx } = vi.hoisted(() => ({
  ctx: {
    source: { sourceMedia: '/media/source-video.webm', poster: null, title: 'Source video', durationLabel: '10s' },
    previewVideo: { url: '/media/source-video.webm', poster: null, title: 'Source video', kind: 'source' } as { url: string; poster: string | null; title: string; kind: string; demoId?: string } | null,
    setPreviewVideo: vi.fn(),
    previewSettings: { fps: 30 },
    updatePreviewComposition: vi.fn(),
    sharedMediaEntries: [] as unknown[],
    clientForm: {} as Record<string, unknown>,
    discoveredProfile: null as unknown,
    discoveredAssets: [] as unknown[],
  },
}))
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))

import { StepChooseVideo } from '../StepChooseVideo'

const open = () => {
  render(<StepChooseVideo />)
  fireEvent.click(screen.getByRole('tab', { name: /AI Demos/i }))
}

beforeEach(() => {
  ctx.setPreviewVideo.mockClear()
  ctx.previewVideo = { url: '/media/source-video.webm', poster: null, title: 'Source video', kind: 'source' }
  ctx.clientForm = {}
  ctx.discoveredProfile = null
  ctx.discoveredAssets = []
})
afterEach(cleanup)

describe('Your Video: Recommended for this business', () => {
  it('shows nothing and no filter while the business is unknown', () => {
    open()
    expect(screen.queryByTestId('recommended-templates')).toBeNull()
    expect(screen.queryByTestId('recommended-none')).toBeNull()
    expect(screen.queryByTestId('demo-suited-filter')).toBeNull()
  })

  it('lists matching videos for a known business, each with a reason, and does not pick any by itself', () => {
    ctx.clientForm = { businessName: 'Bella Pizza', industry: 'restaurant', productService: 'pizza' }
    open()
    const panel = screen.getByTestId('recommended-templates')
    expect(panel.textContent).toMatch(/Recommended for Bella Pizza/)
    expect(panel.textContent).toMatch(/Made for Restaurants/)
    expect(ctx.setPreviewVideo).not.toHaveBeenCalled()
  })

  it('picking a recommendation sets that demo as the preview video', () => {
    ctx.clientForm = { businessName: 'Bella Pizza', industry: 'restaurant' }
    open()
    const use = screen.getAllByRole('button', { name: 'Use this video' })[0]
    fireEvent.click(use)
    expect(ctx.setPreviewVideo).toHaveBeenCalledTimes(1)
    expect(ctx.setPreviewVideo.mock.calls[0][0]).toMatchObject({ kind: 'demo' })
  })

  it('the suited-only filter narrows the gallery and clears with the other filters', () => {
    ctx.clientForm = { businessName: 'Bella Pizza', industry: 'restaurant' }
    open()
    const total = Number(/of (\d+) demos?/.exec(screen.getByTestId('demo-gallery-count').textContent ?? '')?.[1])
    fireEvent.click(screen.getByTestId('demo-suited-filter'))
    const narrowed = Number(/of (\d+) demos?/.exec(screen.getByTestId('demo-gallery-count').textContent ?? '')?.[1])
    expect(narrowed).toBeGreaterThan(0)
    expect(narrowed).toBeLessThan(total)
    fireEvent.click(screen.getByTestId('demo-clear-filters'))
    expect(Number(/of (\d+) demos?/.exec(screen.getByTestId('demo-gallery-count').textContent ?? '')?.[1])).toBe(total)
  })

  it('says there is no close match for a business nothing in the library fits', () => {
    ctx.clientForm = { businessName: 'Acme', industry: 'zzzxq widgets' }
    open()
    // Known business text but no niche keyword: nothing is ranked, and the panel does not pretend otherwise.
    expect(screen.queryByTestId('recommended-templates')).toBeNull()
    expect(screen.getByTestId('recommended-none').textContent).toMatch(/No video in the library is a close match/)
  })
})
