import { describe, expect, it } from 'vitest'
import { getExportRenderScale, withExportRenderScale } from '../designs/webExportCompat/exportRenderScale'

describe('export render scale (slice masonry2)', () => {
  it('is 1 outside an export and during one at scale 1', async () => {
    expect(getExportRenderScale()).toBe(1)
    await withExportRenderScale(1, async () => { expect(getExportRenderScale()).toBe(1) })
    await withExportRenderScale(undefined, async () => { expect(getExportRenderScale()).toBe(1) })
  })

  it('carries the export Scale (0.5 and 2) while the render runs and restores it afterwards', async () => {
    const out = await withExportRenderScale(2, async () => getExportRenderScale())
    expect(out).toBe(2)
    expect(getExportRenderScale()).toBe(1)
    await withExportRenderScale(0.5, async () => { expect(getExportRenderScale()).toBe(0.5) })
    expect(getExportRenderScale()).toBe(1)
  })

  it('restores the scale when the render throws, and ignores a scale that is not a positive number', async () => {
    await expect(withExportRenderScale(2, async () => { throw new Error('render failed') })).rejects.toThrow('render failed')
    expect(getExportRenderScale()).toBe(1)
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      await withExportRenderScale(bad, async () => { expect(getExportRenderScale()).toBe(1) })
    }
  })

  it('nests: an inner render sets its own scale and gives it back', async () => {
    await withExportRenderScale(2, async () => {
      await withExportRenderScale(0.5, async () => { expect(getExportRenderScale()).toBe(0.5) })
      expect(getExportRenderScale()).toBe(2)
    })
  })
})
