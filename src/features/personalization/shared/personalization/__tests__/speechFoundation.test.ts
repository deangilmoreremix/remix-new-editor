import { describe, expect, it } from 'vitest'
import { protect, restore } from '../localAI/speech/protectedTokens'
import { fitNarration } from '../localAI/fitting/durationFit'
import { recomputeFrames, confidenceFor, planIssues, type SpeechTimingPlan, type SceneTiming } from '../localAI/speech/SpeechTimingPlan'


describe('protected tokens', () => {
  const terms = ['Acme Roofing']
  it('keeps a brand that is also the start of a web address, and the address whole', () => {
    const p = protect('Welcome to AcmeDental. Book at AcmeDental.com today.', { terms: ['AcmeDental'] })
    expect(p.map.map((m) => m.original).sort()).toEqual(['AcmeDental', 'AcmeDental.com'])
    expect(p.text).not.toMatch(/\.com/)
    expect(restore(p.text, p)).toMatchObject({ ok: true, text: 'Welcome to AcmeDental. Book at AcmeDental.com today.' })
  })
  it('round-trips tokens, brands and URLs', () => {
    const p = protect('Hola {{firstName}}, visit acme.com for Acme Roofing.', { terms })
    expect(p.text).not.toMatch(/\{\{|acme/i)
    const r = restore(p.text.replace('Hola', 'Hello'), p)
    expect(r.ok).toBe(true)
    expect(r.text).toBe('Hello {{firstName}}, visit acme.com for Acme Roofing.')
  })
  it('detects a placeholder the translator dropped', () => {
    const p = protect('Hi {{firstName}}', {})
    const r = restore('Hi', p)
    expect(r.ok).toBe(false)
    expect(r.problems[0]).toMatch(/Lost "\{\{firstName\}\}"/)
  })
  it('tolerates spacing changes inside placeholders', () => {
    const p = protect('Hi {{firstName}}', {})
    expect(restore(p.text.replace('ZQX0ZQX', 'ZQX 0 ZQX'), p).ok).toBe(true)
  })
})

describe('fitNarration', () => {
  const input = { speechSec: 12, trimmableSilenceSec: 0.5, sceneSec: 10, sceneLocked: false, maxSpeed: 1.15, maxExtendSec: 3, canFreeze: true, canLoopBroll: false }
  it('does nothing when it fits', () => expect(fitNarration({ ...input, speechSec: 9 }).steps).toEqual([]))
  it('trims silence, speeds up, then extends in order', () => {
    const r = fitNarration({ ...input, speechSec: 14 })
    expect(r.steps.map((s) => s.strategy)).toEqual(['trim-silence', 'speed-up', 'extend-scene'])
    expect(r.fits).toBe(true)
    expect(r.playbackRate).toBeLessThanOrEqual(1.15)
  })
  it('never cuts: flags when the scene is locked and nothing fits', () => {
    const r = fitNarration({ ...input, sceneLocked: true, speechSec: 20 })
    expect(r.fits).toBe(false)
    expect(r.warning).toMatch(/Nothing was cut off/)
  })
  it('uses the shorter script first when it keeps protected content', () => {
    const r = fitNarration({ ...input, shorterScriptSec: 9.5 })
    expect(r.useShorterScript).toBe(true)
    expect(r.fits).toBe(true)
  })
})

describe('SpeechTimingPlan', () => {
  const scene = (id: string, s: number, e: number, ext = 0): SceneTiming => ({
    sceneId: id, startFrame: s, endFrame: e, script: 'x', speechStartSec: s / 30, speechEndSec: e / 30, speechDurationSec: (e - s) / 30,
    audioAssetId: id, playbackRate: 1, words: [{ word: 'x', startSec: s / 30, endSec: e / 30 }], timestampSource: 'native', confidence: 0.9,
    captions: [], visualCues: [], extensionFrames: ext, needsReview: [],
  })
  it('ripples later scenes (and their speech) when one is extended', () => {
    const plan: SpeechTimingPlan = { version: 1, fps: 30, totalFrames: 300, scenes: [scene('a', 0, 150, 30), scene('b', 150, 300)] }
    const out = recomputeFrames(plan)
    expect(out.scenes[1].startFrame).toBe(180)
    expect(out.scenes[1].speechStartSec).toBeCloseTo(6)
    expect(out.scenes[1].words[0].startSec).toBeCloseTo(6)
    expect(out.totalFrames).toBe(330)
  })
  it('caps confidence for estimated timing and flags it', () => {
    expect(confidenceFor('estimated', 0.99)).toBeLessThanOrEqual(0.4)
    const s = scene('a', 0, 30); s.timestampSource = 'estimated'
    expect(planIssues({ version: 1, fps: 30, totalFrames: 30, scenes: [s] })[0]).toMatch(/estimated, not verified/)
  })
})

describe('names placeholder style', () => {
  it('round-trips, tolerating case and CJK adjacency', async () => {
    const { protect, restore } = await import('../localAI/speech/protectedTokens')
    const p = protect('Hi {{firstName}}, visit https://a.example today.', { style: 'names' })
    expect(p.text).toMatch(/Zorvax/)
    const r = restore('嗨zorvax,请访问Qelmira今天。', p)
    expect(r.ok).toBe(true)
    expect(r.text).toContain('{{firstName}}')
    expect(r.text).toContain('https://a.example')
    expect(restore('嗨,请访问今天。', p).ok).toBe(false)
  })
})
