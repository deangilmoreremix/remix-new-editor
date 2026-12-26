import { afterEach, describe, expect, it, vi } from 'vitest'
import { collisionKey, designCollisionIssues, findDesignCollisions, measureStageItems, type MeasuredItem } from '../designCollision'
import { correctionFor, issueHelp } from '../layoutQa'
import { fixForIssue } from '../a11y'
import { createDefaultPreviewSettings } from '../../presets'

const R = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h })
let id = 0
const item = (kind: MeasuredItem['kind'], owner: string, text: string, rect: ReturnType<typeof R>): MeasuredItem => ({ kind, owner, nodeId: id++, text, rects: [rect] })

describe('findDesignCollisions', () => {
  it('finds two texts of one design drawn over each other', () => {
    const c = findDesignCollisions([item('design-text', 'lower-third', 'Acme Plumbing', R(100, 100, 400, 60)), item('design-text', 'lower-third', 'Fast repairs', R(120, 110, 300, 60))])
    expect(c).toHaveLength(1)
    expect(c[0].designId).toBe('lower-third')
    expect(c[0].ratio).toBeGreaterThan(0.5)
  })
  it('finds design text under the customer\'s own headline, and under an ordinary picture such as the logo', () => {
    expect(findDesignCollisions([item('design-text', 'd', 'Sale', R(0, 0, 300, 80)), item('overlay-text', '', 'Fast roofing', R(50, 20, 300, 80))])).toHaveLength(1)
    expect(findDesignCollisions([item('design-text', 'd', 'Sale', R(0, 0, 300, 80)), item('picture', '', 'logo', R(10, 10, 100, 60))])).toHaveLength(1)
  })
  it('ignores lines that only touch (leading), separate texts, ordinary layers with each other and the design\'s own pictures', () => {
    expect(findDesignCollisions([item('design-text', 'd', 'A', R(0, 0, 300, 60)), item('design-text', 'd', 'B', R(0, 58, 300, 60))])).toEqual([])
    expect(findDesignCollisions([item('design-text', 'd', 'A', R(0, 0, 300, 60)), item('design-text', 'd', 'B', R(0, 200, 300, 60))])).toEqual([])
    expect(findDesignCollisions([item('overlay-text', '', 'A', R(0, 0, 300, 60)), item('overlay-text', '', 'B', R(0, 10, 300, 60))])).toEqual([])
    expect(findDesignCollisions([item('design-text', 'd', 'A', R(0, 0, 300, 60)), item('picture', 'd', '', R(0, 0, 300, 60))])).toEqual([])
  })
  it('does not flag a design\'s own echo copies (glitch / brush) or per-letter spans, but still flags those under the customer\'s text', () => {
    expect(findDesignCollisions([item('design-text', 'g', 'Fast roofing', R(0, 0, 300, 60)), item('design-text', 'g', 'FAST ROOFING', R(2, 1, 300, 60))])).toEqual([])
    expect(findDesignCollisions([item('design-text', 'g', 'o', R(0, 0, 40, 60)), item('design-text', 'g', 'f', R(10, 0, 40, 60))])).toEqual([])
    expect(findDesignCollisions([item('design-text', 'g', 'o', R(0, 0, 40, 60)), item('overlay-text', '', 'Fast', R(10, 0, 100, 60))])).toHaveLength(1)
  })
  it('one text node wrapping onto several lines never collides with itself', () => {
    const wrapped: MeasuredItem = { kind: 'design-text', owner: 'd', nodeId: 99, text: 'long copy', rects: [R(0, 0, 300, 60), R(0, 20, 300, 60)] }
    expect(findDesignCollisions([wrapped])).toEqual([])
  })
})

