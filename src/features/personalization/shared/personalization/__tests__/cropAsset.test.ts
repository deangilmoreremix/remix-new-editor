// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ load: vi.fn(), crop: vi.fn() }))
vi.mock('../backgroundRemoval/loadImageBlob', () => ({ loadImageBlob: h.load }))
vi.mock('../imageFit', () => ({ cropToAspect: h.crop }))

import { cropAssetToAspect, cropSourceUrl, CROP_MAX_SIDE } from '../cropAsset'

beforeEach(() => { h.load.mockReset(); h.crop.mockReset(); h.crop.mockResolvedValue('data:image/jpeg;base64,CROPPED') })

describe('cropAssetToAspect', () => {
  it('uses a data URL as it is, without downloading anything', async () => {
    const out = await cropAssetToAspect('data:image/png;base64,AAAA', '9:16')
    expect(h.load).not.toHaveBeenCalled()
    expect(h.crop).toHaveBeenCalledWith('data:image/png;base64,AAAA', '9:16', { maxSide: CROP_MAX_SIDE, type: 'image/jpeg', quality: 0.92 })
    expect(out).toBe('data:image/jpeg;base64,CROPPED')
  })
  it('reads a website image through the same download path background removal uses, then crops it', async () => {
    h.load.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
    const signal = new AbortController().signal
    await cropAssetToAspect('https://shop.example/a.jpg', '16:9', { signal, anonymous: true })
    expect(h.load).toHaveBeenCalledWith('https://shop.example/a.jpg', { signal, anonymous: true })
    const [dataUrl, aspect] = h.crop.mock.calls[0]
    expect(String(dataUrl)).toMatch(/^data:/)
    expect(aspect).toBe('16:9')
  })
  it('keeps the transparent edges of a cutout by saving it as PNG', async () => {
    await cropAssetToAspect('data:image/png;base64,AAAA', '1:1', { transparent: true })
    expect(h.crop).toHaveBeenCalledWith('data:image/png;base64,AAAA', '1:1', { maxSide: CROP_MAX_SIDE, type: 'image/png' })
  })
  it('returns nothing when the photo already has the shape, so no edit is saved', async () => {
    h.crop.mockImplementation(async (dataUrl: string) => dataUrl)
    expect(await cropAssetToAspect('data:image/png;base64,AAAA', '1:1')).toBeNull()
    h.load.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
    expect(await cropAssetToAspect('https://shop.example/a.jpg', '1:1')).toBeNull()
  })
  it('passes a failure on, so the viewer can say so', async () => {
    h.load.mockRejectedValue(new Error('This image could not be downloaded.'))
    await expect(cropAssetToAspect('https://shop.example/a.jpg', '4:5')).rejects.toThrow(/could not be downloaded/)
  })
})

describe('cropAssetToAspect and a caller that gave up', () => {
  it('saves nothing when the caller aborted while the photo was loading', async () => {
    const ctl = new AbortController()
    h.load.mockImplementation(async () => { ctl.abort(); return new Blob(['x'], { type: 'image/jpeg' }) })
    await expect(cropAssetToAspect('https://shop.example/a.jpg', '9:16', { signal: ctl.signal })).rejects.toBeTruthy()
    expect(h.crop).not.toHaveBeenCalled()
  })
  it('does not start when the caller had already aborted', async () => {
    const ctl = new AbortController(); ctl.abort()
    await expect(cropAssetToAspect('data:image/png;base64,AAAA', '9:16', { signal: ctl.signal })).rejects.toBeTruthy()
    expect(h.crop).not.toHaveBeenCalled()
  })
})

describe('cropAssetToAspect and a caller that gave up during the cut', () => {
  it('saves nothing when the caller aborted while the photo was being cut', async () => {
    const ctl = new AbortController()
    h.crop.mockImplementation(async () => { ctl.abort(); return 'data:image/jpeg;base64,CROPPED' })
    await expect(cropAssetToAspect('data:image/png;base64,AAAA', '9:16', { signal: ctl.signal })).rejects.toBeTruthy()
  })
})

describe('cropSourceUrl', () => {
  const base = { previewUrl: 'https://shop.example/a.jpg' }
  it('starts a first crop from the picture shown now', () => {
    expect(cropSourceUrl(base)).toBe('https://shop.example/a.jpg')
    expect(cropSourceUrl({ ...base, editedDataUrl: 'data:image/png;base64,EDIT' })).toBe('data:image/png;base64,EDIT')
  })
  it('starts a second crop from the untouched original, not from the earlier crop', () => {
    expect(cropSourceUrl({ ...base, originalPreviewUrl: 'https://shop.example/orig.jpg', editedDataUrl: 'data:image/jpeg;base64,CROP', editMetadata: { operation: 'crop' } }))
      .toBe('https://shop.example/orig.jpg')
  })
})
