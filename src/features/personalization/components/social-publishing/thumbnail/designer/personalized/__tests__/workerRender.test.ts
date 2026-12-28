import { describe, expect, it, vi } from 'vitest'
import { addLayer, createProject, makeTextLayer, updateLayer } from '../../model'

vi.mock('../../exportImage', () => ({ exportProject: vi.fn(async () => ({ blob: new Blob(['x']), type: 'image/png', width: 10, height: 10, dataUrl: 'data:,', scaledDown: false })) }))
import { exportProject } from '../../exportImage'
import { exportProjectPreferWorker, workerCanDraw, workerRenderSupported } from '../workerRender'

const withFont = (family: string) => {
  let p = createProject(1280, 720, {})
  p = addLayer(p, makeTextLayer(p, 'headline', 'Hi'))
  return updateLayer(p, p.layers[0].id, { fontFamily: family } as never)
}

describe('render worker', () => {
  it('draws in the worker only when the worker has every font the design uses', () => {
    expect(workerCanDraw(withFont('SV Anton, Impact, sans-serif'))).toBe(true)
    expect(workerCanDraw(withFont('Impact, Haettenschweiler, sans-serif'))).toBe(true)
    expect(workerCanDraw(withFont('Georgia, serif'))).toBe(true)
    expect(workerCanDraw(withFont('Inter, system-ui, sans-serif'))).toBe(false) // the page's own web font, unless the page has it loaded
    expect(workerCanDraw(withFont('Inter, system-ui, sans-serif'), true)).toBe(true)
    expect(workerCanDraw(withFont('"Uploaded Brand Font", sans-serif'), true)).toBe(false) // a brand font is never worker-safe
    expect(workerCanDraw(withFont('"Uploaded Brand Font", sans-serif'))).toBe(false) // only exists on the page
  })

  it('falls back to drawing on the page where workers or OffscreenCanvas are missing', async () => {
    expect(workerRenderSupported()).toBe(false) // the test environment has no OffscreenCanvas
    const out = await exportProjectPreferWorker(withFont('Georgia, serif'), {}, { format: 'image/png', maxBytes: null })
    expect(out.path).toBe('page')
    expect(exportProject).toHaveBeenCalled()
  })
})
