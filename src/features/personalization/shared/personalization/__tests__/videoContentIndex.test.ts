import { describe, expect, it } from 'vitest'
import { detectShots, histogram, histogramDistance, mergeShot, splitShot, type SampledFrame } from '../localAI/analysis/shots'
import { buildVideoContentIndex, classifyText, sceneAt, templateScript } from '../localAI/analysis/videoContentIndex'

const solid = (t: number, r: number, g: number, b: number, w = 8, h = 8): SampledFrame => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) { data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = 255 }
  return { t, width: w, height: h, data }
}
const clip = (colors: Array<[number, number, number]>, per: number, dt = 0.5) => colors.flatMap((c, ci) => Array.from({ length: per }, (_, k) => solid((ci * per + k) * dt, ...c)))

describe('shot detection', () => {
  it('finds the cuts between three differently coloured shots', () => {
    const frames = clip([[250, 10, 10], [10, 250, 10], [10, 10, 250]], 6)
    const shots = detectShots(frames, 9)
    expect(shots).toHaveLength(3)
    expect(shots[1].startSec).toBeCloseTo(2.75, 1)
    expect(shots[0].startSec).toBe(0)
    expect(shots.at(-1)!.endSec).toBe(9)
    expect(shots[1].confidence).toBeGreaterThan(0.5)
  })
  it('finds one shot in a steady video and ignores small changes', () => {
    const frames = Array.from({ length: 10 }, (_, i) => solid(i * 0.5, 100 + i, 100, 100))
    expect(detectShots(frames, 5)).toHaveLength(1)
  })
  it('does not cut on a one-frame flash shorter than the minimum shot', () => {
    const frames = [...clip([[200, 20, 20]], 4), solid(2, 20, 20, 200), ...clip([[200, 20, 20]], 4).map((f) => ({ ...f, t: f.t + 2.5 }))]
    expect(detectShots(frames, 4.5, { minShotSec: 1.5 }).length).toBe(1)
  })
  it('measures histogram distance between identical and opposite frames', () => {
    expect(histogramDistance(histogram(solid(0, 9, 9, 9)), histogram(solid(0, 9, 9, 9)))).toBe(0)
    expect(histogramDistance(histogram(solid(0, 0, 0, 0)), histogram(solid(0, 255, 255, 255)))).toBeCloseTo(1, 5)
  })
  it('supports manual split and merge with renumbering', () => {
    const shots = detectShots(clip([[250, 10, 10], [10, 250, 10]], 6), 6)
    const split = splitShot(shots, 1)
    expect(split).toHaveLength(3)
    expect(split.map((s) => s.index)).toEqual([0, 1, 2])
    const merged = mergeShot(split, 1)
    expect(merged).toHaveLength(2)
    expect(merged[0].endSec).toBe(shots[0].endSec)
  })
})

describe('VideoContentIndex', () => {
  const shots = [{ index: 0, startSec: 0, endSec: 3, keyFrameSec: 1.5, confidence: 1 }, { index: 1, startSec: 3, endSec: 6, keyFrameSec: 4.5, confidence: 0.9 }, { index: 2, startSec: 6, endSec: 9, keyFrameSec: 7.5, confidence: 0.9 }]
  const idx = buildVideoContentIndex({
    sourceKey: 'k', durationSec: 9, width: 1920, height: 1080, hasAudio: true, shots,
    ocr: [{ text: 'Acme Dental', startSec: 0.2, endSec: 2.8, confidence: 0.9 }, { text: 'Book today and save 20%', startSec: 6.2, endSec: 8.8, confidence: 0.8 }],
    words: [{ word: 'Welcome', startSec: 3.2, endSec: 3.6 }, { word: 'friends', startSec: 3.7, endSec: 4.1 }],
    descriptions: { 1: { text: 'a dentist talking to a patient', source: 'florence-2' } },
    silences: [{ startSec: 0, endSec: 3 }, { startSec: 6, endSec: 9 }],
  })
  it('assigns on-screen text, speech, silence and kind to the right scenes', () => {
    expect(idx.scenes[0]).toMatchObject({ kind: 'title', silent: true })
    expect(idx.scenes[0].onScreenText[0]).toMatchObject({ text: 'Acme Dental', kind: 'headline' })
    expect(idx.scenes[1]).toMatchObject({ kind: 'speaking', silent: false, speech: { hasSpeech: true, text: 'Welcome friends' }, descriptionSource: 'florence-2' })
    expect(idx.scenes[2].onScreenText[0].kind).toBe('cta')
    expect(idx.sources).toEqual(['shot-detection', 'ocr', 'speech-recognition', 'florence-2'])
    expect(sceneAt(idx, 4)!.index).toBe(1)
    expect(sceneAt(idx, 99)!.index).toBe(2)
  })
  it('classifies offers and calls to action from the words only', () => {
    expect(classifyText('Save 20% today', 3)).toBe('offer')
    expect(classifyText('Call now', 3)).toBe('cta')
    expect(classifyText('Welcome', 0)).toBe('headline')
  })
  it('writes a deterministic script from what was read, fits the words to the scene, and leaves empty scenes blank', () => {
    const s = templateScript(idx)
    expect(s[0]).toMatchObject({ text: 'Acme Dental', source: 'on-screen-text' })
    expect(s[1]).toMatchObject({ text: 'Welcome friends', source: 'original-speech' })
    expect(s[2].source).toBe('on-screen-text')
    const none = templateScript(buildVideoContentIndex({ sourceKey: 'k', durationSec: 3, width: 1, height: 1, hasAudio: false, shots: [shots[0]] }))
    expect(none[0]).toMatchObject({ text: '', source: 'placeholder' })
    const long = buildVideoContentIndex({ sourceKey: 'k', durationSec: 2, width: 1, height: 1, hasAudio: true, shots: [{ index: 0, startSec: 0, endSec: 2, keyFrameSec: 1, confidence: 1 }], ocr: [{ text: 'one two three four five six seven eight nine ten', startSec: 0, endSec: 2, confidence: 1 }] })
    expect(templateScript(long)[0].text.split(' ').length).toBeLessThanOrEqual(5)
  })
  it('does not describe what it did not read', () => {
    const none = buildVideoContentIndex({ sourceKey: 'k', durationSec: 3, width: 1, height: 1, hasAudio: true, shots: [shots[0]] })
    expect(none.scenes[0].summary).toMatch(/No text, speech or description/)
    expect(none.scenes[0].kind).toBe('unknown')
  })
})
