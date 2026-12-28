import { describe, expect, it } from 'vitest'
import { duckGainAt, duckWindows, newAudioTrack, normalizeDucking, trackGainAt, videoGainAt } from '../preview/audioMix'

const music = newAudioTrack({ id: 'm', url: 'm.mp3', name: 'Music', kind: 'music', volume: 0.5 })
const voice = newAudioTrack({ id: 'v', url: 'v.wav', name: 'Narration', kind: 'voiceover', start: 2, length: 3 })
const base = { fps: 30, durationInFrames: 300, audioTracks: [music, voice], ducking: { enabled: true, depth: 0.8, attackSec: 0.2, releaseSec: 1 } }
const at = (sec: number) => Math.round(sec * 30)

describe('music ducking', () => {
  it('uses the voiceover track window when no plan windows are given', () => {
    expect(duckWindows(base)).toEqual([{ startSec: 2, endSec: 5 }])
  })
  it('lowers music during speech and restores it after the release', () => {
    const g = (s: number) => trackGainAt(music, at(s), 30, 300, undefined, base)
    expect(g(0.5)).toBeCloseTo(0.5, 3)          // before speech: full level
    expect(g(3)).toBeCloseTo(0.5 * 0.2, 3)      // during speech: lowered by depth
    expect(g(5.5)).toBeGreaterThan(g(3))        // releasing
    expect(g(5.5)).toBeLessThan(0.5)
    expect(g(6.5)).toBeCloseTo(0.5, 3)          // restored after releaseSec
  })
  it('is already low when the first word starts (attack finishes at speech start)', () => {
    expect(duckGainAt(base, at(2))).toBeCloseTo(0.2, 3)
    expect(duckGainAt(base, at(1.9))).toBeGreaterThan(0.2)
    expect(duckGainAt(base, at(1.7))).toBeCloseTo(1, 3)
  })
  it('never touches the voiceover itself, and leaves the video sound alone unless asked', () => {
    expect(trackGainAt(voice, at(3), 30, 300, undefined, base)).toBe(1)
    expect(videoGainAt(base, at(3))).toBe(1)
    expect(videoGainAt({ ...base, ducking: { ...base.ducking, includeVideoSound: true } }, at(3))).toBeCloseTo(0.2, 3)
  })
  it('takes the plan windows (pauses between sentences restore the music)', () => {
    const s = { ...base, ducking: { ...base.ducking, windows: [{ startSec: 1, endSec: 2 }, { startSec: 6, endSec: 7 }] } }
    expect(duckGainAt(s, at(4))).toBeCloseTo(1, 3)
    expect(duckGainAt(s, at(6.5))).toBeCloseTo(0.2, 3)
  })
  it('is off by default and normalizes untrusted input', () => {
    expect(duckGainAt({ ...base, ducking: undefined }, at(3))).toBe(1)
    expect(normalizeDucking({ enabled: false })).toBeUndefined()
    expect(normalizeDucking({ enabled: true, depth: 5, windows: [{ startSec: 2, endSec: 1 }, { startSec: 1, endSec: 2 }, 'x'] })).toEqual({ enabled: true, depth: 0.95, attackSec: undefined, releaseSec: undefined, windows: [{ startSec: 1, endSec: 2 }] })
  })
})
