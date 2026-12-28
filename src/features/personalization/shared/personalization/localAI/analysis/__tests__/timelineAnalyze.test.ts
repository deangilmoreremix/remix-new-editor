import { describe, it, expect } from 'vitest'
import type { AnalysisStore } from '../indexCache'
import type { StoredAnalysis } from '../analysisRecord'
import type { PipelineDeps } from '../analysisPipeline'
import { analyzeTimelineClip, mapRawToTimeline, toTimeline } from '../timelineAnalyze'
import { narrationForScenes } from '../sceneScript'

const memStore = (): AnalysisStore & { rows: Map<string, StoredAnalysis> } => { const rows = new Map<string, StoredAnalysis>(); return { rows, get: async (k) => rows.get(k), put: async (r) => { rows.set(r.sourceKey, r) }, delete: async (k) => { rows.delete(k) }, list: async () => [] } }
const frame = (atSec: number) => ({ atSec, blob: new Blob(['x']) })
const deps = (calls: string[]): PipelineDeps => ({
  structure: async () => { calls.push('structure'); return { durationSec: 14, width: 1280, height: 720, hasAudio: false, audioReadable: true, framesSampled: 28, engine: 'webcodecs-worker', silences: [{ startSec: 0, endSec: 14 }], thumbs: [],
    shots: [{ index: 0, startSec: 0, endSec: 6, keyFrameSec: 3, confidence: 1 }, { index: 1, startSec: 6, endSec: 10, keyFrameSec: 8, confidence: 0.9 }, { index: 2, startSec: 10, endSec: 14, keyFrameSec: 12, confidence: 0.9 }], keyframes: [frame(3), frame(8), frame(12)] } },
  keyframeAt: async (_f, t) => frame(t),
  text: async () => { calls.push('text'); return [{ text: 'Grand Opening Sale', startSec: 6, endSec: 10, confidence: 0.9 }, { text: 'Visit acme.example', startSec: 10, endSec: 14, confidence: 0.85 }] },
  speech: async () => [], describe: async () => [],
})
const file = new Blob([new Uint8Array(2048)])
const clip = { id: 'c1', name: 'Upload', startTime: 0, duration: 14, trimStart: 0, speed: 1 }

describe('Timeline Editor analyzer (scene detection + on-screen text of the uploaded clip)', () => {
  it('turns the detected scenes of the file into scenes of the sequence, with no text reader unless asked', async () => {
    const calls: string[] = []
    const r = await analyzeTimelineClip({ file, clip, otherClips: [], titles: [], durationSec: 14, ocr: false, store: memStore(), sourceKey: 'k1', deps: deps(calls) })
    expect(calls).toEqual(['structure'])
    expect(r.scenesFromPicture).toBe(3); expect(r.textRead).toBe(false)
    expect(r.index!.scenes.map((s) => [s.startSec, s.endSec])).toEqual([[0, 6], [6, 10], [10, 14]])
    expect(r.index!.sources).toContain('scene-detection')
    expect(r.index!.sources).not.toContain('on-screen-text')
  })
  it('with the text reader: on-screen text becomes scene lines, offers and calls to action held for confirmation', async () => {
    const calls: string[] = []
    const r = await analyzeTimelineClip({ file, clip, otherClips: [], titles: [], durationSec: 14, ocr: true, store: memStore(), sourceKey: 'k1', deps: deps(calls) })
    expect(calls).toEqual(['structure', 'text'])
    const lines = narrationForScenes(r.index!, { businessName: 'Acme Dental' })
    expect(lines[0].text).toMatch(/Welcome to Acme Dental/)
    expect(lines[1].needsConfirmation.join(' ')).toMatch(/Grand Opening Sale/)
    expect(lines[1].text).toBe('')
  })
  it('maps the file\'s time onto the timeline: start offset, trim and speed, and drops what is cut away', () => {
    const c = { id: 'c', startTime: 10, duration: 4, trimStart: 6, speed: 2 }
    expect(toTimeline(c, 8)).toBe(11)
    const raw = { shots: [{ index: 0, startSec: 0, endSec: 6, keyFrameSec: 3, confidence: 1 }, { index: 1, startSec: 6, endSec: 10, keyFrameSec: 8, confidence: 1 }, { index: 2, startSec: 10, endSec: 14, keyFrameSec: 12, confidence: 1 }], thumbs: [], silences: [], ocr: [{ text: 'a', startSec: 0, endSec: 5, confidence: 1 }, { text: 'b', startSec: 7, endSec: 9, confidence: 1 }], words: null, descriptions: null, framesSampled: 1, edited: false }
    const m = mapRawToTimeline(raw, c)
    // visible source range: 6 .. 14 (4 s of timeline at 2x)
    expect(m.shots.map((s) => [s.startSec, s.endSec])).toEqual([[10, 12], [12, 14]])
    expect(m.ocr!.map((o) => o.text)).toEqual(['b'])
  })
  it('reuses a cached analysis (the Personalization Modal and the Timeline Editor share one per file) and only runs missing readers', async () => {
    const store = memStore(); const calls: string[] = []
    await analyzeTimelineClip({ file, clip, otherClips: [], titles: [], durationSec: 14, ocr: false, store, sourceKey: 'k1', deps: deps(calls) })
    const second: string[] = []
    const r = await analyzeTimelineClip({ file, clip, otherClips: [], titles: [], durationSec: 14, ocr: true, store, sourceKey: 'k1', deps: deps(second) })
    expect(second).toEqual(['text']); expect(r.reused).toBe(false)
    const third: string[] = []
    const r3 = await analyzeTimelineClip({ file, clip, otherClips: [], titles: [], durationSec: 14, ocr: true, store, sourceKey: 'k1', deps: deps(third) })
    expect(third).toEqual([]); expect(r3.reused).toBe(true)
  })
  it('keeps other clips as whole scenes and titles as on-screen text alongside the analysed clip', async () => {
    const r = await analyzeTimelineClip({ file, clip: { ...clip, duration: 14 }, otherClips: [{ id: 'c2', name: 'B', startSec: 14, endSec: 18 }], titles: [{ startSec: 14, endSec: 18, text: 'Thank you' }], durationSec: 18, ocr: false, store: memStore(), sourceKey: 'k1', deps: deps([]) })
    expect(r.index!.scenes).toHaveLength(4)
    expect(r.index!.scenes[3].onScreenText.map((t) => t.text)).toEqual(['Thank you'])
  })
})
