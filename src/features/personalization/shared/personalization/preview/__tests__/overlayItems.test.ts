import { describe, expect, it } from 'vitest'
import { defaultShape, normalizeShapes } from '../shapes'
import { defaultLottieClip, normalizeLottieClips } from '../lottie'
import {
  canMoveOverlayItem, findOverlayItem, itemRect, listOverlayItems, moveOverlayItem, patchOverlayItem, removeOverlayItem, resizeOverlayItem, itemHandles,
} from '../overlayItems'

const anim = { v: '5.7.0', fr: 30, ip: 0, op: 30, w: 100, h: 50, layers: [{ ty: 4, ind: 1, ip: 0, op: 30, st: 0, ks: {}, shapes: [] }] }
const base = () => ({
  width: 1920, height: 1080,
  shapes: [defaultShape('rect', 'shape-rect-1', { x: 0.5, y: 0.5, width: 0.3, height: 0.1 }), defaultShape('star', 'shape-star-1', { x: 0.2, y: 0.2, width: 0.1, height: 0.1 })],
  lotties: [defaultLottieClip('lottie-1', 'Spark', anim as never, { width: 0.2 })],
})

describe('overlay items', () => {
  it('lists shapes and lotties back to front', () => {
    const s = base()
    s.shapes[0] = { ...s.shapes[0], front: true }
    expect(listOverlayItems(s).map((i) => i.id)).toEqual(['shape-star-1', 'lottie-1', 'shape-rect-1'])
  })

  it('sizes boxes like the renderer (shape width/height are fractions of the frame width, Lottie keeps its ratio)', () => {
    const s = base()
    const rect = findOverlayItem(s, 'shape-rect-1')!
    expect([rect.w, rect.h]).toEqual([576, 192])
    const lot = findOverlayItem(s, 'lottie-1')!
    expect([lot.w, lot.h]).toEqual([384, 192])
    const r = itemRect({ ...rect, rotation: 90 }, 1920, 1080)
    expect(Math.round(r.width)).toBe(192)
    expect(Math.round(r.height)).toBe(576)
  })

  it('lock refuses geometry edits but still allows hide, timing and unlocking', () => {
    const s = base()
    const locked = { ...s, shapes: s.shapes.map((x) => (x.id === 'shape-rect-1' ? { ...x, locked: true } : x)) }
    expect(patchOverlayItem(locked, 'shape-rect-1', { x: 0.9, width: 0.5 })).toBeNull()
    const hide = patchOverlayItem(locked, 'shape-rect-1', { x: 0.9, visible: false })!
    expect(hide.shapes!.find((x) => x.id === 'shape-rect-1')).toMatchObject({ x: 0.5, visible: false, locked: true })
    const unlock = patchOverlayItem(locked, 'shape-rect-1', { locked: false, x: 0.9 })!
    const u = unlock.shapes!.find((x) => x.id === 'shape-rect-1')!
    expect(u.locked).toBeUndefined()
    expect(u.x).toBe(0.9)
  })

  it('edits timing and keyframes and keeps them through normalize (saved projects round-trip)', () => {
    const s = base()
    const p = patchOverlayItem(s, 'lottie-1', { startFrame: 30, endFrame: 20, keyframes: [{ frame: 0, dx: 0, easing: 'linear' }, { frame: 30, dx: 0.2, easing: 'linear' }] })!
    const c = p.lotties![0]
    expect(c.startFrame).toBe(30)
    expect(c.endFrame).toBe(30)
    const round = normalizeLottieClips(JSON.parse(JSON.stringify(p.lotties)))![0]
    expect(round.keyframes).toHaveLength(2)
    const sp = patchOverlayItem(s, 'shape-star-1', { keyframes: [{ frame: 0, opacity: 0, easing: 'linear' }], locked: true })!
    const rs = normalizeShapes(JSON.parse(JSON.stringify(sp.shapes)))!.find((x) => x.id === 'shape-star-1')!
    expect(rs.keyframes).toHaveLength(1)
    expect(rs.locked).toBe(true)
    // a project saved before this change has neither field
    expect(normalizeShapes([{ id: 'a', kind: 'rect' }])![0]).not.toHaveProperty('locked')
  })

  it('removes an item and clears the store when it was the last one', () => {
    const s = base()
    expect(removeOverlayItem(s, 'lottie-1')).toEqual({ lotties: undefined })
    expect(removeOverlayItem(s, 'shape-rect-1')!.shapes!.map((x) => x.id)).toEqual(['shape-star-1'])
    expect(removeOverlayItem(s, 'nope')).toBeNull()
  })

  it('reorders inside a store and flips between behind and above the text at the ends', () => {
    const s = base()
    expect(canMoveOverlayItem(s, 'shape-rect-1', 'backward')).toBe(false)
    expect(moveOverlayItem(s, 'shape-rect-1', 'forward')!.shapes!.map((x) => x.id)).toEqual(['shape-star-1', 'shape-rect-1'])
    const up = moveOverlayItem(s, 'shape-star-1', 'forward')!
    expect(up.shapes!.find((x) => x.id === 'shape-star-1')!.front).toBe(true)
    const back = moveOverlayItem({ ...s, shapes: up.shapes }, 'shape-star-1', 'back')!
    expect(back.shapes![0].id).toBe('shape-star-1')
    expect(back.shapes![0].front).toBeUndefined()
    expect(moveOverlayItem(s, 'shape-rect-1', 'backward')).toBeNull()
  })

  it('resizes free shapes per side and keeps the opposite corner fixed', () => {
    const s = base()
    const it = findOverlayItem(s, 'shape-rect-1')!
    // drag the right edge 96px to the right: only the width changes, the left edge stays at 672
    const p = resizeOverlayItem(it, 'e', { x: 960 + 288 + 96, y: 540 }, 1920, 1080)
    expect(p.width).toBeCloseTo((576 + 96) / 1920, 3)
    expect(p.height).toBeCloseTo(0.1, 4)
    expect(p.x! * 1920 - (p.width! * 1920) / 2).toBeCloseTo(672, 0)
    // corner drag changes both sides; shift keeps the proportions
    const free = resizeOverlayItem(it, 'se', { x: 960 + 288 + 100, y: 540 + 96 + 10 }, 1920, 1080)
    expect(free.width).toBeGreaterThan(0.3)
    expect(free.height! / free.width!).not.toBeCloseTo(0.1 / 0.3, 2)
    const keep = resizeOverlayItem(it, 'se', { x: 960 + 288 + 100, y: 540 + 96 + 10 }, 1920, 1080, true)
    expect(keep.height! / keep.width!).toBeCloseTo(0.1 / 0.3, 2)
  })

  it('scales circles, counters and Lotties together and only lengthens lines', () => {
    const s = { ...base(), shapes: [defaultShape('circle', 'shape-circle-1', { width: 0.2, height: 0.2 }), defaultShape('counter', 'shape-counter-1'), defaultShape('line', 'shape-line-1')], }
    const c = findOverlayItem(s, 'shape-circle-1')!
    const p = resizeOverlayItem(c, 'se', { x: 960 + 192 + 50, y: 540 + 192 + 10 }, 1920, 1080)
    expect(p.height).toBe(p.width)
    const k = findOverlayItem(s, 'shape-counter-1')!
    const kp = resizeOverlayItem(k, 'se', { x: k.x * 1920 + k.w, y: k.y * 1080 + k.h }, 1920, 1080)
    expect(kp.fontSize).toBeGreaterThan(0.08)
    const line = findOverlayItem(s, 'shape-line-1')!
    expect(itemHandles(line)).toEqual(['w', 'e'])
    expect(resizeOverlayItem(line, 'e', { x: 960 + 400, y: 540 }, 1920, 1080).height).toBeUndefined()
  })
})
