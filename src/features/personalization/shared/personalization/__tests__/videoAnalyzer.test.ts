// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { assembleIndex, describeSceneManually, makeRecord, mergeSceneInto, scenesNeedingThumb, splitSceneAt, withThumb, type RawAnalysis, type StoredAnalysis } from '../localAI/analysis/analysisRecord'
import { analyzeVideoSource, missingStages, type PipelineDeps } from '../localAI/analysis/analysisPipeline'
import { safeStore, type AnalysisStore } from '../localAI/analysis/indexCache'
import { narrationForScenes } from '../localAI/analysis/sceneScript'
import { silentRangesFromRms } from '../localAI/analysis/silences'
import { sourceKeyOf } from '../localAI/analysis/sourceKey'
import { indexFromTemplate } from '../localAI/analysis/templateMetadata'
import { speechSilenceSegments } from '../localAI/analysis/readers'
import { refineShotEdges, type SampledFrame } from '../localAI/analysis/shots'
import { sampleTimes, type StructureResult } from '../localAI/analysis/structureTypes'

const meta = { sourceKey: 'k1', durationSec: 12, width: 640, height: 360, hasAudio: true }
const raw = (over: Partial<RawAnalysis> = {}): RawAnalysis => ({
  shots: [
    { index: 0, startSec: 0, endSec: 4, keyFrameSec: 2, confidence: 1 },
    { index: 1, startSec: 4, endSec: 8, keyFrameSec: 6, confidence: 0.8 },
    { index: 2, startSec: 8, endSec: 12, keyFrameSec: 10, confidence: 0.4 },
  ],
  thumbs: [{ atSec: 2, url: 'data:a' }, { atSec: 6, url: 'data:b' }, { atSec: 10, url: 'data:c' }],
  silences: [{ startSec: 8, endSec: 12 }], ocr: null, words: null, descriptions: null, framesSampled: 24, edited: false, ...over,
})
const memStore = (): AnalysisStore & { map: Map<string, StoredAnalysis> } => {
  const map = new Map<string, StoredAnalysis>()
  return { map, get: async (k) => map.get(k), put: async (r) => { map.set(r.sourceKey, r) }, delete: async (k) => { map.delete(k) }, list: async () => [...map.values()] }
}

describe('record: scenes derived from time-anchored pieces', () => {
  it('assigns thumbnails, text, words and silence to the right scene', () => {
    const idx = assembleIndex(meta, raw({ ocr: [{ text: 'Grand opening', startSec: 0, endSec: 4, confidence: 0.9 }], words: [{ word: 'hello', startSec: 5, endSec: 5.4 }, { word: 'there', startSec: 5.5, endSec: 5.9 }] }))
    expect(idx.scenes.map((s) => s.thumbnailUrl)).toEqual(['data:a', 'data:b', 'data:c'])
    expect(idx.scenes[0].onScreenText[0].text).toBe('Grand opening')
    expect(idx.scenes[1].speech).toEqual({ hasSpeech: true, text: 'hello there' })
    expect(idx.scenes[2].silent).toBe(true)
    expect(idx.sources).toEqual(['shot-detection', 'ocr', 'speech-recognition'])
  })
  it('does not claim a reader that was not run', () => {
    expect(assembleIndex(meta, raw()).sources).toEqual(['shot-detection'])
  })
  it('split keeps the text and speech of the original span, marks scenes manual, and needs one new thumbnail', () => {
    const rec = makeRecord(meta, raw({ ocr: [{ text: 'Open daily', startSec: 4, endSec: 8, confidence: 0.9 }] }))
    const split = splitSceneAt(rec, 6)
    expect(split.index.scenes).toHaveLength(4)
    expect(split.index.scenes.every((s) => s.manual)).toBe(true)
    expect(split.index.scenes[1].onScreenText[0].text).toBe('Open daily')
    expect(split.index.scenes[2].onScreenText[0].text).toBe('Open daily')
    expect(scenesNeedingThumb(split)).toHaveLength(1)
    const needy = scenesNeedingThumb(split)[0]
    const withNew = withThumb(split, needy.keyFrameSec, 'data:new')
    expect(scenesNeedingThumb(withNew)).toHaveLength(0)
    expect(withNew.index.scenes[needy.index].thumbnailUrl).toBe('data:new')
  })
  it('split near a boundary is ignored; merge joins into the previous scene; scene 0 cannot merge', () => {
    const rec = makeRecord(meta, raw())
    expect(splitSceneAt(rec, 4.05)).toBe(rec)
    const merged = mergeSceneInto(rec, 1)
    expect(merged.index.scenes.map((s) => [s.startSec, s.endSec])).toEqual([[0, 8], [8, 12]])
    expect(mergeSceneInto(rec, 0)).toBe(rec)
  })
  it('a manual description is labelled manual and survives a later split', () => {
    const rec = describeSceneManually(makeRecord(meta, raw()), 1, '  Our front desk  ')
    expect(rec.index.scenes[1].description).toBe('Our front desk')
    expect(rec.index.scenes[1].descriptionSource).toBe('manual')
    const after = splitSceneAt(rec, 7)
    expect(after.index.scenes.filter((s) => s.descriptionSource === 'manual')).toHaveLength(1)
    expect(describeSceneManually(rec, 1, '').index.scenes[1].description).toBeUndefined()
  })
})

