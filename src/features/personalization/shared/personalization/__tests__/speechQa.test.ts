import { describe, expect, it } from 'vitest'
import { audioStats, qaSummary, runSpeechQa } from '../localAI/qa/speechQa'
import type { SpeechTrackInfo } from '../preview/audioMix'

const tone = (n = 16000, amp = 0.3) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin(i / 10))
const timing = (source: SpeechTrackInfo['source'] = 'transcribed', conf = 0.8): SpeechTrackInfo => ({ language: 'en', script: 'x', source, verified: source !== 'estimated', confidence: conf, words: [{ word: 'Hi', startSec: 0.1, endSec: 0.4 }, { word: 'Sarah', startSec: 0.5, endSec: 3.9 }] })
const by = (cs: ReturnType<typeof runSpeechQa>, id: string) => cs.find((c) => c.id === id)!

describe('runSpeechQa', () => {
  it('fails on unresolved tokens and passes when none remain', () => {
    expect(by(runSpeechQa({ script: 'Hi {{firstName}}' }), 'tokens').status).toBe('fail')
    expect(by(runSpeechQa({ script: 'Hi Sarah' }), 'tokens').status).toBe('pass')
  })
  it('detects silent and clipped audio from the samples', () => {
    expect(by(runSpeechQa({ script: 'a', samples: new Float32Array(16000), sampleRate: 16000 }), 'silent').status).toBe('fail')
    expect(by(runSpeechQa({ script: 'a', samples: tone(), sampleRate: 16000 }), 'silent').status).toBe('pass')
    expect(by(runSpeechQa({ script: 'a', samples: new Float32Array(16000).fill(1), sampleRate: 16000 }), 'clip').status).toBe('warn')
    expect(audioStats(tone()).peak).toBeCloseTo(0.3, 1)
  })
  it('flags estimated timing for review and low confidence as a warning', () => {
    expect(by(runSpeechQa({ script: 'a', timing: timing('estimated') }), 'timing').status).toBe('review')
    expect(by(runSpeechQa({ script: 'a', timing: timing('transcribed', 0.3) }), 'timing').status).toBe('warn')
    expect(by(runSpeechQa({ script: 'a', timing: timing() }), 'timing').status).toBe('pass')
  })
  it('detects scene overflow and overlapping narration', () => {
    expect(by(runSpeechQa({ script: 'a', timing: timing(), startSec: 2, sceneSec: 5 }), 'overflow').status).toBe('fail')
    expect(by(runSpeechQa({ script: 'a', timing: timing(), startSec: 0, sceneSec: 5 }), 'overflow').status).toBe('pass')
    expect(by(runSpeechQa({ script: 'a', timing: timing(), startSec: 0, otherWindows: [{ startSec: 3, endSec: 6 }] }), 'overlap').status).toBe('warn')
  })
  it('checks captions against the video bounds and the spoken words', () => {
    const cues = [{ id: '1', start: 0, end: 7, text: 'Hi Sarah' }]
    const c = runSpeechQa({ script: 'Hi Sarah welcome to Acme', captions: cues, videoSec: 5 })
    expect(by(c, 'captionBounds').status).toBe('fail')
    expect(by(c, 'captionText').status).toBe('warn')
  })
  it('fails captions that end before they start or overlap the previous one, passes ordered ones', () => {
    const ok = runSpeechQa({ script: 'Hi Sarah', captions: [{ id: '1', start: 0, end: 1, text: 'Hi' }, { id: '2', start: 1, end: 2, text: 'Sarah' }], videoSec: 5 })
    expect(by(ok, 'captionOrder').status).toBe('pass')
    expect(by(runSpeechQa({ script: 'Hi Sarah', captions: [{ id: '1', start: 0, end: 1.5, text: 'Hi' }, { id: '2', start: 1, end: 2, text: 'Sarah' }], videoSec: 5 }), 'captionOrder').status).toBe('fail')
    expect(by(runSpeechQa({ script: 'Hi', captions: [{ id: '1', start: 2, end: 1, text: 'Hi' }], videoSec: 5 }), 'captionOrder').status).toBe('fail')
  })
  it('flags a cue shown more than 0.3 s from its spoken word as drifted, and passes one within 0.3 s', () => {
    const c = runSpeechQa({ script: 'a', layerCues: [{ layerId: 'offer', spokenAtSec: 4, shownAtSec: 6 }, { layerId: 'logo', spokenAtSec: 1, shownAtSec: 1.2 }] })
    expect(by(c, 'cue-offer').status).toBe('warn')
    expect(by(c, 'cue-logo').status).toBe('pass')
  })
  it('never passes pronunciation: a heard name is still a review item, a missing one says brand names are often misheard', () => {
    const base = { script: 'Hi Sarah, welcome to Acme Dental', expected: { name: 'Sarah', business: 'Acme Dental' } }
    expect(by(runSpeechQa(base), 'say-name').status).toBe('review')
    expect(by(runSpeechQa({ ...base, heardText: 'Hi Sarah welcome to ACM Dental' }), 'say-name').detail).toMatch(/heard/)
    expect(by(runSpeechQa({ ...base, heardText: 'Hi Sarah welcome to ACM Dental' }), 'say-business').detail).toMatch(/misheard/)
    expect(by(runSpeechQa({ script: 'Hello there', expected: { name: 'Sarah' } }), 'say-name').status).toBe('fail')
  })
  it('checks the real file: streams, length against the plan, audio/video drift', () => {
    const good = runSpeechQa({ script: 'a', planSec: 8, probe: { hasVideo: true, hasAudio: true, durationSec: 8, videoDurationSec: 8, audioDurationSec: 8, videoCodec: 'h264', audioCodec: 'aac' } })
    expect(good.filter((c) => c.status !== 'pass' && c.status !== 'not-checked')).toEqual([])
    const bad = runSpeechQa({ script: 'a', planSec: 8, probe: { hasVideo: true, hasAudio: false, durationSec: 9, videoDurationSec: 9 } })
    expect(by(bad, 'audioStream').status).toBe('fail')
    expect(by(bad, 'duration').status).toBe('warn')
  })
  it('flags a layer shown away from the moment it is spoken', () => {
    const c = runSpeechQa({ script: 'a', layerCues: [{ layerId: 'cta', shownAtSec: 5, spokenAtSec: 3 }, { layerId: 'offer', shownAtSec: 0, spokenAtSec: null }] })
    expect(by(c, 'cue-cta').status).toBe('warn')
    expect(by(c, 'cue-offer').status).toBe('review')
    expect(qaSummary(c)).toMatchObject({ warn: 1, review: 1, ok: true })
  })
})
