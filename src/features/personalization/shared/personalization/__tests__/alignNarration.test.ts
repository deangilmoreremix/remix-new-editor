import { describe, expect, it } from 'vitest'
import { alignNarration, buildSceneTiming, captionCues, matchWords, visualCues } from '../localAI/alignment/alignNarration'
import { silenceBounds } from '../localAI/alignment/silence'
import type { WordTiming } from '../localAI/speech/SpeechProvider'

const tone = (sec: number, rate = 16000, lead = 0.5, tail = 0.5) => {
  const n = Math.round((lead + sec + tail) * rate), x = new Float32Array(n)
  for (let i = Math.round(lead * rate); i < Math.round((lead + sec) * rate); i++) x[i] = 0.3 * Math.sin(i / 8)
  return x
}
const W = (word: string, s: number, e: number): WordTiming => ({ word, startSec: s, endSec: e })

describe('silenceBounds', () => {
  it('finds where speech starts and ends', () => {
    const b = silenceBounds(tone(2), 16000)
    expect(b.startSec).toBeCloseTo(0.5, 1)
    expect(b.endSec).toBeCloseTo(2.5, 1)
  })
})

describe('alignNarration', () => {
  const samples = tone(3)
  it('uses engine-reported words as native', async () => {
    const r = await alignNarration({ script: 'Hi Alex', language: 'en', samples, sampleRate: 16000, nativeWords: [W('Hi', 0.5, 0.8), W('Alex', 0.9, 1.4)] })
    expect(r.source).toBe('native')
    expect(r.confidence).toBeGreaterThan(0.9)
  })
  it('matches recognised words to script words and labels them transcribed', async () => {
    const r = await alignNarration({
      script: 'Hello Alex, welcome to ABC Roofing.', language: 'en', samples, sampleRate: 16000,
      transcribe: async () => [W('hello', 0.5, 0.9), W('alex', 1.0, 1.4), W('welcome', 1.6, 2.0), W('to', 2.0, 2.1), W('ABC', 2.2, 2.6), W('roofing', 2.6, 3.4)],
    })
    expect(r.source).toBe('transcribed')
    expect(r.matched).toBe(6)
    expect(r.words.find((w) => w.word === 'Alex')?.startSec).toBe(1.0)
  })
  it('interpolates a word the recogniser missed and keeps order', () => {
    const { words, matched } = matchWords(['one', 'two', 'three'], [W('one', 0, 1), W('three', 2, 3)], 0, 3)
    expect(matched).toBe(2)
    expect(words[1].startSec).toBeGreaterThanOrEqual(1)
    expect(words[1].endSec).toBeLessThanOrEqual(2)
  })
  it('falls back to estimated, with low confidence and a note, when the recogniser fails', async () => {
    const r = await alignNarration({ script: 'Hello there friend', language: 'en', samples, sampleRate: 16000, transcribe: async () => { throw new Error('model missing') } })
    expect(r.source).toBe('estimated')
    expect(r.confidence).toBeLessThanOrEqual(0.4)
    expect(r.notes.join(' ')).toMatch(/estimated/)
    expect(r.words[0].startSec).toBeGreaterThanOrEqual(0.45)
  })
  it('handles scripts without spaces (Japanese)', async () => {
    const r = await alignNarration({ script: 'こんにちは、アレックスさん。', language: 'ja', samples, sampleRate: 16000 })
    expect(r.words.length).toBeGreaterThan(1)
  })
})

describe('captions and visual cues', () => {
  const words = [W('Hello', 0, 0.4), W('Alex.', 0.5, 0.9), W('Welcome', 2.0, 2.4), W('to', 2.4, 2.5), W('ABC', 2.5, 2.8), W('Roofing', 2.8, 3.3)]
  it('breaks captions at sentence ends and long gaps', () => {
    expect(captionCues(words).map((c) => c.text)).toEqual(['Hello Alex.', 'Welcome to ABC Roofing'])
  })
  it('starts a visual when its phrase is spoken, and reports phrases it cannot find', () => {
    const r = visualCues(words, [{ trigger: 'businessName', layerId: 'logo', phrase: 'ABC Roofing' }, { trigger: 'offer', layerId: 'offer', phrase: '15% off' }], 'en', 'transcribed', 10)
    expect(r.cues[0]).toMatchObject({ trigger: 'businessName', layerId: 'logo', source: 'transcribed' })
    expect(r.cues[0].startSec).toBeCloseTo(2.42, 2)
    expect(r.missing).toEqual(['offer'])
  })
  it('puts scene times on the timeline and flags narration past the scene end', async () => {
    const a = await alignNarration({ script: 'Hello Alex', language: 'en', samples: tone(3), sampleRate: 16000, nativeWords: [W('Hello', 0.5, 1), W('Alex', 1.1, 3.4)] })
    const t = buildSceneTiming({ sceneId: 's2', startFrame: 90, endFrame: 150, fps: 30, script: 'Hello Alex', language: 'en', audioAssetId: 'a', triggers: [{ trigger: 'firstName', layerId: 'name', phrase: 'Alex' }] }, a)
    expect(t.words[0].startSec).toBeCloseTo(3.5, 1)
    expect(t.visualCues[0].startSec).toBeGreaterThan(3.5)
    expect(t.needsReview.join(' ')).toMatch(/past the end of the scene/)
  })
})

describe('matching recogniser words with surrounding spaces', () => {
  it('matches " Hi" (as Whisper returns it) to the script word "Hi"', async () => {
    const { matchWords } = await import('../localAI/alignment/alignNarration')
    const heard = [' Hi', ' Sarah,', ' welcome'].map((word, i) => ({ word, startSec: i, endSec: i + 0.9 }))
    expect(matchWords(['Hi', 'Sarah', 'welcome'], heard, 0, 3).matched).toBe(3)
  })
})


describe('captionCues with a voice\'s own overlapping word times', () => {
  it('never lets one caption run into the next (16 ms word overlaps from the Timed voice)', () => {
    const w = (word: string, startSec: number, endSec: number) => ({ word, startSec, endSec })
    const cues = captionCues([w('The', 1.6, 1.76), w('Plan', 1.75, 3.039), w('costs.', 3.03, 3.2), w('A', 3.023, 3.09), w('month.', 3.074, 3.5)])
    expect(cues.map((c) => c.text)).toEqual(['The Plan costs.', 'A month.'])
    expect(cues[0].endSec).toBeLessThanOrEqual(cues[1].startSec)
    expect(cues[0].endSec).toBeCloseTo(3.023, 3)
  })
})
