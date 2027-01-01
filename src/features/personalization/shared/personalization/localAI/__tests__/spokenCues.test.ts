import { describe, expect, it } from 'vitest'
import { correctSpokenCue, itemPatchesFor, normalizeSpokenCues, planSpokenCues, type SpokenCue } from '../speech/spokenCues'
import { defaultShape } from '../../preview/shapes'
import { defaultVideoLayer } from '../../preview/videoLayers'
import type { PreviewLayer } from '../../preview/types'
import type { SpeechTrackInfo } from '../../preview/audioMix'

const layer = (id: string, kind: string, extra: Partial<PreviewLayer> = {}) => ({ id, kind, visible: true, x: 0, y: 0, scale: 1, animation: 'fade', animationDelay: 12, startFrame: 0, opacity: 1, ...extra }) as PreviewLayer
const info = (over: Partial<SpeechTrackInfo> = {}): SpeechTrackInfo => ({
  language: 'en', script: '', source: 'native', verified: true, confidence: 0.95,
  words: [{ word: 'Today', startSec: 0.2, endSec: 0.5 }, { word: 'only', startSec: 0.5, endSec: 0.8 }, { word: '$49.99', startSec: 1.4, endSec: 2 }, { word: 'See', startSec: 2.5, endSec: 2.7 }, { word: 'our', startSec: 2.7, endSec: 2.9 }, { word: 'demo', startSec: 2.9, endSec: 3.3 }],
  ...over,
} as SpeechTrackInfo)
const shape = defaultShape('rect', 'shape:1', { animationDelay: 9 })
const clip = defaultVideoLayer('video:1', 'Demo', '/x.mp4')
const base = { layers: [layer('offer', 'offer'), layer('tagline', 'tagline')], items: { shapes: [shape], videoLayers: [clip], width: 1080, height: 1080 } as never, info: info(), trackStartSec: 1, fps: 30 }

describe('Show when spoken cues (VIS-008, 009, 013-016, 018, 021)', () => {
  it('starts a price layer at the spoken price, with the entrance delay cleared, and reports the offset', () => {
    const p = planSpokenCues([{ id: 'c1', kind: 'price', targetId: 'offer', phrase: '$49.99', text: '$49.99' }], base)
    expect(p.rows[0]).toMatchObject({ id: 'c1', wordStartSec: 2.4, startFrame: 70, startSec: 2.333 })
    expect(p.rows[0].deltaMs).toBe(-67)
    expect(p.layerPatches[0].patch).toMatchObject({ visible: true, startFrame: 70, animationDelay: 0, text: '$49.99' })
  })
  it('gives a lower third its entrance and a transition its wipe', () => {
    const p = planSpokenCues([{ id: 'l', kind: 'lowerThird', targetId: 'tagline', phrase: 'Today only' }, { id: 't', kind: 'transition', targetId: 'shape:1', phrase: 'See our' }], base)
    expect(p.layerPatches[0].patch.animation).toBe('lower-third')
    const patch = itemPatchesFor(p, base.items) as { shapes: Array<{ animation: string; startFrame: number }> }
    expect(patch.shapes[0]).toMatchObject({ animation: 'wipe', startFrame: 103 })
  })
  it('puts a product demonstration clip at its words, and refuses a clip for a motion graphic', () => {
    const p = planSpokenCues([{ id: 'd', kind: 'productDemo', targetId: 'video:1', phrase: 'our demo' }, { id: 'm', kind: 'motionGraphic', targetId: 'video:1', phrase: 'Today' }], base)
    expect(p.rows.map((r) => r.id)).toEqual(['d'])
    expect(p.missing[0]).toMatchObject({ id: 'm' })
    expect((itemPatchesFor(p, base.items) as { videoLayers: Array<{ startFrame: number }> }).videoLayers[0].startFrame).toBe(109)
  })
  it('applies the person\'s correction in milliseconds', () => {
    const cues: SpokenCue[] = correctSpokenCue([{ id: 'c1', kind: 'price', targetId: 'offer', phrase: '$49.99' }], 'c1', 500)
    expect(cues[0].offsetMs).toBe(500)
    expect(planSpokenCues(cues, base).rows[0]).toMatchObject({ startFrame: 85, offsetMs: 500 })
    expect(correctSpokenCue(cues, 'c1', 0)[0].offsetMs).toBeUndefined()
  })
  it('never places a cue on estimated timing, on unheard words or on a missing target', () => {
    expect(planSpokenCues([{ id: 'c', kind: 'price', targetId: 'offer', phrase: 'Today' }], { ...base, info: info({ source: 'estimated', verified: false }) }).skipped).toMatch(/estimated/)
    const p = planSpokenCues([{ id: 'a', kind: 'price', targetId: 'offer', phrase: 'never said' }, { id: 'b', kind: 'price', targetId: 'nope', phrase: 'Today' }], base)
    expect(p.rows).toEqual([]); expect(p.missing).toHaveLength(2)
  })
  it('keeps only valid cues when a project is read back', () => {
    const out = normalizeSpokenCues([{ id: 'a', kind: 'price', targetId: 'offer', phrase: 'x', offsetMs: 99999 }, { id: 'a', kind: 'price', targetId: 'o', phrase: 'dup' }, { id: 'b', kind: 'bogus', targetId: 'o', phrase: 'y' }, 'junk'])
    expect(out).toEqual([{ id: 'a', kind: 'price', targetId: 'offer', phrase: 'x', offsetMs: 5000 }])
    expect(normalizeSpokenCues(undefined)).toBeUndefined()
  })
})
