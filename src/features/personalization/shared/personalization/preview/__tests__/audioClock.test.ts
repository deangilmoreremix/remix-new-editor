import { describe, expect, it } from 'vitest'
import { audioClockLeadFrames } from '../audioClock'

const shared = (ctxTime: number, anchor: number, state = 'running') => ({ audioContext: { currentTime: ctxTime, state }, audioSyncAnchor: { value: anchor } })

describe('audioClockLeadFrames (live preview gain follows the sound)', () => {
  it('is how many frames the audio clock is ahead of the frame clock', () => {
    // anchor 10 s: audio is at 2.0 s of the timeline = frame 60 at 30 fps; the frame clock still shows frame 57
    expect(audioClockLeadFrames(shared(12, 10), 30, 57, false)).toBeCloseTo(3, 6)
  })
  it('is negative when the audio is behind the frame clock', () => {
    expect(audioClockLeadFrames(shared(12, 10), 30, 62, false)).toBeCloseTo(-2, 6)
  })
  it('scales with the playback rate', () => {
    expect(audioClockLeadFrames(shared(11, 10), 30, 50, false, 2)).toBeCloseTo(10, 6)
  })
  it('is 0 while rendering (the export is frame-exact), with no audio context, or with a context that is not running', () => {
    expect(audioClockLeadFrames(shared(12, 10), 30, 57, true)).toBe(0)
    expect(audioClockLeadFrames(null, 30, 57, false)).toBe(0)
    expect(audioClockLeadFrames({ audioContext: null, audioSyncAnchor: { value: 0 } }, 30, 57, false)).toBe(0)
    expect(audioClockLeadFrames(shared(12, 10, 'suspended'), 30, 57, false)).toBe(0)
  })
  it('ignores clocks more than half a second apart (paused, seeking, a stale anchor)', () => {
    expect(audioClockLeadFrames(shared(12, 10), 30, 20, false)).toBe(0)
    expect(audioClockLeadFrames(shared(7, 10), 30, 20, false)).toBe(0)
  })
})
