import { describe, it, expect } from 'vitest'
import { entranceFor, staggerModeFor, usesWordEntrance } from '../motion'
import {
  NEW_ANIMATION_IDS, fxTransformFor, fxTransformParts, motionProgress, normalizeMotion, seededNoise, seedFromId, textRevealFor, typedFraction, unitMotion,
} from '../motionFx'
import { createLayer, normalizePreviewSettings, createDefaultPreviewSettings } from '../presets'
import { staggerPlan } from '../motionPlan'
import type { PreviewLayer } from '../types'

const FPS = 30
const layer = (over: Partial<PreviewLayer> = {}): PreviewLayer => ({ ...createLayer('headline'), startFrame: 0, animationDelay: 0, ...over })

describe('back-compat: a layer without motion animates as before', () => {
  it('slide-up matches the original formula exactly', () => {
    const l = layer({ animation: 'slide-up' })
    for (const f of [0, 3, 8, 15, 40]) {
      const e = entranceFor(l, f, FPS)
      expect(e.fx).toBeUndefined()
      expect(e.translateX).toBe(0)
      expect(e.translateY).toBeGreaterThanOrEqual(0)
      expect(e.translateY).toBeLessThanOrEqual(40)
    }
    expect(entranceFor(l, 0, FPS).translateY).toBeCloseTo(40, 5)
  })
  it('does not use the explicit stagger unless asked', () => {
    expect(staggerModeFor(layer({ animation: 'slide-up' }))).toBeNull()
    expect(usesWordEntrance(layer({ animation: 'slide-up' }))).toBe(true)
    expect(usesWordEntrance(layer({ animation: 'slide-up', motion: { stagger: 'char' } }))).toBe(false)
    expect(staggerModeFor(layer({ animation: 'typewriter' }))).toBe('char')
    expect(staggerModeFor(layer({ animation: 'typewriter', motion: { stagger: 'none' } }))).toBeNull()
  })
})