describe('designCollisionIssues', () => {
  it('reports a design-collision with a suggested fix, ties the customer layer, never claims it can be fixed automatically', () => {
    const c = findDesignCollisions([item('design-text', 'lt', 'Sale', R(0, 0, 300, 80)), item('overlay-text', '', 'Fast roofing', R(50, 20, 300, 80))])
    const issues = designCollisionIssues(c, { designName: () => 'Lower third', layerIdForText: (t) => (t === 'Fast roofing' ? 'headline-1' : undefined) })
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code: 'design-collision', severity: 'adjust', fixable: false, layerId: 'headline-1' })
    expect(issues[0].message).toContain('Lower third')
    expect(issueHelp('design-collision').fix).toMatch(/Nothing inside a design is changed/)
    // no automatic correction exists for it, from either correction source
    expect(correctionFor(issues[0], { layers: [], samples: [], zones: [], width: 1920, height: 1080, fps: 30, durationInFrames: 150, textColor: '#fff' })).toBeNull()
    expect(fixForIssue(issues[0], { ...createDefaultPreviewSettings(), layers: [{ ...createDefaultPreviewSettings().layers[0], id: 'headline-1' }] })).toBeNull()
  })
  it('the same pair seen twice is one issue', () => {
    const a = item('design-text', 'lt', 'Sale', R(0, 0, 300, 80))
    const b = item('overlay-text', '', 'Fast', R(50, 20, 300, 80))
    const c1 = findDesignCollisions([a, b])
    expect(collisionKey(c1[0])).toBe(collisionKey(findDesignCollisions([a, b])[0]))
    expect(designCollisionIssues([...c1, ...findDesignCollisions([a, b])])).toHaveLength(1)
  })
})

describe('measureStageItems (DOM)', () => {
  afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = '' })
  it('attributes text to the design that drew it, scales to composition pixels and skips faded text and handles', () => {
    document.body.innerHTML = `<div id="stage"><div data-remotion-design-id="lt"><span id="a">Acme</span><span id="b" style="opacity:0.1">Hidden</span></div><span id="c">Headline</span><div aria-label="Move Headline"><span>handle</span></div></div>`
    const stage = document.getElementById('stage') as HTMLElement
    stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 960, height: 540, right: 960, bottom: 540, x: 0, y: 0, toJSON() {} }) as DOMRect
    const rectFor: Record<string, ReturnType<typeof R>> = { Acme: R(10, 10, 100, 20), Hidden: R(0, 0, 50, 20), Headline: R(40, 15, 100, 20), handle: R(0, 0, 30, 30) }
    vi.spyOn(document, 'createRange').mockImplementation(() => {
      let node: Node | null = null
      return { selectNodeContents: (n: Node) => { node = n }, getClientRects: () => { const r = rectFor[(node?.textContent ?? '').trim()]; return r ? [{ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.right - r.left, height: r.bottom - r.top }] : [] } } as unknown as Range
    })
    const items = measureStageItems(stage, 1920, 1080)
    expect(items.map((i) => [i.kind, i.owner, i.text])).toEqual([['design-text', 'lt', 'Acme'], ['overlay-text', '', 'Headline']])
    expect(items[0].rects[0]).toMatchObject({ left: 20, top: 20, right: 220, bottom: 60 }) // x2: 1920 / 960
    expect(findDesignCollisions(items)).toHaveLength(1)
  })

  it('does not measure text hidden beneath the opaque end card, nor the card\'s own pieces; a card still fading in hides nothing', () => {
    const build = (cardOpacity: string) => {
      document.body.innerHTML = `<div id="stage"><div data-remotion-design-id="lt"><span>Offer</span></div><div data-pz-end-card style="opacity:${cardOpacity}"><span>Call us</span></div></div>`
      const stage = document.getElementById('stage') as HTMLElement
      stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 960, height: 540, right: 960, bottom: 540, x: 0, y: 0, toJSON() {} }) as DOMRect
      const rectFor: Record<string, ReturnType<typeof R>> = { Offer: R(10, 10, 100, 20), 'Call us': R(10, 10, 100, 20) }
      vi.spyOn(document, 'createRange').mockImplementation(() => {
        let node: Node | null = null
        return { selectNodeContents: (n: Node) => { node = n }, getClientRects: () => { const r = rectFor[(node?.textContent ?? '').trim()]; return r ? [{ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.right - r.left, height: r.bottom - r.top }] : [] } } as unknown as Range
      })
      return measureStageItems(stage, 1920, 1080)
    }
    expect(build('1')).toEqual([]) // opaque card: the design's text beneath is not visible, the card's pieces are no ghost
    vi.restoreAllMocks()
    expect(build('0.5').map((i) => i.text)).toEqual(['Offer', 'Call us']) // cross-dissolve: beneath still shows at 50%, and the card's piece at 50%
    vi.restoreAllMocks()
    expect(build('0.6').map((i) => i.text)).toEqual(['Offer', 'Call us'])
    vi.restoreAllMocks()
    const at07 = build('0.7')
    expect(at07.map((i) => [i.text, Math.round((i.visibility ?? 0) * 100), Boolean(i.endCard)])).toEqual([['Offer', 30, false], ['Call us', 70, true]]) // beneath at 30%: measured only for the joint rule
    vi.restoreAllMocks()
    expect(build('0.85').map((i) => i.text)).toEqual(['Call us']) // beneath is down to 15%: gone
    // the ordinary pairs still need MIN_VISIBLE; a design's own text under a fading card piece IS judged (both 50% seen), the design's text cannot be moved so it is corrected by delaying the logo
    vi.restoreAllMocks()
    expect(findDesignCollisions(build('0.5'))).toHaveLength(1)
  })
})

