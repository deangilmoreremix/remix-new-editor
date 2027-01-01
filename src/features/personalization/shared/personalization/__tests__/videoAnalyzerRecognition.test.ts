// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { analyzeVideoSource, missingStages, type PipelineDeps } from '../localAI/analysis/analysisPipeline'
import { assembleIndex, correctScene, makeRecord, splitSceneAt, type RawAnalysis } from '../localAI/analysis/analysisRecord'
import { rankScenes, relevanceOf } from '../localAI/analysis/sceneMatch'
import { classifyByLayout } from '../localAI/analysis/videoContentIndex'
import { summariseDetections, visualOf } from '../localAI/analysis/visualTags'

const meta = { sourceKey: 'k1', durationSec: 12, width: 640, height: 360, hasAudio: true }
const raw = (over: Partial<RawAnalysis> = {}): RawAnalysis => ({
  shots: [
    { index: 0, startSec: 0, endSec: 6, keyFrameSec: 3, confidence: 1 },
    { index: 1, startSec: 6, endSec: 12, keyFrameSec: 9, confidence: 0.8 },
  ],
  thumbs: [], silences: [], ocr: null, words: null, descriptions: null, framesSampled: 12, edited: false, ...over,
})

describe('headline and caption from where and how big the line is', () => {
  const head = { x: 0.2, y: 0.3, w: 0.6, h: 0.14 }
  const cap = { x: 0.2, y: 0.84, w: 0.6, h: 0.05 }
  it('the large line in the upper part is the headline, the small line at the bottom is the caption', () => {
    const peers = [{ box: head }, { box: cap }]
    expect(classifyByLayout('Summer Garden Tour', head, peers, 5)).toBe('headline')
    expect(classifyByLayout('Our team plants the herbs you see here', cap, peers, 0)).toBe('caption')
  })
  it('does not call a small mid-frame line a headline, and a lone bottom line is a caption', () => {
    expect(classifyByLayout('small note', { x: 0.1, y: 0.4, w: 0.2, h: 0.03 }, [{ box: head }], 1)).toBe('other')
    expect(classifyByLayout('subtitle', cap, [{ box: cap }], 1)).toBe('caption')
  })
  it('offers and calls to action keep their own kind wherever they are', () => {
    expect(classifyByLayout('Book now', cap, [{ box: cap }], 1)).toBe('cta')
    expect(classifyByLayout('50% off', head, [{ box: head }], 1)).toBe('offer')
  })
  it('without a position the earlier rule still applies', () => {
    expect(classifyByLayout('Welcome', undefined, [], 0)).toBe('headline')
    expect(classifyByLayout('Welcome', undefined, [], 3)).toBe('other')
  })
  it('the scene index carries the layout kind and the box', () => {
    const idx = assembleIndex(meta, raw({ ocr: [{ text: 'Summer Garden Tour', startSec: 0, endSec: 6, confidence: 0.9, box: head }, { text: 'Our team plants herbs', startSec: 0, endSec: 6, confidence: 0.9, box: cap }] }))
    expect(idx.scenes[0].onScreenText.map((t) => t.kind)).toEqual(['headline', 'caption'])
    expect(idx.scenes[0].onScreenText[0].box).toEqual(head)
  })
})

