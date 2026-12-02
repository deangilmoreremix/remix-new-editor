import { describe, it, expect, vi } from 'vitest'
import { buildPersonalizedSoundtrack, type SpokenClip } from '../localAI/audio/personalizeSoundtrack'
import { energyFrames, quietRun, snapToValley, trimSilence } from '../localAI/audio/energy'
import { profileFromClient } from '../registry/variableRegistry'

const SR = 8000
const WORD = 0.5 // original "words" are constant-level bursts so any surviving old sample is easy to spot (a replacement is 0.6)
const SPEECH = 0.6

/** 6 s of silence with 0.5-level "words" at the given [start, end) seconds. */
const makeOriginal = (words: Array<[number, number]>, sec = 6) => {
  const o = new Float32Array(sec * SR)
  for (const [a, b] of words) o.fill(WORD, Math.round(a * SR), Math.round(b * SR))
  return o
}
/** A generated clip like Kokoro's: the words surrounded by silence. */
const clip = (wordsSec: number, padSec = 0.3): SpokenClip => {
  const n = Math.round((wordsSec + 2 * padSec) * SR)
  const samples = new Float32Array(n)
  samples.fill(SPEECH, Math.round(padSec * SR), Math.round((padSec + wordsSec) * SR))
  return { samples, sampleRate: SR, durationSec: n / SR }
}
const seg = (variable: string, start: number, end: number) => ({ variable, originalText: 'x', start, end, prevEnd: 0, nextStart: 6 })
const count = (a: Float32Array, from: number, to: number, pred: (v: number) => boolean) => { let n = 0; for (let i = Math.round(from * SR); i < Math.round(to * SR); i++) if (pred(a[i])) n++; return n }
const isOld = (v: number) => Math.abs(v - WORD) < 1e-6

