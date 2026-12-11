// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { DiscoveredAsset } from '../types'
import { DiscoveredAssetLightbox } from '../DiscoveredAssetGrid'

const asset = (over: Partial<DiscoveredAsset> = {}): DiscoveredAsset => ({
  id: 'a1', sourceUrl: 'https://s.test/a.jpg', previewUrl: 'https://s.test/a.jpg', sourceType: 'website', category: 'product',
  recommended: true, selected: true, rejected: false, assignedSection: 'none', autoAssigned: false, ...over,
} as unknown as DiscoveredAsset)

const mount = (a: DiscoveredAsset, props: Partial<React.ComponentProps<typeof DiscoveredAssetLightbox>> = {}) =>
  render(<DiscoveredAssetLightbox assets={[a]} index={0} onIndexChange={() => {}} onClose={() => {}} onToggle={() => {}} onRemove={() => {}} {...props} />)

afterEach(cleanup)

describe('crop to the video shape in the viewer', () => {
  it('is not offered unless the page supplies it', () => {
    mount(asset())
    expect(screen.queryByTestId('viewer-crop')).toBeNull()
  })
  it('names the shape and crops the photo that is open, once while it works', async () => {
    let done: () => void = () => {}
    const onCrop = vi.fn(() => new Promise<void>((r) => { done = r }))
    mount(asset(), { onCrop, cropLabel: 'Crop to 9:16' })
    const btn = screen.getByTestId('viewer-crop') as HTMLButtonElement
    expect(btn.textContent).toBe('Crop to 9:16')
    fireEvent.click(btn)
    expect(onCrop).toHaveBeenCalledWith('a1', expect.any(AbortSignal))
    await waitFor(() => expect((screen.getByTestId('viewer-crop') as HTMLButtonElement).disabled).toBe(true))
    expect(screen.getByTestId('viewer-crop').textContent).toBe('Cropping…')
    fireEvent.click(screen.getByTestId('viewer-crop'))
    expect(onCrop).toHaveBeenCalledTimes(1)
    done()
    await waitFor(() => expect((screen.getByTestId('viewer-crop') as HTMLButtonElement).disabled).toBe(false))
  })
  it('says why when the photo cannot be cropped', async () => {
    const onCrop = vi.fn(async () => { throw new Error('This image could not be read.') })
    mount(asset(), { onCrop })
    fireEvent.click(screen.getByTestId('viewer-crop'))
    await waitFor(() => expect(screen.getByTestId('viewer-crop-error').textContent).toMatch(/could not be read/))
  })
  it('offers Restore Original only for a cropped photo, and restores through the same revert as other edits', () => {
    const onRevert = vi.fn()
    mount(asset(), { onCrop: vi.fn(), onRevert })
    expect(screen.queryByTestId('viewer-restore-crop')).toBeNull()
    cleanup()
    mount(asset({ edited: true, editedDataUrl: 'data:image/jpeg;base64,X', editMetadata: { operation: 'crop', engine: 'canvas' } }), { onCrop: vi.fn(), onRevert })
    fireEvent.click(screen.getByTestId('viewer-restore-crop'))
    expect(onRevert).toHaveBeenCalledWith('a1')
  })
  it('is not offered on a photo that was edited with AI, so restoring cannot drop that edit', () => {
    mount(asset({ edited: true, editedDataUrl: 'data:image/png;base64,X', editMetadata: { operation: 'edit', model: 'gpt-image' } }), { onCrop: vi.fn() })
    expect(screen.queryByTestId('viewer-crop')).toBeNull()
  })
  it('shows a failed crop only on the photo it failed for', async () => {
    let fail: (e: Error) => void = () => {}
    const onCrop = vi.fn(() => new Promise<void>((_, reject) => { fail = reject }))
    const two = [asset({ id: 'a1' }), asset({ id: 'a2', sourceUrl: 'https://s.test/b.jpg', previewUrl: 'https://s.test/b.jpg' })]
    const props = { assets: two, onIndexChange: () => {}, onClose: () => {}, onToggle: () => {}, onRemove: () => {}, onCrop }
    const { rerender } = render(<DiscoveredAssetLightbox {...props} index={0} />)
    fireEvent.click(screen.getByTestId('viewer-crop'))
    fail(new Error('This image could not be read.'))
    await waitFor(() => expect(screen.getByTestId('viewer-crop-error').textContent).toMatch(/could not be read/))
    rerender(<DiscoveredAssetLightbox {...props} index={1} />)
    expect(screen.queryByTestId('viewer-crop-error')).toBeNull()
    rerender(<DiscoveredAssetLightbox {...props} index={0} />)
    expect(screen.getByTestId('viewer-crop-error').textContent).toMatch(/could not be read/)
  })
  it('is not offered on a background-removed cutout, which has its own Restore Original', () => {
    mount(asset({ edited: true, editedDataUrl: 'data:image/png;base64,X', hasTransparency: true, editMetadata: { engine: 'bg0' } }), { onCrop: vi.fn() })
    expect(screen.queryByTestId('viewer-crop')).toBeNull()
  })
})

describe('a crop that is stopped on purpose', () => {
  const props = { onIndexChange: () => {}, onClose: () => {}, onToggle: () => {}, onRemove: () => {} }
  const start = (onCrop: (id: string, signal?: AbortSignal) => Promise<void>, assets = [asset()]) => {
    const view = render(<DiscoveredAssetLightbox assets={assets} index={0} {...props} onCrop={onCrop} />)
    fireEvent.click(screen.getByTestId('viewer-crop'))
    return view
  }
  it('is stopped when the viewer closes, and shows no error for it', async () => {
    let seen: AbortSignal | undefined
    const view = start((_id, signal) => new Promise<void>((_r, reject) => {
      seen = signal
      signal?.addEventListener('abort', () => reject(signal.reason ?? new Error('Aborted')))
    }))
    expect(seen?.aborted).toBe(false)
    view.unmount()
    expect(seen?.aborted).toBe(true)
  })
  it('is stopped when another photo is on screen, and that photo shows no error', async () => {
    let seen: AbortSignal | undefined
    const onCrop = (_id: string, signal?: AbortSignal) => new Promise<void>((_r, reject) => {
      seen = signal
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    })
    const two = [asset(), asset({ id: 'a2', previewUrl: 'https://s.test/b.jpg' })]
    const view = start(onCrop, two)
    expect(seen?.aborted).toBe(false)
    view.rerender(<DiscoveredAssetLightbox assets={two} index={1} {...props} onCrop={onCrop} />)
    expect(seen?.aborted).toBe(true)
    await waitFor(() => expect(screen.queryByTestId('viewer-crop-error')).toBeNull())
  })
  it('keeps going while the same photo stays open', async () => {
    let seen: AbortSignal | undefined
    let done: () => void = () => {}
    start((_id, signal) => new Promise<void>((r) => { seen = signal; done = r }))
    expect(seen?.aborted).toBe(false)
    done()
    await waitFor(() => expect((screen.getByTestId('viewer-crop') as HTMLButtonElement).disabled).toBe(false))
    expect(seen?.aborted).toBe(false)
  })
})
