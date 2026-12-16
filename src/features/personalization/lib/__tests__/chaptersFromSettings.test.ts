import { describe, expect, it } from 'vitest'
import { chaptersFromSettings } from '../chaptersFromSettings'
import { DESIGN_SLOT_LAYER_IDS } from '../../shared/personalization/preview/types'

const scene = (id: string, frames: number) => ({ id, kind: 'design', visible: true, startFrame: 0, endFrame: frames - 1 })
const base = (over: Record<string, unknown> = {}) => ({ fps: 30, durationInFrames: 300, layers: [{ id: 'end', kind: 'endCard', visible: true }], ...over })

describe('chaptersFromSettings', () => {
  it('gives none unless the result is the rendered composition', () => {
    expect(chaptersFromSettings(base(), { rendered: false })).toEqual([])
    expect(chaptersFromSettings(undefined, { rendered: true })).toEqual([])
    expect(chaptersFromSettings({ ...base(), fps: 0 }, { rendered: true })).toEqual([])
  })
  it('marks the video and its end card when there are no scenes', () => {
    const list = chaptersFromSettings(base(), { rendered: true })
    // 300 frames at 30 fps: the end card is the last 20 % (60 frames) = from 8 s
    expect(list).toEqual([{ startMs: 0, title: 'Video' }, { startMs: 8000, title: 'End card' }])
  })
  it('offsets everything by the opening scene and adds the closing scene after the video', () => {
    const settings = base({ layers: [scene(DESIGN_SLOT_LAYER_IDS.intro, 60), scene(DESIGN_SLOT_LAYER_IDS.outro, 90), { id: 'end', kind: 'endCard', visible: true }] })
    expect(chaptersFromSettings(settings, { rendered: true })).toEqual([
      { startMs: 0, title: 'Intro' },
      { startMs: 2000, title: 'Video' },
      { startMs: 10000, title: 'End card' },
      { startMs: 12000, title: 'Closing scene' },
    ])
  })
  it('has no chapters when there is only the video (a single chapter is not a list)', () => {
    expect(chaptersFromSettings(base({ layers: [] }), { rendered: true })).toEqual([])
    expect(chaptersFromSettings(base({ layers: [{ id: 'end', kind: 'endCard', visible: false }] }), { rendered: true })).toEqual([])
  })
})