describe('buildPersonalizedSoundtrack', () => {
  // words: "Hi" 0.2-0.8, NAME 1.5-1.9, "welcome" 3.0-3.6, BUSINESS 4.5-5.0
  const original = makeOriginal([[0.2, 0.8], [1.5, 1.9], [3.0, 3.6], [4.5, 5.0]])

  it('replaces both words and leaves every other part of the audio identical', async () => {
    const r = await buildPersonalizedSoundtrack({
      original, sampleRate: SR, segments: [seg('firstName', 1.5, 1.9), seg('businessName', 4.5, 5.0)],
      valueFor: (k) => ({ firstName: 'Sam', businessName: 'Zed' }[k] ?? null), speak: async () => clip(0.4), crossfadeMs: 0,
    })
    expect(r.samples.length).toBe(original.length)
    expect(Array.from(r.samples.subarray(0, Math.round(1.3 * SR)))).toEqual(Array.from(original.subarray(0, Math.round(1.3 * SR))))
    expect(Array.from(r.samples.subarray(Math.round(2.4 * SR), Math.round(4.3 * SR)))).toEqual(Array.from(original.subarray(Math.round(2.4 * SR), Math.round(4.3 * SR))))
    expect(count(r.samples, 1.5, 1.9, isOld)).toBe(0)
    expect(count(r.samples, 4.5, 5.0, isOld)).toBe(0)
    expect(count(r.samples, 1.5, 1.9, (v) => Math.abs(v - SPEECH) < 1e-6)).toBeGreaterThan(0.3 * SR)
    expect(r.warnings).toEqual([])
    expect(r.driftSec).toBe(0)
  })

  it('removes the WHOLE old word even when the transcript times are late or early (snaps to the quiet around it)', async () => {
    // transcript says 1.58-1.80 but the word really spans 1.5-1.9
    const r = await buildPersonalizedSoundtrack({
      original, sampleRate: SR, segments: [seg('firstName', 1.58, 1.8)], valueFor: () => 'Sam', speak: async () => clip(0.4), crossfadeMs: 0,
    })
    expect(count(r.samples, 1.5, 1.9, isOld)).toBe(0) // no piece of the old word survives
    expect(count(r.samples, 0.2, 0.8, isOld)).toBe(Math.round(0.6 * SR)) // neighbouring word untouched
  })

  it('uses a boundary the person set exactly, without snapping it elsewhere', async () => {
    const r = await buildPersonalizedSoundtrack({
      original, sampleRate: SR, segments: [{ ...seg('firstName', 1.6, 1.8), manual: true }], valueFor: () => 'Sam', speak: async () => clip(0.15, 0.1), crossfadeMs: 0,
    })
    // only 1.6-1.8 was replaced: the start (1.5-1.6) and tail (1.8-1.9) of the old word are still there, because the person said so
    expect(count(r.samples, 1.5, 1.6, isOld)).toBeGreaterThan(0.09 * SR)
    expect(count(r.samples, 1.8, 1.9, isOld)).toBeGreaterThan(0.09 * SR)
    expect(count(r.samples, 1.62, 1.78, isOld)).toBe(0)
  })

  it('measures the new word without the silence the voice puts around it', async () => {
    // "Al": 0.2s of words padded to 0.8s; the 0.4s slot must not be treated as too small
    const r = await buildPersonalizedSoundtrack({
      original, sampleRate: SR, segments: [seg('firstName', 1.5, 1.9)], valueFor: () => 'Al', speak: async () => clip(0.2, 0.3), crossfadeMs: 0,
    })
    expect(r.warnings).toEqual([])
    expect(r.driftSec).toBe(0)
    expect(r.reports[0].padded).toBe(true) // shorter than the slot: silence fills the rest, later audio keeps its timing
    expect(r.samples.length).toBe(original.length)
  })

  it('a longer name grows into the real pause after the word, is never cut, and later audio keeps its timing', async () => {
    // slot 0.4s -> a 1.0s name; silence follows until 3.0s
    const speak = vi.fn(async () => clip(1.0))
    const r = await buildPersonalizedSoundtrack({
      original, sampleRate: SR, segments: [seg('firstName', 1.5, 1.9)], valueFor: () => 'Alexandria', speak, crossfadeMs: 0,
    })
    expect(speak).toHaveBeenCalledTimes(1) // no speed-up needed
    expect(r.samples.length).toBe(original.length)
    expect(r.reports[0]).toMatchObject({ truncated: false })
    expect(count(r.samples, 1.5, 2.5, (v) => Math.abs(v - SPEECH) < 1e-6)).toBeGreaterThan(0.95 * SR) // the whole name is present
    expect(count(r.samples, 3.0, 3.6, isOld)).toBe(Math.round(0.6 * SR)) // the next word is untouched and on time
    expect(r.driftSec).toBe(0)
  })

  it('uses the pause before the word when there is none after it', async () => {
    const tight = makeOriginal([[0.2, 0.8], [2.5, 2.9], [2.92, 3.5]]) // the next word starts right after the name
    const r = await buildPersonalizedSoundtrack({
      original: tight, sampleRate: SR, segments: [seg('firstName', 2.5, 2.9)], valueFor: () => 'Alexandria', speak: async () => clip(0.8), crossfadeMs: 0,
    })
    expect(r.driftSec).toBe(0)
    expect(r.samples.length).toBe(tight.length)
    expect(r.reports[0].truncated).toBe(false)
    expect(count(r.samples, 2.92, 3.5, isOld)).toBe(Math.round(0.58 * SR)) // the following word is intact
  })

  it('speeds the voice up a little before it moves later audio', async () => {
    const tight = makeOriginal([[1.0, 1.48], [1.5, 1.9], [1.92, 3.0]]) // words crowd the name on both sides: no pause to grow into
    const speak = vi.fn(async (_t: string, speed: number) => clip(0.43 / speed))
    const r = await buildPersonalizedSoundtrack({
      original: tight, sampleRate: SR, segments: [seg('firstName', 1.5, 1.9)], valueFor: () => 'Sebastian', speak, crossfadeMs: 0,
    })
    const speeds = speak.mock.calls.map((c) => c[1])
    expect(speeds).toHaveLength(2)
    expect(speeds[0]).toBe(1)
    expect(speeds[1]).toBeGreaterThan(1.05)
    expect(speeds[1]).toBeLessThanOrEqual(1.2)
    expect(r.driftSec).toBeLessThan(0.05) // a modest speed-up was enough: later audio stays (almost exactly) in sync
  })

  it('never cuts a name off: with no room at all it inserts the whole name and reports how far later the audio is', async () => {
    const tight = makeOriginal([[1.0, 1.48], [1.5, 1.9], [1.92, 3.0]]) // words crowd the name on both sides: no pause to grow into
    const speak = vi.fn(async (_t: string, speed: number) => clip(2.4 / speed))
    const r = await buildPersonalizedSoundtrack({
      original: tight, sampleRate: SR, segments: [seg('businessName', 1.5, 1.9)], valueFor: () => 'A Very Long Business Name Inc', speak, crossfadeMs: 0,
    })
    expect(speak.mock.calls.map((c) => c[1])).toEqual([1, 1.2])
    expect(r.reports[0].truncated).toBe(false)
    expect(r.driftSec).toBeGreaterThan(1.4)
    expect(r.samples.length).toBeGreaterThan(tight.length + 1.4 * SR)
    expect(r.warnings.join(' ')).toMatch(/later than the video/)
    expect(count(r.samples, 1.5, 3.7, (v) => Math.abs(v - SPEECH) < 1e-6)).toBeGreaterThan(1.9 * SR) // the whole name, at the 1.2x speed
  })

  it('skips variables with no value and reports them', async () => {
    const speak = vi.fn(async () => clip(0.4))
    const r = await buildPersonalizedSoundtrack({ original, sampleRate: SR, segments: [seg('firstName', 1.5, 1.9)], valueFor: () => null, speak })
    expect(speak).not.toHaveBeenCalled()
    expect(r.skipped).toEqual(['firstName'])
    expect(Array.from(r.samples)).toEqual(Array.from(original))
  })

  it('stops when cancelled', async () => {
    const c = new AbortController(); c.abort()
    await expect(buildPersonalizedSoundtrack({ original, sampleRate: SR, segments: [seg('firstName', 1.5, 1.9)], valueFor: () => 'Sam', speak: async () => clip(0.4), signal: c.signal })).rejects.toThrow(/Cancelled/)
  })
})

