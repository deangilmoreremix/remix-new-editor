import { describe, expect, it } from 'vitest'
import { GIF_EXPORT_LIMITS, gifBlocker, planGifExport } from '../gifPlan'
import { GIF_MAX_WIDTH } from '../exportPrefs'
import { createDefaultPreviewSettings } from '../preview/presets'

describe('gif plan', () => {
  it('shares the width limit with the export preferences', () => {
    expect(GIF_MAX_WIDTH).toBe(GIF_EXPORT_LIMITS.maxWidth)
  })
  it('plans a short clip and refuses one over the frame cap', () => {
    const s = createDefaultPreviewSettings()
    expect(planGifExport(s, 150)).not.toBeNull()
    expect(planGifExport(s, 30 * 60)).toBeNull()
  })
  it('has no blocker for a plain short clip', () => {
    expect(gifBlocker({ ...createDefaultPreviewSettings(), durationInFrames: 90 })).toBeNull()
  })
  it('blocks library animations', () => {
    const s = { ...createDefaultPreviewSettings(), libraryAnimations: [{ id: 'x', startFrame: 0, durationInFrames: 30 }] } as never
    expect(gifBlocker(s)).toMatch(/\w/)
  })
})
