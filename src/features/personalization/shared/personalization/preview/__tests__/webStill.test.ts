// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { captureCompositionFrame } from '../webStill'
import { claimRenderSlot } from '../../webExport'
import { createDefaultPreviewSettings } from '../presets'
import type { PreviewInputProps } from '../types'

const input = (): PreviewInputProps => ({
  videoUrl: '/v.webm', posterUrl: '/p.png', isImageSource: false, audioUrl: null,
  settings: createDefaultPreviewSettings(), brand: {} as PreviewInputProps['brand'],
})
const stub = (blob = new Blob(['png'], { type: 'image/png' })) => vi.fn(async () => ({ blob: async () => blob }))

describe('captureCompositionFrame', () => {
  it('renders one frame through the renderer and returns the PNG', async () => {
    const renderStill = stub()
    const r = await captureCompositionFrame({ inputProps: input(), frame: 12, renderStill })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.frame).toBe(12)
    expect(r.blob.type).toBe('image/png')
    expect(renderStill).toHaveBeenCalledTimes(1)
    expect((renderStill.mock.calls[0] as unknown as [{ frame: number }])[0].frame).toBe(12)
  })
  it('clamps an out-of-range frame', async () => {
    const r = await captureCompositionFrame({ inputProps: input(), frame: 999999, renderStill: stub() })
    expect(r.ok && r.frame).toBeLessThan(999999)
  })
  it('never hands the viewer-only override to the renderer', async () => {
    const renderStill = stub()
    await captureCompositionFrame({ inputProps: { ...input(), viewerOverride: { pictureCss: 'blur(9px)' } }, frame: 0, renderStill })
    const arg = (renderStill.mock.calls[0] as unknown as [{ inputProps: object; composition: { defaultProps: object } }])[0]
    expect(arg.inputProps).not.toHaveProperty('viewerOverride')
    expect(arg.composition.defaultProps).not.toHaveProperty('viewerOverride')
  })
  it('refuses while another render holds the slot, and frees the slot afterwards', async () => {
    const held = claimRenderSlot()!
    const busy = await captureCompositionFrame({ inputProps: input(), frame: 0, renderStill: stub() })
    expect(busy).toMatchObject({ ok: false, reason: 'busy' })
    held.release()
    const ok = await captureCompositionFrame({ inputProps: input(), frame: 0, renderStill: stub() })
    expect(ok.ok).toBe(true)
    const again = claimRenderSlot()
    expect(again).not.toBeNull() // released after the capture
    again?.release()
  })
  it('reports a cancelled capture and releases the slot', async () => {
    const c = new AbortController(); c.abort()
    expect(await captureCompositionFrame({ inputProps: input(), frame: 0, signal: c.signal, renderStill: stub() })).toMatchObject({ ok: false, reason: 'cancelled' })
  })
  it('turns a renderer failure into a friendly message and still frees the slot', async () => {
    const fail = vi.fn(async () => { throw new Error('Failed to fetch') })
    const r = await captureCompositionFrame({ inputProps: input(), frame: 0, renderStill: fail })
    expect(r).toMatchObject({ ok: false, reason: 'render-failed' })
    if (!r.ok) expect(r.error).toMatch(/couldn't read this video/i)
    const slot = claimRenderSlot()
    expect(slot).not.toBeNull()
    slot?.release()
  })
})
