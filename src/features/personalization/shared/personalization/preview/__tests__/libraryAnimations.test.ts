import { describe, expect, it, vi } from 'vitest'
import { addLibraryAnimationsToVideo, brandPropsFor, hasLibraryAnimations, libraryAnimationLayers, normalizeLibraryAnimations } from '../libraryAnimations'

const exportModel = vi.fn()
vi.mock('../../../../../../lib/editor/remotion/exportClient.js', () => ({ exportModel: (...a: unknown[]) => exportModel(...a) }))

describe('library animations data', () => {
  it('drops malformed saved entries and keeps good ones', () => {
    expect(normalizeLibraryAnimations('x')).toBeUndefined()
    const out = normalizeLibraryAnimations([{ id: 'a', blockId: 'lt-clean-bar', startFrame: 12.4, durationInFrames: 0, props: { t1: 'Hi', bad: {} } }, { id: 'b' }, null])
    expect(out).toEqual([{ id: 'a', blockId: 'lt-clean-bar', title: 'lt-clean-bar', startFrame: 12, durationInFrames: 1, props: { t1: 'Hi' } }])
  })
  it('fills the first two text fields from the brand', () => {
    const props = brandPropsFor(
      [{ key: 't1', type: 'text', defaultValue: 'A' }, { key: 't2', type: 'text', defaultValue: 'B' }, { key: 'c', type: 'color', defaultValue: '#fff' }],
      { businessName: 'Acme', offer: '20% off' },
    )
    expect(props).toEqual({ t1: 'Acme', t2: '20% off', c: '#fff' })
  })
  it('knows when there is nothing to add', () => {
    expect(hasLibraryAnimations({})).toBe(false)
    expect(hasLibraryAnimations({ libraryAnimations: [{ id: 'a', blockId: 'x', title: 'x', startFrame: 0, durationInFrames: 30, props: {} }] })).toBe(true)
  })
})

describe('library animation layers and export pass', () => {
  const anim = { id: 'a1', blockId: 'lt-clean-bar', title: 'Clean bar', startFrame: 30, durationInFrames: 90, props: { t1: 'Acme Roofing' } }

  it('builds a timeline layer at the right frame with the customer text', async () => {
    const [layer] = await libraryAnimationLayers([anim], 30)
    expect(layer.from).toBe(30)
    expect(layer.durationInFrames).toBe(90)
    expect(JSON.stringify(layer)).toContain('Acme Roofing')
  })

  it('exports the finished video as the base layer with the animation on top', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:video')
    URL.revokeObjectURL = vi.fn()
    exportModel.mockResolvedValueOnce(new Blob(['x'], { type: 'video/mp4' }))
    const result = await addLibraryAnimationsToVideo(new Blob(['v']), { libraryAnimations: [anim], fps: 30 }, { width: 1280, height: 720, durationInFrames: 150 })
    expect(result.ok).toBe(true)
    const model = exportModel.mock.calls[0][0] as { layers: Array<{ id: string; kind: string; src?: string }> }
    expect(model.layers[0]).toMatchObject({ id: 'personalized-video', kind: 'video', src: 'blob:video' })
    expect(model.layers).toHaveLength(2)
  })

  it('reports a cancelled export as cancelled', async () => {
    const c = new AbortController()
    c.abort()
    const result = await addLibraryAnimationsToVideo(new Blob(['v']), { libraryAnimations: [anim], fps: 30 }, { width: 1280, height: 720, durationInFrames: 150 }, { signal: c.signal })
    expect(result).toMatchObject({ ok: false, reason: 'cancelled' })
  })
})