describe('recognised objects, products, services and activities', () => {
  it('keeps one entry per object kind with its count, only above the detector threshold', () => {
    const t = summariseDetections(3, [{ label: 'cup', score: 0.9 }, { label: 'cup', score: 0.75 }, { label: 'person', score: 0.97 }, { label: 'chair', score: 0.5 }])
    expect(t.map((x) => [x.label, x.count])).toEqual([['person', 1], ['cup', 2]])
    expect(t.every((x) => x.source === 'detr' && x.group === 'object')).toBe(true)
  })
  it('puts the tags on the scene they fall in and lists the sources', () => {
    const tags = [{ atSec: 3, group: 'product' as const, label: 'perfume bottle', score: 0.6, source: 'clip' as const }, { atSec: 9, group: 'activity' as const, label: 'person lifting weights', score: 0.7, source: 'clip' as const }]
    const idx = assembleIndex(meta, raw({ tags }))
    expect(idx.scenes[0].visual?.products[0].label).toBe('perfume bottle')
    expect(idx.scenes[0].kind).toBe('product')
    expect(idx.scenes[1].visual?.activities[0].label).toBe('person lifting weights')
    expect(idx.sources).toContain('visual-recognition')
    expect(idx.scenes[0].summary).toContain('Recognised: perfume bottle')
  })
  it('does not claim the recogniser ran when it did not', () => {
    const idx = assembleIndex(meta, raw())
    expect(idx.sources).not.toContain('visual-recognition')
    expect(idx.scenes[0].visual).toBeUndefined()
  })
  it('a scene with nothing recognised is recorded as run, with empty groups', () => {
    const idx = assembleIndex(meta, raw({ tags: [] }))
    expect(idx.scenes[0].visual).toEqual({ objects: [], products: [], services: [], activities: [] })
  })
  it('visualOf sorts by score', () => {
    expect(visualOf([{ atSec: 1, group: 'object', label: 'cup', score: 0.7, source: 'detr' }, { atSec: 1, group: 'object', label: 'person', score: 0.9, source: 'detr' }]).objects.map((o) => o.label)).toEqual(['person', 'cup'])
  })
  it('runs once as a stage and is not repeated', async () => {
    const map = new Map<string, ReturnType<typeof makeRecord>>()
    const store = { get: async (k: string) => map.get(k), put: async (r: ReturnType<typeof makeRecord>) => { map.set(r.sourceKey, r) }, delete: async () => undefined, list: async () => [...map.values()] }
    let calls = 0
    const deps = {
      structure: async () => ({ shots: raw().shots, thumbs: [], silences: [], keyframes: [{ atSec: 3, blob: new Blob() }, { atSec: 9, blob: new Blob() }], durationSec: 12, width: 640, height: 360, hasAudio: false, framesSampled: 12, engine: 'webcodecs-worker' }),
      keyframeAt: async (_f: Blob, atSec: number) => ({ atSec, blob: new Blob() }),
      text: async () => [], speech: async () => [], describe: async () => [],
      visual: async () => { calls++; return [{ atSec: 3, group: 'object' as const, label: 'cup', score: 0.9, source: 'detr' as const }] },
    } as unknown as PipelineDeps
    const file = new Blob(['x'])
    const first = await analyzeVideoSource(file, { stages: { ocr: false, speech: false, describe: false, visual: true }, store, deps, sourceKey: 'k' })
    expect(first.record.index.scenes[0].visual?.objects[0].label).toBe('cup')
    expect(missingStages(first.record, { ocr: false, speech: false, describe: false, visual: true })).toEqual([])
    await analyzeVideoSource(file, { stages: { ocr: false, speech: false, describe: false, visual: true }, store, deps, sourceKey: 'k' })
    expect(calls).toBe(1)
  })
})

describe('matching a line to the scene pictures', () => {
  const shots = raw().shots
  it('ranks by similarity and names a band; an unrelated line gets no recommendation', () => {
    const rows = rankScenes(shots, [0.31, 0.16])
    expect(rows.map((r) => [r.sceneIndex, r.rank, r.band])).toEqual([[0, 1, 'strong'], [1, 2, 'weak']])
    expect(rows[0].relevance).toBeGreaterThan(rows[1].relevance)
    expect(rankScenes(shots, [0.17, 0.15]).every((r) => r.band === 'weak')).toBe(true)
  })
  it('relevance is bounded 0..1', () => { expect(relevanceOf(0)).toBe(0); expect(relevanceOf(0.9)).toBe(1) })
})

describe('manual scene correction', () => {
  const base = () => makeRecord(meta, raw({ ocr: [{ text: 'Grnad Openng', startSec: 0, endSec: 6, confidence: 0.6 }], tags: [{ atSec: 3, group: 'object', label: 'tie', score: 0.8, source: 'detr' }, { atSec: 3, group: 'object', label: 'cup', score: 0.8, source: 'detr' }] }))
  it('replaces misread text, changes the type, removes a wrong item, and says so', () => {
    let r = correctScene(base(), 0, { texts: ['Grand Opening'] })
    r = correctScene(r, 0, { kind: 'product' })
    r = correctScene(r, 0, { removeTag: 'object:tie' })
    const s = r.index.scenes[0]
    expect(s.onScreenText.map((t) => t.text)).toEqual(['Grand Opening'])
    expect(s.kind).toBe('product')
    expect(s.visual?.objects.map((o) => o.label)).toEqual(['cup'])
    expect(s.corrected).toBe(true)
    expect(r.index.sources).toContain('manual')
    expect(r.index.scenes[1].corrected).toBeUndefined()
  })
  it('does not pretend the text was read when only a correction supplies it', () => {
    const r = correctScene(makeRecord(meta, raw()), 1, { texts: ['Visit us'] })
    expect(r.index.sources).not.toContain('ocr')
    expect(r.index.scenes[1].onScreenText[0]).toMatchObject({ text: 'Visit us', manual: true })
  })
  it('undo restores what was read; a correction survives a split of the scene', () => {
    let r = correctScene(base(), 0, { texts: ['Grand Opening'], kind: 'text' })
    r = splitSceneAt(r, 5)
    expect(r.index.scenes[0].onScreenText[0].text).toBe('Grand Opening')
    const undone = correctScene(correctScene(r, 0, { texts: null, kind: null }), 0, { restoreTags: true })
    expect(undone.index.scenes[0].onScreenText[0].text).toBe('Grnad Openng')
    expect(undone.index.scenes[0].corrected).toBeUndefined()
  })
})
