import { describe, expect, it } from 'vitest'
import { contextTimeFor, maxStep, mixPlanKey, planEnvelope, planSource, sampleGainCurve, timelineSecondsAt, holdSteps } from '../audioEnvelope'
import { newAudioTrack, trackGainAt, type AudioMixSettings } from '../audioMix'

const fps = 30, frames = 300
const music = newAudioTrack({ url: 'm.mp3', name: 'm', kind: 'music', volume: 1 })
const voice = newAudioTrack({ url: 'v.mp3', name: 'v', kind: 'voiceover', start: 4, length: 2 })
const mix: AudioMixSettings & { fps: number; durationInFrames: number } = { fps, durationInFrames: frames, audioTracks: [music, voice], ducking: { enabled: true, depth: 0.7, attackSec: 0.5, releaseSec: 0.8, windows: [{ startSec: 4, endSec: 6 }] } }
const gain = (f: number) => trackGainAt(music, f, fps, frames, undefined, mix)

describe('audio envelope (live ducking)', () => {
  it('samples the plan once per frame, exactly like the export', () => {
    const c = sampleGainCurve(gain, 90, 200)
    expect(c.length).toBe(111)
    for (let i = 0; i < c.length; i++) expect(c[i]).toBeCloseTo(gain(90 + i), 6)
  })
  it('keeps the duck a smooth ramp: attack is spread over its frames, not one step', () => {
    const c = sampleGainCurve(gain, 0, frames - 1)
    const full = maxStep(c)
    expect(full).toBeLessThan(0.06) // 0.7 depth over 15 frames -> ~0.047 per frame
    expect(Math.min(...c)).toBeCloseTo(0.3, 5)
    // what one stalled update would do instead: jump straight from the pre-duck level to the floor
    expect(Math.abs(gain(100) - gain(135))).toBeGreaterThan(0.6)
  })
  it('is independent of when it is planned (a stall cannot change it)', () => {
    const a = planEnvelope({ gainAt: gain, fps, startFrame: 0, endFrame: frames, nowSec: 3.2, anchor: 10 })!
    const b = planEnvelope({ gainAt: gain, fps, startFrame: 0, endFrame: frames, nowSec: 3.2 + 0.6, anchor: 10 })!
    const off = b.fromFrame - a.fromFrame
    for (let i = 0; i < b.curve.length; i++) expect(b.curve[i]).toBe(a.curve[i + off])
  })
  it('maps frames to the audio clock and back', () => {
    expect(contextTimeFor(2, 10)).toBe(12)
    expect(timelineSecondsAt(12, 10)).toBe(2)
    expect(contextTimeFor(2, 10, 2)).toBe(11)
    const p = planEnvelope({ gainAt: gain, fps, startFrame: 30, endFrame: 90, nowSec: 0, anchor: 5 })!
    expect(p.fromFrame).toBe(30)
    expect(p.startTime).toBeCloseTo(6, 9)
    expect(p.duration).toBeCloseTo(59 / 30, 9)
  })
  it('starts at the next whole frame and ends with the window', () => {
    const p = planEnvelope({ gainAt: gain, fps, startFrame: 0, endFrame: 100, nowSec: 1.01, anchor: 0 })!
    expect(p.fromFrame).toBe(31)
    expect(p.toFrame).toBe(99)
    expect(planEnvelope({ gainAt: gain, fps, startFrame: 0, endFrame: 100, nowSec: 4, anchor: 0 })).toBeNull()
  })
  it('clamps bad values to silence', () => {
    expect(Array.from(sampleGainCurve((f) => (f === 1 ? NaN : -1), 0, 2))).toEqual([0, 0, 0])
  })
  it('plans where in the file the sound is, including trim, a late start and loops', () => {
    expect(planSource({ nowSec: 0, startSec: 2, trimSec: 1, fileSec: 10, loop: false })).toEqual({ delay: 2, offset: 1 })
    expect(planSource({ nowSec: 5, startSec: 2, trimSec: 1, fileSec: 10, loop: false })).toEqual({ delay: 0, offset: 4 })
    expect(planSource({ nowSec: 20, startSec: 2, trimSec: 1, fileSec: 10, loop: false })).toBeNull()
    expect(planSource({ nowSec: 20, startSec: 2, trimSec: 1, fileSec: 10, loop: true })!.offset).toBeCloseTo(1 + (18 % 9), 9)
    expect(planSource({ nowSec: 3, startSec: 0, trimSec: 0, fileSec: 10, loop: false, mediaRate: 2 })!.offset).toBe(6)
  })
  it('changes its key when anything the gain depends on changes', () => {
    const k = mixPlanKey(mix)
    expect(mixPlanKey({ ...mix })).toBe(k)
    expect(mixPlanKey({ ...mix, ducking: { ...mix.ducking!, depth: 0.5 } })).not.toBe(k)
    expect(mixPlanKey({ ...mix, videoVolume: 0.4 })).not.toBe(k)
  })
})

describe('holdSteps (per-frame hold, the export\'s own timing)', () => {
  const fps = 30
  const gain = (f: number) => (f < 10 ? 1 : f < 20 ? 1 - (f - 10) * 0.05 : 0.5)
  const plan = planEnvelope({ gainAt: gain, fps, startFrame: 0, endFrame: 40, nowSec: 0, anchor: 2, rate: 1 })!

  it('holds each frame gain from that frame\'s own audio time (no half-frame lead)', () => {
    const steps = holdSteps(plan, fps, 2)
    expect(steps[0]).toEqual({ time: 2, value: 1 })
    const s = steps.find((x) => Math.abs(x.value - 0.95) < 1e-6)!
    expect(s.time).toBeCloseTo(2 + 11 / fps, 9)
    // between two steps the value is the earlier one: sampled at frame f + 0.5 it equals gain(f)
    const at = (t: number) => steps.filter((x) => x.time <= t + 1e-9).at(-1)!.value
    for (let f = 0; f < 39; f++) expect(at(2 + (f + 0.5) / fps)).toBeCloseTo(gain(f), 6)
  })

  it('drops repeated values and follows the playback rate', () => {
    const steps = holdSteps(plan, fps, 0)
    expect(steps.length).toBeLessThan(plan.curve.length)
    expect(steps.every((x, i) => i === 0 || x.value !== steps[i - 1].value)).toBe(true)
    const fast = holdSteps(plan, fps, 0, 2)
    expect(fast[1].time).toBeCloseTo(steps[1].time / 2, 9)
  })
})
