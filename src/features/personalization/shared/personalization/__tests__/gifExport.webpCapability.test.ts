// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportPersonalizedGif } from '../gifExport'
import { bulkAnimatedChoice } from '../bulkRenderQueue'
import { createDefaultPreviewSettings } from '../preview/presets'

afterEach(() => vi.restoreAllMocks())
const inputProps = () => ({ videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null, settings: createDefaultPreviewSettings(), brand: { businessName: '', headline: '', offer: '', cta: '' } }) as never

describe('animated WebP export (final27)', () => {
  it('says so before rendering anything when the browser canvas cannot save WebP', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => 'data:image/png;base64,AAAA')
    const renderFrames = vi.fn()
    const r = await exportPersonalizedGif({ inputProps: inputProps(), animated: 'webp', renderFrames: renderFrames as never })
    expect(r).toMatchObject({ ok: false, reason: 'unsupported-codec' })
    expect(r.ok === false && r.error).toMatch(/cannot save WebP/)
    expect(renderFrames).not.toHaveBeenCalled()
  })
  it('the GIF path does not need it', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => 'data:image/png;base64,AAAA')
    const r = await exportPersonalizedGif({ inputProps: inputProps(), animated: 'gif', renderFrames: (async () => { throw new Error('reached the renderer') }) as never })
    expect(r.ok === false && r.error).not.toMatch(/WebP/)
  })
})

describe('batch export follows the animated picture choice (final27)', () => {
  it('Animated WebP and GIF are passed on to the renderer, every other choice leaves the batch as it was', () => {
    expect(bulkAnimatedChoice('webp')).toEqual({ webp: true })
    expect(bulkAnimatedChoice('gif')).toEqual({ gif: true })
    for (const f of ['auto', 'mp4', 'webm']) expect(bulkAnimatedChoice(f)).toEqual({})
  })
})
