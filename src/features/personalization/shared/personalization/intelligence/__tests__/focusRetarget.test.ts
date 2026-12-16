import { describe, expect, it } from 'vitest'
import { anchorForCenter, focusAt, normalizeFocusTrack, retargetFocusTrack, type FocusPoint } from '../../preview/focusTrack'
import { buildTrack, chooseSamples, planFocusTrack, sourceRectToComposition, type FrameCandidates } from '../subjectTrack'
import { settingsForAspect } from '../../preview/exportFormats'
import { applyLayoutPreset, createDefaultPreviewSettings, normalizePreviewSettings } from '../../preview/presets'

const SRC = { w: 1920, h: 1080 }
const SHAPES: Record<string, { w: number; h: number }> = { '9:16': { w: 1080, h: 1920 }, '1:1': { w: 1080, h: 1080 }, '4:5': { w: 1080, h: 1350 }, '16:9': { w: 1920, h: 1080 } }

/** A person walking from x=25% to x=75% of the footage. */
const walker = () => {
  const frames: FrameCandidates[] = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.5 + 0.25, rects: [{ rect: { x: 0.25 + (i / 19) * 0.5 - 0.07, y: 0.2, w: 0.14, h: 0.6 }, score: 0.9 }] }))
  return buildTrack(chooseSamples(frames), 10, SRC, { smoothing: 0 })!
}

describe('a follow-the-subject crop that survives a change of video shape', () => {
  it('records the subject centre with every anchor, and keeps it through saving', () => {
    const plan = planFocusTrack(walker(), SHAPES['9:16']!, 30, 300)
    expect(plan.every((p) => typeof p.sx === 'number' && typeof p.sy === 'number')).toBe(true)
    expect(plan[0]!.sx!).toBeLessThan(plan.at(-1)!.sx!)
    const back = normalizeFocusTrack(JSON.parse(JSON.stringify(plan)))!
    expect(back[0]!.sx).toBe(plan[0]!.sx)
    expect(normalizeFocusTrack([{ frame: 0, x: 0.5, y: 0.5, sx: 'a', sy: 2 }])![0]).toEqual({ frame: 0, x: 0.5, y: 0.5 })   // half-valid centre is dropped, not guessed
  })

  it('re-plans the anchors for each shape so the subject stays at the centre of every crop', () => {
    const settings = { videoFocusTrack: planFocusTrack(walker(), SHAPES['9:16']!, 30, 300), videoFocusSrc: SRC }
    for (const [name, comp] of Object.entries(SHAPES)) {
      const re = retargetFocusTrack(settings, comp)
      for (const p of re.videoFocusTrack!) {
        const placed = sourceRectToComposition({ x: p.sx! - 0.07, y: p.sy! - 0.3, w: 0.14, h: 0.6 }, SRC, comp, { x: p.x, y: p.y })
        const overflowX = SRC.w * Math.max(comp.w / SRC.w, comp.h / SRC.h) - comp.w
        // Centred whenever the crop can get there; when the subject is nearer the edge than half a crop, the anchor stops at the edge.
        if (overflowX > 1 && p.x > 0 && p.x < 1) expect(Math.abs(placed.x + placed.w / 2 - 0.5), `${name} frame ${p.frame}`).toBeLessThan(0.02)
        else if (overflowX > 1) expect(p.x === 0 ? placed.x + placed.w / 2 <= 0.5 + 0.02 : placed.x + placed.w / 2 >= 0.5 - 0.02, `${name} frame ${p.frame} at the edge`).toBe(true)
        else expect(p.x).toBe(0.5)   // 16:9 footage into a 16:9 frame: nothing to crop, so no anchor to move
      }
    }
  })

  it('the 9:16 anchors are NOT what a 1:1 export needs (the bug this prevents)', () => {
    const t = planFocusTrack(walker(), SHAPES['9:16']!, 30, 300)
    const square = retargetFocusTrack({ videoFocusTrack: t, videoFocusSrc: SRC }, SHAPES['1:1']!).videoFocusTrack!
    const diffs = t.map((p, i) => Math.abs(p.x - square[i]!.x))
    expect(Math.max(...diffs)).toBeGreaterThan(0.1)
  })

  it('exports every extra shape with its own anchors, and the original is untouched', () => {
    const base = { ...applyLayoutPreset(createDefaultPreviewSettings(), 'business-introduction'), aspectRatio: '9:16' as const, width: 1080, height: 1920 }
    const s = { ...base, videoFocusTrack: planFocusTrack(walker(), SHAPES['9:16']!, 30, 300), videoFocusSrc: SRC }
    const sq = settingsForAspect(s, '1:1')
    expect(sq.aspectRatio).toBe('1:1')
    expect(sq.videoFocusTrack!.map((p) => p.x)).not.toEqual(s.videoFocusTrack.map((p) => p.x))
    expect(focusAt(sq, 0)!.x).toBeCloseTo(anchorForCenter(s.videoFocusTrack[0]!.sx!, s.videoFocusTrack[0]!.sy!, SRC, SHAPES['1:1']!).x, 2)
    expect(s.videoFocusTrack[0]!.x).toBe(planFocusTrack(walker(), SHAPES['9:16']!, 30, 300)[0]!.x)
    expect(settingsForAspect(s, '9:16')).toBe(s)   // same shape: nothing to redo
  })

  it('drops a track it cannot re-plan (an older project) instead of reusing wrong anchors', () => {
    const old: { videoFocusTrack: FocusPoint[]; videoFocusSrc?: { w: number; h: number } } = { videoFocusTrack: [{ frame: 0, x: 0.2, y: 0.5 }, { frame: 90, x: 0.8, y: 0.5 }] }
    expect('videoFocusTrack' in retargetFocusTrack(old, SHAPES['1:1']!)).toBe(false)
    expect('videoFocusTrack' in retargetFocusTrack({ ...old, videoFocusSrc: SRC }, SHAPES['1:1']!)).toBe(false)   // no centres recorded
    const noTrack = { videoFocusSrc: SRC }
    expect(retargetFocusTrack(noTrack, SHAPES['1:1']!)).toBe(noTrack)
  })

  it('keeps the footage size when a project is saved and reopened, and ignores a bad one', () => {
    const t = planFocusTrack(walker(), SHAPES['9:16']!, 30, 300)
    const ok = normalizePreviewSettings({ videoFocusTrack: t, videoFocusSrc: SRC } as never)
    expect(ok.videoFocusSrc).toEqual(SRC)
    expect(normalizePreviewSettings({ videoFocusTrack: t, videoFocusSrc: { w: -1, h: 'x' } } as never).videoFocusSrc).toBeUndefined()
    expect(normalizePreviewSettings({ videoFocusSrc: SRC } as never).videoFocusSrc).toBeUndefined()   // no track, nothing to remember
  })
})
