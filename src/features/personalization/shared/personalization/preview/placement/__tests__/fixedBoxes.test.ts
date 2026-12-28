import { describe, expect, it } from 'vitest'
import { applyLayoutPreset, createDefaultPreviewSettings } from '../../presets'
import { buildPlacementInput, collidingLayerIds, evaluateLayoutQuality, recommendPlacement, reflowCollisions, boxOf } from '..'
import { defaultShape } from '../../shapes'
import { defaultLottieClip } from '../../lottie'
import type { PersonalizationPreviewSettings, PreviewInputProps } from '../../types'

const BRAND: PreviewInputProps['brand'] = { businessName: 'Acme Plumbing', headline: 'Fast repairs', offer: '20% off', cta: 'Call now', phone: '', website: '', logoUrl: '', productUrl: '', serviceUrl: '' }
const settings = (): PersonalizationPreviewSettings => applyLayoutPreset({ ...createDefaultPreviewSettings(), aspectRatio: '16:9', width: 1920, height: 1080, showEndCard: false }, 'business-introduction')
const build = (s: PersonalizationPreviewSettings) => buildPlacementInput({ settings: s, brand: BRAND, zones: [], samples: [] })
const headlineBox = (s: PersonalizationPreviewSettings) => { const i = build(s); const l = i.layers.find((x) => x.layer.id === 'headline')!; return boxOf(l.layer, l.text, l.layer.x, l.layer.y, 1920, 1080, undefined, s.brandFonts) }
const norm = (b: { left: number; top: number; width: number; height: number }) => ({ x: (b.left + b.width / 2) / 1920, y: (b.top + b.height / 2) / 1080, width: b.width / 1920, height: b.height / 1080 })

describe('shapes and Lottie clips in placement and quality checks', () => {
  it('builds fixed boxes only from visible items, with their time window', () => {
    const s = { ...settings(), shapes: [defaultShape('star', 'shape-star-1', { startFrame: 30, endFrame: 90 }), defaultShape('rect', 'shape-rect-1', { visible: false })] }
    const i = build(s)
    expect(i.fixedBoxes).toHaveLength(1)
    expect(i.fixedBoxes![0]).toMatchObject({ id: 'shape-star-1', kind: 'shape', tStart: 1, tEnd: 3 })
    expect(build(settings()).fixedBoxes).toBeUndefined()
  })

  it('reports a shape that sits on the headline, with the layer to move, and clears when it moves away', () => {
    const base = settings()
    const hb = norm(headlineBox(base))
    const onHeadline = { ...base, shapes: [defaultShape('star', 'shape-star-1', { x: hb.x, y: hb.y, width: 0.15, height: 0.15, front: true })] }
    expect(collidingLayerIds(build(onHeadline)).has('headline')).toBe(true)
    const q = evaluateLayoutQuality(build(onHeadline))
    const issue = q.issues.find((i) => i.code === 'overlay-collision' && i.message.includes('shape') && i.layerId === 'headline')
    expect(issue?.fixable).toBe(true)
    const away = { ...onHeadline, shapes: [{ ...onHeadline.shapes![0], x: 0.05, y: 0.95, width: 0.04, height: 0.04 }] }
    expect(collidingLayerIds(build(away)).has('headline')).toBe(false)
    expect(evaluateLayoutQuality(build(away)).issues.some((i) => i.message.includes('shape'))).toBe(false)
  })

  it('does not call a backing panel behind the text a collision, but does when it is in front or only partly overlaps', () => {
    const base = settings()
    const hb = norm(headlineBox(base))
    const panel = defaultShape('rounded-rect', 'shape-rounded-rect-1', { x: hb.x, y: hb.y, width: hb.width + 0.06, height: hb.height + 0.04 })
    expect(collidingLayerIds(build({ ...base, shapes: [panel] })).has('headline')).toBe(false)
    expect(collidingLayerIds(build({ ...base, shapes: [{ ...panel, front: true }] })).has('headline')).toBe(true)
    const partial = { ...panel, x: hb.x + hb.width / 2, width: hb.width * 0.6 }
    expect(collidingLayerIds(build({ ...base, shapes: [partial] })).has('headline')).toBe(true)
  })

  it('is time-aware: an item that is gone before the text appears does not collide', () => {
    const base = settings()
    const hb = norm(headlineBox(base))
    const head = base.layers.find((l) => l.id === 'headline')!
    const s = { ...base, layers: base.layers.map((l) => (l.id === 'headline' ? { ...l, startFrame: 120 } : l)), shapes: [defaultShape('star', 'shape-star-1', { x: hb.x, y: hb.y, width: 0.2, height: 0.2, front: true, startFrame: 0, endFrame: 60 })] }
    expect(head).toBeTruthy()
    expect(collidingLayerIds(build(s)).has('headline')).toBe(false)
  })

  it('reflow and recommendation move the text off a shape, never the shape (locked or not)', () => {
    const base = settings()
    const hb = norm(headlineBox(base))
    const star = defaultShape('star', 'shape-star-1', { x: hb.x, y: hb.y, width: 0.16, height: 0.16, front: true, locked: true })
    const s = { ...base, shapes: [star] }
    const r = recommendPlacement(build(s))
    expect(r.proposals.some((p) => p.layerId === 'shape-star-1')).toBe(false)
    const moves = reflowCollisions(build(s))
    const m = moves.find((p) => p.layerId === 'headline')
    expect(m?.moved).toBe(true)
    const after = { ...s, layers: s.layers.map((l) => (l.id === 'headline' ? { ...l, x: m!.x, y: m!.y, scale: m!.scale } : l)) }
    expect(collidingLayerIds(build(after)).has('headline')).toBe(false)
  })

  it('counts Lottie clips too', () => {
    const base = settings()
    const hb = norm(headlineBox(base))
    const anim = { v: '5.7.0', fr: 30, ip: 0, op: 30, w: 100, h: 100, layers: [{ ty: 4 }] }
    const s = { ...base, lotties: [defaultLottieClip('lottie-1', 'Confetti', anim as never, { x: hb.x, y: hb.y, width: 0.3 })] }
    const q = evaluateLayoutQuality(build(s))
    expect(q.issues.some((i) => i.code === 'overlay-collision' && i.message.includes('animation'))).toBe(true)
  })
})