describe('script per scene: only what the video shows plus verified facts', () => {
  const facts = { businessName: 'Acme Dental', location: 'Austin', phone: '555-0100', website: 'acme.example', cta: 'Book your visit' }
  it('opens with the business name, closes with the profile call to action, never invents anything else', () => {
    const idx = assembleIndex(meta, raw())
    const n = narrationForScenes(idx, facts)
    expect(n[0]).toMatchObject({ source: 'business-facts', text: 'Welcome to Acme Dental in Austin.' })
    expect(n[1]).toMatchObject({ source: 'placeholder', text: '' })
    expect(n[2].source).toBe('business-facts')
    expect(n[2].text).toBe('Book your visit. Visit acme.example. Call 555-0100.'.split(' ').slice(0, n[2].wordBudget).join(' '))
    expect(n[2].text).not.toMatch(/best|guarantee|years|award|#1/i)
  })
  it('without facts the empty scenes stay empty (no generic marketing copy)', () => {
    expect(narrationForScenes(assembleIndex(meta, raw())).map((s) => s.text)).toEqual(['', '', ''])
  })
  it('uses on-screen text but holds prices and claims back for confirmation', () => {
    const idx = assembleIndex(meta, raw({ ocr: [{ text: 'Family dentistry in town', startSec: 0, endSec: 4, confidence: 0.9 }, { text: 'Only $49 today', startSec: 0, endSec: 4, confidence: 0.9 }, { text: '50% off all cleanings', startSec: 0, endSec: 4, confidence: 0.9 }] }))
    const [first] = narrationForScenes(idx, facts)
    expect(first.source).toBe('on-screen-text')
    expect(first.text).toContain('Family dentistry')
    expect(first.text).not.toMatch(/\$49|50%/)
    expect(first.needsConfirmation.join(' ')).toMatch(/\$49/)
  })
  it('recommends keeping the original speaker, narrating over silence, and skipping very short scenes', () => {
    const r = raw({ words: [{ word: 'welcome', startSec: 4.5, endSec: 5 }], shots: [{ index: 0, startSec: 0, endSec: 4, keyFrameSec: 2, confidence: 1 }, { index: 1, startSec: 4, endSec: 8, keyFrameSec: 6, confidence: 1 }, { index: 2, startSec: 8, endSec: 8.8, keyFrameSec: 8.4, confidence: 1 }, { index: 3, startSec: 8.8, endSec: 12, keyFrameSec: 10, confidence: 1 }] })
    const n = narrationForScenes(assembleIndex(meta, r), facts)
    expect(n[1].recommendation.action).toBe('keep-original')
    expect(n[2].recommendation.action).toBe('skip')
    expect(n[3].recommendation.action).toBe('add')
  })
  it('does not claim to know whether anyone speaks when the speech was not transcribed', () => {
    const n = narrationForScenes(assembleIndex(meta, raw()), facts)
    expect(n[0].recommendation.action).toBe('unknown')
    expect(n[0].recommendation.reason).toMatch(/not transcribed/)
    expect(n[2].recommendation.action).toBe('add')
  })
  it('labels automatic descriptions as suggestions', () => {
    const idx = assembleIndex(meta, raw({ descriptions: [{ atSec: 6, text: 'a person talking to the camera', source: 'clip' }] }))
    const n = narrationForScenes(idx, {})
    expect(n[1].source).toBe('description')
    expect(n[1].basis).toMatch(/automatic suggestion/i)
  })
})

describe('pipeline: analyse once per source hash, run only the missing readers', () => {
  const structure: StructureResult = { durationSec: 12, width: 640, height: 360, hasAudio: true, audioReadable: true, shots: raw().shots, thumbs: raw().thumbs, keyframes: [2, 6, 10].map((atSec) => ({ atSec, blob: new Blob(['x']) })), silences: [], framesSampled: 24, engine: 'webcodecs-worker' }
  const deps = (): PipelineDeps & { calls: Record<string, number> } => {
    const calls = { structure: 0, text: 0, speech: 0, describe: 0, keyframeAt: 0 }
    return {
      calls,
      structure: async () => { calls.structure++; return structure },
      keyframeAt: async (_f, atSec) => { calls.keyframeAt++; return { atSec, blob: new Blob(['y']) } },
      text: async () => { calls.text++; return [{ text: 'Hello', startSec: 0, endSec: 4, confidence: 0.9 }] },
      speech: async () => { calls.speech++; return [{ word: 'hi', startSec: 5, endSec: 5.2 }] },
      describe: async () => { calls.describe++; return [{ atSec: 2, text: 'a logo', source: 'clip' as const }] },
    }
  }
  const file = new Blob(['video-bytes'])
  it('first run reads the structure; a second run for another recipient reads nothing', async () => {
    const store = memStore(); const d = deps()
    const a = await analyzeVideoSource(file, { stages: { ocr: false, speech: false, describe: false }, store, deps: d, sourceKey: 'k1' })
    expect(a.reused).toBe(false)
    const b = await analyzeVideoSource(file, { stages: { ocr: false, speech: false, describe: false }, store, deps: d, sourceKey: 'k1' })
    expect(b.reused).toBe(true)
    expect(d.calls.structure).toBe(1)
  })
  it('adds only the reader that is missing, re-using the stored scenes', async () => {
    const store = memStore(); const d = deps()
    await analyzeVideoSource(file, { stages: { ocr: true, speech: false, describe: false }, store, deps: d, sourceKey: 'k1' })
    const r = await analyzeVideoSource(file, { stages: { ocr: true, speech: true, describe: false }, store, deps: d, sourceKey: 'k1' })
    expect(d.calls).toMatchObject({ structure: 1, text: 1, speech: 1 })
    expect(r.record.index.sources).toEqual(['shot-detection', 'ocr', 'speech-recognition'])
    expect(store.map.get('k1')?.raw.words).toHaveLength(1)
  })
  it('re-extracts key frames from the video when a reader is added to a stored analysis', async () => {
    const store = memStore(); const d = deps()
    await analyzeVideoSource(file, { stages: { ocr: false, speech: false, describe: false }, store, deps: d, sourceKey: 'k1' })
    await analyzeVideoSource(file, { stages: { ocr: false, speech: false, describe: 'clip' }, store, deps: d, sourceKey: 'k1' })
    expect(d.calls.keyframeAt).toBe(3)
    expect(store.map.get('k1')?.raw.describedBy).toBe('clip')
    expect(missingStages(store.map.get('k1'), { ocr: false, speech: false, describe: 'clip' })).toEqual([])
  })
  it('a cancelled run keeps the stages that finished', async () => {
    const store = memStore(); const d = deps(); const ac = new AbortController()
    d.speech = async () => { ac.abort(); throw Object.assign(new Error('Cancelled'), { name: 'AbortError' }) }
    await expect(analyzeVideoSource(file, { stages: { ocr: true, speech: true, describe: false }, store, deps: d, sourceKey: 'k1', signal: ac.signal })).rejects.toThrow('Cancelled')
    expect(store.map.get('k1')?.raw.ocr).toHaveLength(1)
    expect(store.map.get('k1')?.raw.words).toBeNull()
  })
  it('a video with no audio track is recorded as nothing said, without calling the speech reader', async () => {
    const store = memStore(); const d = deps()
    d.structure = async () => ({ ...structure, hasAudio: false })
    const r = await analyzeVideoSource(file, { stages: { ocr: false, speech: true, describe: false }, store, deps: d, sourceKey: 'k2' })
    expect(d.calls.speech).toBe(0)
    expect(r.record.raw.words).toEqual([])
  })
  it('keeps working (without remembering) when the browser store fails', async () => {
    const broken: AnalysisStore = { get: async () => { throw new Error('denied') }, put: async () => { throw new Error('denied') }, delete: async () => undefined, list: async () => [] }
    const s = safeStore(broken)
    const r = await analyzeVideoSource(file, { stages: { ocr: false, speech: false, describe: false }, store: s, deps: deps(), sourceKey: 'k3' })
    expect(r.record.index.scenes).toHaveLength(3)
    expect(s.lastError()).toBe('denied')
  })
})

describe('helpers', () => {
  it('refines a coarse cut to the frame pair that differs most', () => {
    const px = (t: number, v: number): SampledFrame => ({ t, width: 4, height: 4, data: new Uint8ClampedArray(64).fill(v) })
    const fine = Array.from({ length: 26 }, (_, k) => px(5.5 + k * 0.04, 5.5 + k * 0.04 < 6.0 ? 20 : 220))
    const coarse = [{ index: 0, startSec: 0, endSec: 5.75, keyFrameSec: 2.9, confidence: 1 }, { index: 1, startSec: 5.75, endSec: 10, keyFrameSec: 8, confidence: 0.9 }]
    const out = refineShotEdges(coarse, fine, 0.5)
    expect(out[1].startSec).toBeGreaterThan(5.96)
    expect(out[1].startSec).toBeLessThan(6.04)
    expect(out[0].endSec).toBe(out[1].startSec)
    expect(refineShotEdges(coarse, [], 0.5)[1].startSec).toBe(5.75)
  })
  it('template metadata: scenes from the template’s own text layers, no pixels, honest source', () => {
    const idx = indexFromTemplate({ id: 'm1', name: 'Crash zoom', summary: 'Fast punch-in', durationSec: 6, layers: [{ kind: 'headline', text: 'Spring sale', startSec: 0, endSec: 3 }, { kind: 'cta', text: 'Visit us', startSec: 3, endSec: 6 }] })
    expect(idx.sources).toEqual(['template-metadata'])
    expect(idx.scenes.map((s) => [s.startSec, s.endSec])).toEqual([[0, 3], [3, 6]])
    expect(idx.scenes[1].onScreenText[0].text).toBe('Visit us')
    expect(idx.scenes.every((s) => s.confidence === 1)).toBe(true)
  })
  it('speech / silence segments in time order', () => {
    const seg = speechSilenceSegments([{ word: 'a', startSec: 1, endSec: 1.3 }, { word: 'b', startSec: 1.5, endSec: 2 }, { word: 'c', startSec: 5, endSec: 5.4 }], [{ startSec: 2.5, endSec: 4.5 }], 8)
    expect(seg.map((s) => [s.kind, s.startSec, s.endSec])).toEqual([['sound', 0, 1], ['speech', 1, 2], ['sound', 2, 2.5], ['silence', 2.5, 4.5], ['sound', 4.5, 5], ['speech', 5, 5.4], ['sound', 5.4, 8]])
  })
  it('silence ranges from an RMS envelope', () => {
    const rms = [0.2, 0.2, 0, 0, 0, 0, 0, 0, 0, 0, 0.3]
    expect(silentRangesFromRms(rms, 0.05, { minSec: 0.3 })).toEqual([{ startSec: 0.1, endSec: 0.5 }])
  })
  it('source key: same bytes same key, different bytes different key', async () => {
    const a = await sourceKeyOf(new Blob(['abc'.repeat(1000)])), b = await sourceKeyOf(new Blob(['abc'.repeat(1000)])), c = await sourceKeyOf(new Blob(['abd'.repeat(1000)]))
    expect(a).toBe(b); expect(a).not.toBe(c); expect(a).toMatch(/^sv1-3000-[0-9a-f]{32}$/)
  })
  it('sample times respect the interval and the frame cap', () => {
    expect(sampleTimes(10).length).toBe(20)
    expect(sampleTimes(600, { maxFrames: 100 }).length).toBeLessThanOrEqual(100)
    expect(sampleTimes(0)).toEqual([0])
  })
})
