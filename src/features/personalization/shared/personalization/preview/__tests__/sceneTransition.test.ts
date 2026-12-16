import { describe, it, expect } from 'vitest'
import { MAX_SCENE_TRANSITION_FRAMES, SCENE_TRANSITIONS, normalizeSceneTransition, sceneTransitionFrames, sceneTransitionProgress } from '../sceneTransition'
import { createDefaultPreviewSettings, normalizePreviewSettings, totalDurationInFrames } from '../presets'
import { videoGainAt } from '../audioMix'

describe('scene transition settings', () => {
  it('lists the @remotion/transitions presentations used', () => {
    expect(SCENE_TRANSITIONS.map((t) => t.id)).toEqual(['fade', 'slide', 'wipe', 'clock-wipe', 'iris'])
  })
  it('normalizes saved data and drops junk', () => {
    expect(normalizeSceneTransition(undefined)).toBeUndefined()
    expect(normalizeSceneTransition({ id: 'cube' })).toBeUndefined()
    // 3D presentations are not exportable by the web renderer, so they are not accepted.
    expect(normalizeSceneTransition({ id: 'flip' })).toBeUndefined()
    expect(normalizeSceneTransition({ id: 'iris', durationFrames: 9999, timing: 'spring' })).toEqual({ id: 'iris', durationFrames: MAX_SCENE_TRANSITION_FRAMES, timing: 'spring' })
    expect(normalizeSceneTransition({ id: 'fade' })).toEqual({ id: 'fade', durationFrames: 15, timing: 'linear' })
  })
  it('a project saved without one has none; one with it round-trips', () => {
    const s = createDefaultPreviewSettings({ aspectRatio: '16:9', showEndCard: false })
    expect(normalizePreviewSettings(JSON.parse(JSON.stringify(s))).sceneTransition).toBeUndefined()
    const back = normalizePreviewSettings(JSON.parse(JSON.stringify({ ...s, sceneTransition: { id: 'wipe', durationFrames: 20, timing: 'linear' } })))
    expect(back.sceneTransition).toEqual({ id: 'wipe', durationFrames: 20, timing: 'linear' })
  })
})

describe('transition frames and progress', () => {
  const t = { id: 'fade', durationFrames: 30, timing: 'linear' } as const
  it('only applies on a side that has a scene and never exceeds half the video', () => {
    expect(sceneTransitionFrames(undefined, { intro: 90, outro: 90 }, 300)).toEqual({ intro: 0, outro: 0 })
    expect(sceneTransitionFrames(t, { intro: 90, outro: 0 }, 300)).toEqual({ intro: 30, outro: 0 })
    expect(sceneTransitionFrames(t, { intro: 0, outro: 0 }, 300)).toEqual({ intro: 0, outro: 0 })
    expect(sceneTransitionFrames(t, { intro: 90, outro: 90 }, 40)).toEqual({ intro: 20, outro: 20 })
  })
  it('progress runs 0..1 monotonically and is deterministic', () => {
    for (const timing of ['linear', 'spring'] as const) {
      const spec = { ...t, timing }
      let prev = -1
      for (let f = -3; f <= 40; f++) {
        const p = sceneTransitionProgress(spec, 30, f, 30)
        expect(p).toBeGreaterThanOrEqual(0)
        expect(p).toBeLessThanOrEqual(1)
        expect(p).toBeGreaterThanOrEqual(prev - 1e-9)
        expect(sceneTransitionProgress(spec, 30, f, 30)).toBe(p)
        prev = p
      }
      expect(sceneTransitionProgress(spec, 30, 0, 30)).toBe(0)
      expect(sceneTransitionProgress(spec, 30, 30, 30)).toBe(1)
    }
    expect(sceneTransitionProgress(t, 30, 15, 30)).toBeCloseTo(0.5, 6)
  })
})

describe('audio continuity across scene transitions', () => {
  it('a transition never changes the project length or the video sound gain at any frame', () => {
    const base = createDefaultPreviewSettings({ aspectRatio: '16:9', showEndCard: false })
    const withT = { ...base, sceneTransition: { id: 'iris', durationFrames: 40, timing: 'spring' as const } }
    // The scene is held over the video; nothing is cut or shifted, so the length and the soundtrack's gain are unchanged.
    expect(totalDurationInFrames(withT)).toBe(totalDurationInFrames(base))
    for (let f = 0; f < base.durationInFrames; f++) expect(videoGainAt(withT, f)).toBe(videoGainAt(base, f))
  })
  it('the video sound gain has no jump anywhere (frame to frame), including at the start of the transition window', () => {
    const s = { ...createDefaultPreviewSettings({ aspectRatio: '16:9', showEndCard: false }), videoFadeIn: 0.2, videoFadeOut: 0.2, sceneTransition: { id: 'fade' as const, durationFrames: 24, timing: 'linear' as const } }
    let worst = 0
    for (let f = 1; f < s.durationInFrames; f++) worst = Math.max(worst, Math.abs(videoGainAt(s, f) - videoGainAt(s, f - 1)))
    expect(worst).toBeLessThan(0.2)
  })
})