describe('end card cross-dissolve correction (joint visibility)', () => {
  const rc = (l: number, t: number, r: number, b: number) => ({ left: l, top: t, right: r, bottom: b })
  const layerText = (vis: number): MeasuredItem => ({ kind: 'overlay-text', owner: '', nodeId: 1, text: 'Headline words', rects: [rc(100, 100, 500, 160)], visibility: vis })
  const cardPiece = (vis: number): MeasuredItem => ({ kind: 'overlay-text', owner: '', nodeId: 2, text: 'Call us today', rects: [rc(120, 110, 480, 170)], visibility: vis, endCard: true })
  it('counts a customer layer under a card piece once BOTH are at least JOINT_VISIBLE seen', () => {
    expect(findDesignCollisions([layerText(0.5), cardPiece(0.5)])).toHaveLength(1)
    expect(findDesignCollisions([layerText(0.31), cardPiece(0.31)])).toHaveLength(1)
    expect(findDesignCollisions([layerText(0.5), cardPiece(0.2)])).toEqual([]) // the card piece is still faint
    expect(findDesignCollisions([layerText(0.2), cardPiece(0.8)])).toEqual([]) // the layer is nearly covered
  })
  it('is not counted for a design\'s own picture, for two card pieces, or when the lines do not overlap', () => {
    expect(findDesignCollisions([{ ...layerText(0.5), kind: 'picture', owner: 'lt' }, cardPiece(0.5)])).toEqual([])
    expect(findDesignCollisions([{ ...cardPiece(0.5), nodeId: 3 }, cardPiece(0.5)])).toEqual([])
    expect(findDesignCollisions([layerText(0.5), { ...cardPiece(0.5), rects: [rc(100, 400, 500, 460)] }])).toEqual([])
  })
  it('ordinary pairs below MIN_VISIBLE are still ignored', () => {
    const a: MeasuredItem = { kind: 'design-text', owner: 'lt', nodeId: 1, text: 'Offer today', rects: [rc(0, 0, 200, 60)], visibility: 0.35 }
    const b: MeasuredItem = { kind: 'overlay-text', owner: '', nodeId: 2, text: 'Headline', rects: [rc(0, 0, 200, 60)], visibility: 1 }
    expect(findDesignCollisions([a, b])).toEqual([])
    expect(findDesignCollisions([{ ...a, visibility: 0.5 }, b])).toHaveLength(1)
  })
  it('the issue names the end card, carries the layer and its planned move', () => {
    const c = findDesignCollisions([layerText(0.5), cardPiece(0.5)])
    const move = { dx: 0, dy: -120 } as never
    const issues = designCollisionIssues(c, { layerIdForText: () => 'L1', planFor: () => move })
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code: 'design-collision', layerId: 'L1', fixable: false, move })
    expect(issues[0].message).toContain('end card fades in')
  })
})