describe('energy helpers', () => {
  it('trims leading and trailing silence but keeps a small guard', () => {
    const c = clip(0.5, 0.4)
    const t = trimSilence(c.samples, SR)
    expect(t.length / SR).toBeGreaterThan(0.5)
    expect(t.length / SR).toBeLessThan(0.58)
    expect(trimSilence(new Float32Array(100), SR).length).toBe(100) // all silent: returned as is
  })
  it('measures quiet runs and finds the valley nearest a claimed boundary', () => {
    const o = makeOriginal([[1.0, 2.0], [3.0, 4.0]])
    const e = energyFrames(o, SR)
    expect(quietRun(e, 2.05, 1, 5)).toBeGreaterThan(0.85)
    expect(quietRun(e, 2.05, 1, 5)).toBeLessThan(1.0)
    expect(quietRun(e, 0.95, -1, 5)).toBeGreaterThan(0.9)
    expect(snapToValley(e, 1.1, 0.3, 0.1)).toBeLessThan(1.0)
    expect(snapToValley(e, 1.9, 0.05, 0.3)).toBeGreaterThanOrEqual(1.99)
  })
})

describe('profileFromClient', () => {
  it('maps the modal client form onto shared variables', () => {
    const p = profileFromClient({ name: 'Ada Lovelace', businessName: 'Analytical Engines', location: 'London', offer: '10% off', phone: '555', website: 'a.dev' }, { discount: '10%' })
    expect(p.variables).toMatchObject({ firstName: 'Ada', lastName: 'Lovelace', businessName: 'Analytical Engines', location: 'London', offer: '10% off', businessPhone: '555', website: 'a.dev', discount: '10%' })
    expect(profileFromClient(null).variables).toEqual({})
  })
})

describe('compare windows (for before/after playback)', () => {
  const orig = makeOriginal([[1.0, 1.48], [1.5, 1.9], [1.92, 3.0], [4.5, 5.0]])
  it('reports where each replacement sits in the original and in the personalized audio, including the shift from earlier insertions', async () => {
    const r = await buildPersonalizedSoundtrack({
      original: orig, sampleRate: SR, segments: [seg('firstName', 1.5, 1.9), seg('businessName', 4.5, 5.0)],
      valueFor: () => 'x', speak: async () => clip(1.4), crossfadeMs: 0,
    })
    expect(r.windows).toHaveLength(2)
    expect(r.windows[0].variable).toBe('firstName')
    expect(r.windows[0].originalStart).toBeCloseTo(1.5, 1)
    expect(r.windows[0].personalizedStart).toBeCloseTo(r.windows[0].originalStart, 5) // nothing before it moved
    const shift0 = r.windows[0].personalizedEnd - r.windows[0].originalEnd
    expect(shift0).toBeGreaterThan(0.9) // 1.4s name in a 0.4s slot with no room: everything after moves later
    expect(r.windows[1].personalizedStart).toBeCloseTo(r.windows[1].originalStart + shift0, 3)
    expect(r.driftSec).toBeGreaterThan(0.9)
  })
  it('has no shift when the new speech fits', async () => {
    const r = await buildPersonalizedSoundtrack({
      original: orig, sampleRate: SR, segments: [seg('businessName', 4.5, 5.0)], valueFor: () => 'x', speak: async () => clip(0.3), crossfadeMs: 0,
    })
    expect(r.windows[0].personalizedStart).toBeCloseTo(r.windows[0].originalStart, 5)
    expect(r.driftSec).toBe(0)
  })
})
