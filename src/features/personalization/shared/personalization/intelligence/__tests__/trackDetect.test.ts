import { describe, expect, it, vi } from 'vitest'
import { detectTrackFrames, trackSampleTimes } from '../trackDetect'

const frame = { width: 640, height: 360, data: new Uint8ClampedArray(4) }
const det = (label: string, score: number, x: number) => ({ label, score, box: { xmin: x, ymin: 0.2, xmax: x + 0.2, ymax: 0.9 } })

describe('track sampling and detection', () => {
  it('samples about every 0.75 s within 8-40 frames', () => {
    expect(trackSampleTimes(3)).toHaveLength(8); expect(trackSampleTimes(30)).toHaveLength(40); expect(trackSampleTimes(12)).toHaveLength(16); expect(trackSampleTimes(0)).toEqual([0])
  })
  it('keeps all candidates of the dominant subject kind, drops weak and non-subject detections', async () => {
    const seq = [[det('person', 0.9, 0.1), det('person', 0.8, 0.6), det('chair', 0.99, 0.4)], [det('person', 0.9, 0.12), det('dog', 0.7, 0.7)], [det('person', 0.3, 0.1)]]
    let i = 0
    const out = await detectTrackFrames({ times: [0, 1, 2], grab: async () => frame, detect: async () => seq[i++]!.map((d) => d) })
    expect(out.ok && out.label).toBe('person')
    if (!out.ok) return
    expect(out.src).toEqual({ w: 640, h: 360 })
    expect(out.frames.map((f) => f.rects.length)).toEqual([2, 1, 0])   // chair/dog excluded; 0.3 is below the confidence floor
  })
  it('reports unreadable frames and empty results distinctly', async () => {
    expect(await detectTrackFrames({ times: [0, 1], grab: async () => null, detect: async () => [] })).toEqual({ ok: false, reason: 'no-frames' })
    expect(await detectTrackFrames({ times: [0], grab: async () => frame, detect: async () => [det('person', 0.2, 0.1)] })).toEqual({ ok: false, reason: 'nothing-found' })
  })
  it('stops at once when cancelled', async () => {
    const ac = new AbortController(); const grab = vi.fn(async () => { ac.abort(); return frame })
    await expect(detectTrackFrames({ times: [0, 1, 2], grab, detect: async () => [], signal: ac.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(grab).toHaveBeenCalledTimes(1)
  })
})