describe('end card cross-dissolve', () => {
  it('the joint visibility of a beneath item and a card piece peaks at 0.394: below MIN_VISIBLE, above JOINT_VISIBLE, which is why the card pieces are measured against JOINT_VISIBLE', async () => {
    const { interpolate, Easing } = await import('remotion')
    const { itemEntrance } = await import('../../motion')
    const { MIN_VISIBLE } = await import('../designCollision')
    let peak = 0
    for (let f = 0; f <= 16; f++) {
      const fade = interpolate(f, [0, 15], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) })
      for (let i = 0; i < 4; i++) peak = Math.max(peak, Math.min(1 - fade, fade * itemEntrance(i, f, 30, 0).opacity))
    }
    const { JOINT_VISIBLE } = await import('../designCollision')
    expect(peak).toBeLessThan(MIN_VISIBLE)
    expect(peak).toBeGreaterThan(JOINT_VISIBLE)
    expect(peak).toBeGreaterThan(0.38) // the measured peak is 0.394 at the 4th frame
  })
})

describe('end card ghost over text a design draws', () => {
  const rc = (l: number, t: number, r: number, b: number) => ({ left: l, top: t, right: r, bottom: b })
  const designText = (vis: number): MeasuredItem => ({ kind: 'design-text', owner: 'lt', nodeId: 1, text: 'Fast, friendly repairs', rects: [rc(100, 100, 500, 160)], visibility: vis })
  const logo = (vis: number): MeasuredItem => ({ kind: 'picture', owner: '', nodeId: 2, text: '', rects: [rc(150, 90, 450, 190)], visibility: vis, endCard: true })
  it('is a collision once both are at least JOINT_VISIBLE seen', () => {
    expect(findDesignCollisions([designText(0.39), logo(0.47)])).toHaveLength(1)
    expect(findDesignCollisions([designText(0.2), logo(0.47)])).toEqual([])
    expect(findDesignCollisions([designText(0.39), { ...logo(0.47), rects: [rc(150, 400, 450, 500)] }])).toEqual([])
  })
  it('names the design, has no layer to move, and offers to hold the logo back when a delay is known', () => {
    const c = findDesignCollisions([designText(0.39), logo(0.47)])
    const withFix = designCollisionIssues(c, { designName: () => 'Lower third', logoDelay: 5 })
    expect(withFix).toHaveLength(1)
    expect(withFix[0].layerId).toBeUndefined()
    expect(withFix[0].move).toBeUndefined()
    expect(withFix[0].endCardFix).toEqual({ logoDelay: 5 })
    expect(withFix[0].message).toContain('Lower third')
    expect(withFix[0].message).toContain('5 frames later')
    const without = designCollisionIssues(c, { designName: () => 'Lower third', logoDelay: null })
    expect(without[0].endCardFix).toBeUndefined()
    expect(without[0].message).toContain('Choose another design')
  })
  it('a layer with no planned move also gets the logo delay; a layer with a move keeps its move', () => {
    const layer: MeasuredItem = { kind: 'overlay-text', owner: '', nodeId: 3, text: 'Headline', rects: [rc(100, 100, 500, 160)], visibility: 0.39 }
    const c = findDesignCollisions([layer, logo(0.47)])
    expect(designCollisionIssues(c, { layerIdForText: () => 'L1', planFor: () => null, logoDelay: 5 })[0].endCardFix).toEqual({ logoDelay: 5 })
    const move = { dx: 0, dy: -50 } as never
    const moved = designCollisionIssues(c, { layerIdForText: () => 'L1', planFor: () => move, logoDelay: 5 })[0]
    expect(moved.move).toBe(move)
    expect(moved.endCardFix).toBeUndefined()
  })
})
