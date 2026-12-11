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
    expect(onCrop).toHaveBeenCalledWith('a1')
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
  it('is not offered on a background-removed cutout, which has its own Restore Original', () => {
    mount(asset({ edited: true, editedDataUrl: 'data:image/png;base64,X', hasTransparency: true, editMetadata: { engine: 'bg0' } }), { onCrop: vi.fn() })
    expect(screen.queryByTestId('viewer-crop')).toBeNull()
  })
})
