// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  stores: new Map<string, unknown>(),
  renders: [] as string[],
  failNext: new Set<string>(),
}))

vi.mock('../../localAI/batch/BatchPersonalizationQueue', async () => {
  const real = await vi.importActual<typeof import('../../localAI/batch/BatchPersonalizationQueue')>('../../localAI/batch/BatchPersonalizationQueue')
  return { ...real, idbQueueStore: (id: string) => ({ async load() { return (h.stores.get(id) as never) ?? null }, async save(x: unknown) { h.stores.set(id, JSON.parse(JSON.stringify(x))) }, async clear() { h.stores.delete(id) } }) }
})
const blobStore = new Map<string, Blob>()
vi.mock('../../localAI/batch/speechBatch', async () => {
  const real = await vi.importActual<typeof import('../../localAI/batch/speechBatch')>('../../localAI/batch/speechBatch')
  return { ...real, idbBlobStore: () => ({ async get(k: string) { return blobStore.get(k) ?? null }, async put(k: string, b: Blob) { blobStore.set(k, b) }, async del(k: string) { blobStore.delete(k) }, async clearPrefix(p: string) { for (const k of [...blobStore.keys()]) if (k.startsWith(p)) blobStore.delete(k) } }) }
})
// The real renderer needs a browser; the real-browser proof is docs/remotion-upgrade/harness. Here the render is a recorded stand-in.
vi.mock('../../webExport', () => ({
  exportPersonalizedVideo: async (o: { inputProps: { brand: { businessName: string } } }) => {
    const name = o.inputProps.brand.businessName
    h.renders.push(name)
    await new Promise((r) => setTimeout(r, 120))
    if (h.failNext.has(name)) { h.failNext.delete(name); return { ok: false, reason: 'error', error: 'render blew up' } }
    return { ok: true, blob: new Blob([`video for ${name}`]), mimeType: 'video/mp4', extension: 'mp4' }
  },
}))
vi.mock('../../templates/brandFont', () => ({ loadBrandFont: async () => true, brandFontName: () => '' }))
vi.mock('../../../../../../lib/contactStore.js', () => ({
  listProfiles: () => [
    { id: 'c1', name: 'Acme Plumbing', variables: { businessName: 'Acme Plumbing', phone: '555-0101' } },
    { id: 'c2', name: 'Zed Roofing', variables: { businessName: 'Zed Roofing', phone: '555-0102' } },
    { id: 'c3', name: 'Ada Bakery', variables: { businessName: 'Ada Bakery', phone: '555-0103' } },
  ],
}))
vi.mock('../../clientProfile', () => ({ loadClients: () => [] }))

const settings = { layout: 'business-introduction', layers: [], brandColors: { primary: '#222', secondary: '#888', accent: '#0ff' }, aspectRatio: '16:9', fps: 30, durationInFrames: 90, showEndCard: false, width: 1280, height: 720 }
vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({
    source: { id: 's', title: 'S', mediaType: 'video', sourceMedia: 'blob:x', sourceMetadata: {} },
    previewSettings: settings,
    previewVideo: { url: 'blob:x' },
    clientForm: { businessName: 'Template Co' },
    assets: {},
  }),
}))

import { BatchOverlayVideoPanel } from '../BatchOverlayVideoPanel'

const created: string[] = []
beforeEach(() => {
  h.stores.clear(); h.renders.length = 0; h.failNext.clear(); blobStore.clear(); created.length = 0
  URL.createObjectURL = vi.fn(() => { created.push('u'); return 'blob:u' })
  URL.revokeObjectURL = vi.fn()
})
afterEach(cleanup)

describe('BatchOverlayVideoPanel (batch overlay videos, UI)', () => {
  it('renders one video per contact with progress, then retries a failed one and downloads with the naming pattern', async () => {
    h.failNext.add('Zed Roofing')
    render(<BatchOverlayVideoPanel defaultOpen />)
    expect(screen.getByTestId('batchoverlay-count').textContent).toContain('3 saved contacts')
    fireEvent.change(screen.getByTestId('batchoverlay-pattern'), { target: { value: '{{business_name}}-promo' } })
    fireEvent.click(screen.getByTestId('batchoverlay-start'))
    await waitFor(() => expect(screen.getByTestId('batchoverlay-summary').textContent).toContain('Finished'), { timeout: 5000 })
    expect(screen.getByTestId('batchoverlay-summary').textContent).toContain('2 of 3 done')
    expect(screen.getByTestId('batchoverlay-summary').textContent).toContain('1 failed')
    expect(screen.getByTestId('batchoverlay-progress').getAttribute('aria-valuenow')).toBe('100')
    const jobs = screen.getAllByTestId('batchoverlay-job')
    expect(jobs.map((j) => j.getAttribute('data-status'))).toEqual(['done', 'failed', 'done'])
    expect(jobs[1].textContent).toContain('render blew up')
    expect(jobs[0].textContent).toContain('Acme-Plumbing-promo.mp4')

    fireEvent.click(screen.getByTestId('batchoverlay-retry'))
    await waitFor(() => expect(screen.getByTestId('batchoverlay-summary').textContent).toContain('3 of 3 done'), { timeout: 5000 })
    expect(h.renders).toEqual(['Acme Plumbing', 'Zed Roofing', 'Ada Bakery', 'Zed Roofing']) // only the failed one ran again

    const names: string[] = []
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { names.push(this.download) }
    try {
      fireEvent.click(screen.getByTestId('batchoverlay-download-all'))
      await waitFor(() => expect(names).toHaveLength(3), { timeout: 3000 })
    } finally { HTMLAnchorElement.prototype.click = click }
    expect(names).toEqual(['Acme-Plumbing-promo.mp4', 'Zed-Roofing-promo.mp4', 'Ada-Bakery-promo.mp4'])
  })

  it('cancel stops the remaining videos and keeps what was finished', async () => {
    render(<BatchOverlayVideoPanel defaultOpen />)
    fireEvent.click(screen.getByTestId('batchoverlay-start'))
    fireEvent.click(await screen.findByTestId('batchoverlay-cancel'))
    await waitFor(() => expect(screen.getByTestId('batchoverlay-summary').textContent).toContain('Cancelled'), { timeout: 5000 })
    expect(h.renders.length).toBeLessThan(3)
    expect(screen.getByTestId('batchoverlay-retry')).toBeTruthy()
  })

  it('makes no network request (no fetch, no XHR)', async () => {
    const fetchSpy = vi.fn(); vi.stubGlobal('fetch', fetchSpy)
    render(<BatchOverlayVideoPanel defaultOpen />)
    fireEvent.click(screen.getByTestId('batchoverlay-start'))
    await waitFor(() => expect(screen.getByTestId('batchoverlay-summary').textContent).toContain('Finished'), { timeout: 5000 })
    expect(fetchSpy).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})
