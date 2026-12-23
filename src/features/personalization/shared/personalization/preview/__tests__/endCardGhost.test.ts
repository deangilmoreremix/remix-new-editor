import { describe, expect, it } from 'vitest'
import { Easing, interpolate } from 'remotion'
import { END_CARD_FADE_FRAMES, MAX_END_CARD_LOGO_DELAY, endCardFade, endCardGhostFrames, endCardGhostWindow, endCardLogoDelayFor } from '../endCard'
import { itemEntrance } from '../motion'
import { JOINT_VISIBLE } from '../placement/designCollision'
import { normalizePreviewSettings } from '../presets'

describe('end card fade: analytic', () => {
  it('endCardFade is the composition\'s easing at every frame', () => {
    for (let f = -3; f <= 20; f++) {
      const ref = interpolate(f, [0, END_CARD_FADE_FRAMES], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
      expect(endCardFade(f)).toBeCloseTo(ref, 10)
    }
  })

  it('at 30 fps exactly one frame (the 5th, index 4) is a ghost frame, peak 0.394, from the logo', () => {
    const g = endCardGhostFrames(30, 0)
    expect(g.frames).toEqual([4])
    expect(g.peak).toBeCloseTo(0.394, 3)
    expect(g.pieces).toEqual([0])
    expect(g.peak).toBeGreaterThan(JOINT_VISIBLE)
  })

  it('every frame of the window is evaluated (0 to 16), with the card and the beneath thing summing to one', () => {
    const rows = endCardGhostWindow(30, 0)
    expect(rows.map((r) => r.frame)).toEqual(Array.from({ length: END_CARD_FADE_FRAMES + 2 }, (_, i) => i))
    for (const r of rows) {
      expect(r.pieces).toHaveLength(4)
      for (const p of r.pieces) expect(p).toBeLessThanOrEqual(Math.min(1 - r.card + 1e-9, r.card * 1 + 1e-9))
    }
  })

  it('a delay of the logo clears every frame: the smallest delay found at 30 fps clears every frame, one frame less does not', () => {
    const d = endCardLogoDelayFor(30)
    expect(d).not.toBeNull()
    expect(endCardGhostFrames(30, d ?? 0).frames).toEqual([])
    if ((d ?? 0) > 0) expect(endCardGhostFrames(30, (d ?? 0) - 1).frames.length).toBeGreaterThan(0)
    expect(d).toBeLessThanOrEqual(MAX_END_CARD_LOGO_DELAY)
  })

  it.each([12, 24, 25, 30, 50, 60])('at %i fps a delay within the limit exists and clears the window; only the logo is ever a ghost', (fps) => {
    const g = endCardGhostFrames(fps, 0)
    for (const p of g.pieces) expect(p).toBe(0)
    const d = endCardLogoDelayFor(fps)
    expect(d).not.toBeNull()
    expect(endCardGhostFrames(fps, d ?? 0).frames).toEqual([])
  })

  it('the joint peak is the same number the product\'s own entrance gives (the final4 check)', () => {
    let peak = 0
    for (let f = 0; f <= 16; f++) for (let i = 0; i < 4; i++) peak = Math.max(peak, Math.min(1 - endCardFade(f), endCardFade(f) * itemEntrance(i, f, 30, 0).opacity))
    expect(endCardGhostFrames(30, 0).peak).toBeCloseTo(peak, 10)
  })
})

describe('endCardLogoDelay setting', () => {
  const base = { layers: [], showEndCard: true }
  it('is kept when valid (rounded, at most 12) and dropped otherwise, so saved projects load unchanged', () => {
    expect(normalizePreviewSettings({ ...base, endCardLogoDelay: 5 } as never).endCardLogoDelay).toBe(5)
    expect(normalizePreviewSettings({ ...base, endCardLogoDelay: 99 } as never).endCardLogoDelay).toBe(12)
    expect(normalizePreviewSettings({ ...base, endCardLogoDelay: 4.6 } as never).endCardLogoDelay).toBe(5)
    expect(normalizePreviewSettings({ ...base, endCardLogoDelay: -2 } as never).endCardLogoDelay).toBeUndefined()
    expect(normalizePreviewSettings({ ...base, endCardLogoDelay: 'x' } as never).endCardLogoDelay).toBeUndefined()
    expect(normalizePreviewSettings({ ...base } as never).endCardLogoDelay).toBeUndefined()
  })
})