describe('determinism: the same frame always gives the same output', () => {
  it('every animation id, at many frames, repeated and out of order', () => {
    for (const id of ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'pop', 'logo-reveal', 'lower-third', 'cta-pulse', ...NEW_ANIMATION_IDS] as const) {
      const l = layer({ id: 'headline-7', animation: id, animationDelay: 4, motion: { intensity: 1.4, loop: true, loopFrames: 40 } })
      const frames = [0, 1, 4, 5, 9, 17, 33, 60, 61, 119, 5, 1]
      const first = frames.map((f) => JSON.stringify(entranceFor(l, f, FPS, 1.5)))
      const second = [...frames].reverse().map((f) => JSON.stringify(entranceFor(l, f, FPS, 1.5))).reverse()
      expect(second).toEqual(first)
      const reveal = frames.map((f) => JSON.stringify(textRevealFor(id, f - 4, FPS, l.motion, 60)))
      expect(frames.map((f) => JSON.stringify(textRevealFor(id, f - 4, FPS, l.motion, 60)))).toEqual(reveal)
    }
  })
  it('glitch noise is a pure function of (seed, frame) and differs between layers', () => {
    expect(seededNoise(5, 12, 1)).toBe(seededNoise(5, 12, 1))
    expect(seededNoise(5, 12, 1)).not.toBe(seededNoise(5, 13, 1))
    expect(seedFromId('headline')).not.toBe(seedFromId('cta'))
    const a = fxTransformFor('glitch', 3, FPS, undefined, seedFromId('a'))
    const b = fxTransformFor('glitch', 3, FPS, undefined, seedFromId('a'))
    expect(a).toEqual(b)
    for (let f = 0; f < 200; f++) { const n = seededNoise(1, f); expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThan(1) }
  })
  it('does not read the clock or Math.random', async () => {
    const src = (await import('../motionFx?raw')).default as string
    expect(src).not.toMatch(/Math\.random\(|Date\.now\(|performance\.now\(|requestAnimationFrame|setTimeout|setInterval/)
    const src2 = (await import('../motion?raw')).default as string
    expect(src2).not.toMatch(/Math\.random\(|Date\.now\(|performance\.now\(|requestAnimationFrame|setTimeout|setInterval/)
  })
})

describe('motion controls', () => {
  it('spring controls change the curve; stiffer settles sooner', () => {
    const soft = layer({ animation: 'slide-up', motion: { stiffness: 40, damping: 12 } })
    const stiff = layer({ animation: 'slide-up', motion: { stiffness: 400, damping: 40 } })
    expect(entranceFor(stiff, 6, FPS).translateY).toBeLessThan(entranceFor(soft, 6, FPS).translateY)
  })
  it('direction, distance and intensity move the entrance', () => {
    const right = entranceFor(layer({ animation: 'fade', motion: { direction: 'right', distance: 100 } }), 0, FPS)
    expect(right.translateX).toBeCloseTo(-100, 4)
    const down = entranceFor(layer({ animation: 'slide-up', motion: { direction: 'down', distance: 20 } }), 0, FPS)
    expect(down.translateY).toBeCloseTo(-20, 4)
    const a = entranceFor(layer({ animation: 'slide-up', motion: { intensity: 2 } }), 0, FPS).translateY
    expect(a).toBeCloseTo(80, 4)
  })
  it('non-spring easing: linear reaches 1 at exactly the duration', () => {
    expect(motionProgress(0, FPS, { easing: 'linear', durationFrames: 10 }, { damping: 1, stiffness: 1, mass: 1 })).toBe(0)
    expect(motionProgress(5, FPS, { easing: 'linear', durationFrames: 10 }, { damping: 1, stiffness: 1, mass: 1 })).toBeCloseTo(0.5, 6)
    expect(motionProgress(99, FPS, { easing: 'bounce', durationFrames: 10 }, { damping: 1, stiffness: 1, mass: 1 })).toBeCloseTo(1, 6)
    expect(motionProgress(99, FPS, { easing: 'back', durationFrames: 10 }, { damping: 1, stiffness: 1, mass: 1 })).toBeCloseTo(1, 6)
    expect(motionProgress(99, FPS, { easing: 'elastic', durationFrames: 10 }, { damping: 1, stiffness: 1, mass: 1 })).toBeCloseTo(1, 6)
  })
  it('delay holds the layer hidden until animationDelay passes', () => {
    const l = layer({ animation: 'fade', animationDelay: 20 })
    expect(entranceFor(l, 19, FPS).opacity).toBe(0)
    expect(entranceFor(l, 60, FPS).opacity).toBeCloseTo(1, 2)
  })
  it('loop replays the entrance every loopFrames', () => {
    const l = layer({ animation: 'slide-up', motion: { loop: true, loopFrames: 30 } })
    expect(entranceFor(l, 31, FPS).translateY).toBeCloseTo(entranceFor(l, 1, FPS).translateY, 6)
  })
  it('pulse, float and shake repeat; "play once" settles to rest', () => {
    for (const id of ['pulse', 'float', 'shake'] as const) {
      const looping = fxTransformFor(id, 75, FPS, { loopFrames: 30 }, 1)
      const early = fxTransformFor(id, 15, FPS, { loopFrames: 30 }, 1)
      for (const key of Object.keys(early) as (keyof typeof early)[]) expect(looping[key]).toBeCloseTo(early[key], 9)
      const once = fxTransformFor(id, 200, FPS, { loop: false, loopFrames: 30 }, 1)
      expect(once.scale).toBe(1)
      expect(Math.abs(once.translateX) + Math.abs(once.translateY) + Math.abs(once.rotate)).toBeLessThan(1e-9)
    }
  })
  it('flip comes to rest flat; transform parts are empty when neutral', () => {
    expect(fxTransformFor('flip', 200, FPS, undefined, 1).rotateX).toBeCloseTo(0, 3)
    expect(fxTransformFor('flip', 0, FPS, undefined, 1).rotateX).toBeLessThan(-80)
    expect(fxTransformParts(fxTransformFor('fade', 5, FPS, undefined, 1))).toEqual([])
  })
  it('text reveals: clip / blur start hidden and are gone when settled', () => {
    expect(textRevealFor('wipe', 0, FPS, undefined, 60).clipPath).toMatch(/inset/)
    expect(textRevealFor('wipe', 300, FPS, undefined, 60).clipPath).toBeUndefined()
    expect(textRevealFor('mask-reveal', 300, FPS, undefined, 60).clipPath).toBeUndefined()
    expect(textRevealFor('blur-in', 0, FPS, undefined, 60).blurPx).toBeGreaterThan(5)
    expect(textRevealFor('blur-in', 300, FPS, undefined, 60).blurPx).toBe(0)
    expect(textRevealFor('wipe', 5, FPS, { direction: 'left' }, 60).clipPath).toMatch(/^inset\(0 0 0 /)
    expect(textRevealFor('fade', 5, FPS, undefined, 60)).toEqual({ blurPx: 0, opacity: 1 })
  })
  it('typewriter reveals unit by unit and ends fully typed', () => {
    const before = unitMotion(5, 10, 3, 0, FPS, undefined, 'typewriter', 40, 'char')
    const after = unitMotion(5, 10, 100, 0, FPS, undefined, 'typewriter', 40, 'char')
    expect(before.opacity).toBe(0)
    expect(after.opacity).toBe(1)
    expect(typedFraction(10, 0, 0, undefined)).toBeGreaterThan(0)
    expect(typedFraction(10, 1000, 0, undefined)).toBe(1)
  })
})

describe('normalizeMotion', () => {
  it('drops junk, clamps numbers and keeps valid enums', () => {
    expect(normalizeMotion(undefined)).toBeUndefined()
    expect(normalizeMotion('x')).toBeUndefined()
    expect(normalizeMotion({ easing: 'nope', direction: 'sideways', stagger: 'x', stiffness: 'big' })).toBeUndefined()
    expect(normalizeMotion({ easing: 'back', direction: 'left', stagger: 'char', stiffness: 99999, intensity: -4, loop: true, evil: 1 }))
      .toEqual({ easing: 'back', direction: 'left', stagger: 'char', stiffness: 600, intensity: 0.2, loop: true })
  })
  it('saved layers round trip through settings normalization; old layers have no motion', () => {
    const s = createDefaultPreviewSettings({ aspectRatio: '16:9', showEndCard: false })
    const withMotion = { ...s, layers: s.layers.map((l, i) => (i === 0 ? { ...l, animation: 'wipe' as const, motion: { direction: 'left' as const, distance: 12 } } : l)) }
    const back = normalizePreviewSettings(JSON.parse(JSON.stringify(withMotion)))
    expect(back.layers[0].animation).toBe('wipe')
    expect(back.layers[0].motion).toEqual({ direction: 'left', distance: 12 })
    const old = normalizePreviewSettings(JSON.parse(JSON.stringify(s)))
    expect(old.layers.every((l) => l.motion === undefined)).toBe(true)
  })
})

describe('stagger plan', () => {
  it('indexes only animated units across lines', () => {
    const plan = staggerPlan(['ab cd', 'ef'], 'word')
    expect(plan.count).toBe(3)
    expect(plan.lines.flatMap((l) => l.units.filter((u) => !u.space).map((u) => u.index))).toEqual([0, 1, 2])
    expect(staggerPlan(['one two', 'three'], 'line').count).toBe(2)
  })
})
