import { describe, expect, it } from 'vitest'
import { planVisualSync, speechCaptionCues } from '../localAI/speech/applySpeech'
import { normalizeAudioTrack, newAudioTrack, type SpeechTrackInfo } from '../preview/audioMix'
import type { PreviewLayer } from '../preview/types'

const W = (s: string, a: number, b: number) => ({ word: s, startSec: a, endSec: b })
const info = (source: SpeechTrackInfo['source'] = 'transcribed'): SpeechTrackInfo => ({
  language: 'en', script: 'Hi Sarah, welcome to Acme Dental. Schedule your appointment today.', source, verified: source !== 'estimated', confidence: 0.8,
  words: [W('Hi', 0.1, 0.3), W('Sarah,', 0.35, 0.8), W('welcome', 0.9, 1.3), W('to', 1.3, 1.4), W('Acme', 1.45, 1.8), W('Dental.', 1.85, 2.4), W('Schedule', 3.0, 3.4), W('your', 3.4, 3.5), W('appointment', 3.5, 4.1), W('today.', 4.1, 4.5)],
})
const layer = (id: string, kind: PreviewLayer['kind']) => ({ id, kind, visible: true, startFrame: 0 }) as unknown as PreviewLayer

describe('speechCaptionCues', () => {
  it('splits at sentence ends and shifts word times by the track start', () => {
    const cues = speechCaptionCues(info(), 0.5)
    expect(cues.map((c) => c.text)).toEqual(['Hi Sarah, welcome to Acme Dental.', 'Schedule your appointment today.'])
    expect(cues[0].start).toBeCloseTo(0.6)
    expect(cues[1].words![0]).toMatchObject({ text: 'Schedule', start: 3.5 })
  })
})

describe('speechCaptionCues with unpunctuated timed words', () => {
  it('still breaks at the script sentences (the timed words carry no punctuation)', () => {
    const plain = { ...info(), words: info().words.map((w) => ({ ...w, word: w.word.replace(/[.,]/g, '') })) }
    expect(speechCaptionCues(plain, 0).map((c) => c.text)).toEqual(['Hi Sarah welcome to Acme Dental', 'Schedule your appointment today'])
  })
})

describe('planVisualSync', () => {
  const layers = [layer('businessName', 'businessName'), layer('cta', 'cta'), layer('logo', 'logo'), layer('offer', 'offer')]
  const brand = { businessName: 'Acme Dental', cta: 'Schedule your appointment today', offer: '20% off cleaning' }
  it('places each layer when its phrase is spoken (frames) and reports phrases never spoken', () => {
    const p = planVisualSync(info(), layers, brand, 0.5, 30)
    const at = Object.fromEntries(p.patches.map((x) => [x.layerId, x.startFrame]))
    expect(at.businessName).toBe(Math.round((0.5 + 1.45 - 0.08) * 30))
    expect(at.logo).toBe(at.businessName)
    expect(at.cta).toBe(Math.round((0.5 + 3.0 - 0.08) * 30))
    expect(p.missing).toEqual(['offer'])
  })
  it('clears the layer entrance delay so the item is visible when spoken, not 2 s later', () => {
    const delayed = layers.map((l) => ({ ...l, animationDelay: 60 }))
    const p = planVisualSync(info(), delayed, brand, 0.5, 30)
    expect(p.patches.length).toBeGreaterThan(0)
    for (const x of p.patches) expect(x.animationDelay).toBe(0)
  })
  it('every cue references a real layer and a time range; the cue length is adjustable and capped at the video end', () => {
    const real = new Set(layers.map((l) => l.id))
    const open = planVisualSync(info(), layers, brand, 0.5, 30, { totalFrames: 300 })
    expect(open.cues.length).toBe(open.patches.length)
    for (const c of open.cues) { expect(real.has(c.layerId)).toBe(true); expect(c.endSec).toBeGreaterThan(c.startSec); expect(c.source).toBe('transcribed') }
    expect(open.cues.find((c) => c.layerId === 'businessName')).toMatchObject({ trigger: 'businessName', phrase: 'Acme Dental', endSec: 10 })
    const three = planVisualSync(info(), layers, brand, 0.5, 30, { cueSec: 3, totalFrames: 300 })
    const biz = three.cues.find((c) => c.layerId === 'businessName')!
    expect(biz.endSec - biz.startSec).toBeCloseTo(3)
    expect(three.patches.find((p) => p.layerId === 'businessName')!.endFrame).toBe(three.patches.find((p) => p.layerId === 'businessName')!.startFrame + 90)
    const nearEnd = planVisualSync(info(), layers, brand, 8.5, 30, { cueSec: 5, totalFrames: 300 })
    expect(nearEnd.cues.every((c) => c.endSec <= 10)).toBe(true)
  })
  it('a layer whose own end is before its new start is shown to the end instead', () => {
    const early = [{ ...layer('businessName', 'businessName'), endFrame: 10 } as PreviewLayer]
    const p = planVisualSync(info(), early, brand, 0.5, 30, { totalFrames: 300 })
    expect(p.patches[0].endFrame).toBeNull()
  })
  it('never moves visuals from estimated timing', () => {
    const p = planVisualSync(info('estimated'), layers, brand, 0, 30)
    expect(p.patches).toEqual([])
    expect(p.skipped).toMatch(/estimated/)
  })
})

describe('saved speech info', () => {
  it('survives a save/restore round trip and estimated timing cannot come back verified', () => {
    const t = newAudioTrack({ url: 'https://x/a.wav', name: 'Speech', kind: 'voiceover', speech: info('transcribed') })
    expect(normalizeAudioTrack(JSON.parse(JSON.stringify(t)))!.speech).toMatchObject({ source: 'transcribed', verified: true, words: expect.any(Array) })
    const est = normalizeAudioTrack({ ...t, speech: { ...info('estimated'), verified: true } })!
    expect(est.speech!.verified).toBe(false)
    expect(normalizeAudioTrack({ ...t, speech: { source: 'bogus', words: [] } })!.speech).toBeUndefined()
  })
})

describe('speechCaptionCues with words that overlap by a few milliseconds (the Timed voice)', () => {
  it('ends a caption no later than the next one starts', () => {
    const w = (word: string, startSec: number, endSec: number) => ({ word, startSec, endSec })
    const timed: SpeechTrackInfo = {
      language: 'en', script: 'latin', source: 'native', verified: true, confidence: 0.95,
      words: [w('The', 0, 0.2), w('plan', 0.18, 0.5), w('costs.', 0.484, 3.039), w('Sarah', 3.023, 3.3), w('says', 3.284, 3.6)],
    }
    const cues = speechCaptionCues(timed, 0)
    expect(cues.length).toBeGreaterThan(1)
    cues.slice(1).forEach((c, k) => { expect(cues[k].end).toBeLessThanOrEqual(c.start); expect(cues[k].end).toBeGreaterThan(cues[k].start) })
  })
})
