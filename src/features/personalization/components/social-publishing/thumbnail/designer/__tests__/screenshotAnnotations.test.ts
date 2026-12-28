// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { createCanvas } from '@napi-rs/canvas'
import { addLayer, createProject, makeImageLayer, sanitizeProject, type DesignProject, type ImageLayer, type Layer, type ShapeLayer } from '../model'
import { renderProject } from '../render'
import { boundsOf, moveMany, scaleMany } from '../groupOps'
import { ANNOTATIONS, isMovingAnnotation, makeAnnotation, makeAnnotationLayers } from '../personalized/annotations'
import { DEVICES, FRAME_PREFIX, applyDeviceFrame, deviceGeometry, deviceOf, findScreenshot, removeDeviceFrame } from '../personalized/deviceFrames'
import { canScroll, hiddenHeight, pulsed, scrolled } from '../personalized/annotationMotion'
import { animationFrames, applicableEffects, compiledFromProject } from '../personalized'

const px = (ctx: any, x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data) as number[]
const isRed = (p: number[]) => p[0] > 200 && p[1] < 80 && p[2] < 80 && p[3] > 200
const band = (w: number, h: number, colours: string[]) => { const k = createCanvas(w, h), x = k.getContext('2d'); colours.forEach((c, i) => { x.fillStyle = c; x.fillRect(0, (h * i) / colours.length, w, h / colours.length + 1) }); return k }
const blank = (w = 800, h = 450, bg = '#ffffff') => ({ ...createProject(w, h), background: { ...createProject(w, h).background, mode: 'solid' as const, color: bg } })
const withShot = (p: DesignProject, nw = 1662, nh = 6000, box = { x: 100, y: 60, w: 600, h: 330 }): { p: DesignProject; shot: ImageLayer } => {
  const l = { ...makeImageLayer(p, 'shot', nw, nh, 'screenshot'), ...box, fit: 'cover' as const, focus: { x: 0.5, y: 0 } } as ImageLayer
  return { p: addLayer(p, l), shot: l }
}
const draw = (p: DesignProject, assets: Record<string, unknown> = {}) => { const c = createCanvas(p.width, p.height), ctx = c.getContext('2d'); renderProject(ctx as never, p, assets as never); return ctx }
const inside = (a: { x: number; y: number; w: number; h: number }, o: { x: number; y: number; w: number; h: number }, tol = 1) => a.x >= o.x - tol && a.y >= o.y - tol && a.x + a.w <= o.x + o.w + tol && a.y + a.h <= o.y + o.h + tol

describe('new annotation kinds', () => {
  it('offers curved and handwritten arrows, a highlighter and a numbered note', () => {
    const kinds = ANNOTATIONS.map((a) => a.kind)
    for (const k of ['curve', 'scribble', 'highlight', 'note'] as const) expect(kinds).toContain(k)
  })
  it('builds a curved arrow with a bend, a handwritten arrow, and a see-through highlighter', () => {
    const p = blank()
    const c = makeAnnotation(p, 'curve') as ShapeLayer
    expect(c.shape).toBe('curve'); expect(c.bend).toBe(0.45); expect(c.stroke).toBe('#ef4444'); expect(c.fill).toBe('rgba(0,0,0,0)')
    const s = makeAnnotation(p, 'scribble', { color: '#00aa00' }) as ShapeLayer
    expect(s.shape).toBe('scribble'); expect(s.stroke).toBe('#00aa00')
    const h = makeAnnotation(p, 'highlight') as ShapeLayer
    expect(h.fill).toMatch(/^rgba\(250,204,21,0\.4\)$/); expect(h.strokeWidth).toBe(0)
    expect((makeAnnotation(p, 'highlight', { color: '#0000ff' }) as ShapeLayer).fill).toBe('rgba(0,0,255,0.4)')
  })
  it('makes a numbered note: a numbered dot and its own editable text, grouped, numbered one after another', () => {
    let p = blank()
    const first = makeAnnotationLayers(p, 'note', { text: 'Slow to load' })
    expect(first).toHaveLength(2)
    const [dot, text] = first as [ShapeLayer, Extract<Layer, { kind: 'text' }>]
    expect(dot.label).toBe('1'); expect(text.text).toBe('Slow to load')
    expect(dot.groupId).toBeTruthy(); expect(dot.groupId).toBe(text.groupId)
    expect(text.x).toBeGreaterThan(dot.x + dot.w - 1)                            // the note sits beside its number
    expect(text.x + text.w).toBeLessThanOrEqual(p.width)
    for (const l of first) p = addLayer(p, l)
    expect((makeAnnotationLayers(p, 'note')[0] as ShapeLayer).label).toBe('2')
    expect(makeAnnotationLayers(p, 'box')).toHaveLength(1)
  })
  it('keeps bend, zoom and every new kind through save and reopen', () => {
    let p = blank()
    for (const a of ANNOTATIONS) for (const l of makeAnnotationLayers(p, a.kind)) p = addLayer(p, l)
    p = addLayer(p, { ...(makeAnnotation(p, 'curve') as ShapeLayer), bend: -0.6 })
    const { p: q } = withShot(p)
    const back = sanitizeProject(JSON.parse(JSON.stringify({ ...q, layers: q.layers.map((l) => (l.kind === 'image' ? { ...l, zoom: 2.5 } : l)) })))
    expect(back?.layers).toHaveLength(q.layers.length)
    expect((back?.layers.find((l) => l.kind === 'shape' && l.shape === 'curve' && (l as ShapeLayer).bend === -0.6)) ).toBeTruthy()
    expect((back?.layers.find((l) => l.kind === 'image') as ImageLayer).zoom).toBe(2.5)
  })
})

describe('drawing the new arrows', () => {
  const arrowAt = (shape: 'curve' | 'scribble', patch: Partial<ShapeLayer> = {}) => {
    let p = blank(400, 300)
    const l = { ...(makeAnnotation(p, shape) as ShapeLayer), x: 100, y: 100, w: 200, h: 100, rotation: 0, strokeWidth: 8, stroke: '#ff0000', ...patch }
    p = addLayer(p, l)
    return { ctx: draw(p), layer: l }
  }
  const redRows = (ctx: any, x: number) => { const ys: number[] = []; for (let y = 0; y < 300; y++) if (isRed(px(ctx, x, y))) ys.push(y); return ys }
  it('a curve bows up for a positive bend and down for a negative one', () => {
    const up = redRows(arrowAt('curve', { bend: 0.6 }).ctx, 200)
    const down = redRows(arrowAt('curve', { bend: -0.6 }).ctx, 200)
    expect(up.length).toBeGreaterThan(3); expect(down.length).toBeGreaterThan(3)
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
    expect(mean(up)).toBeLessThan(150); expect(mean(down)).toBeGreaterThan(150)        // the line's middle sits above / below the arrow's centre (y 150)
  })
  it('a curve with no bend is a straight line from one end to the other', () => {
    const ys = redRows(arrowAt('curve', { bend: 0 }).ctx, 200)
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(14)
  })
  it('a handwritten arrow draws, looks the same every time, and differs between layers', () => {
    const a = arrowAt('scribble', { id: 'one' }), b = arrowAt('scribble', { id: 'one' }), c = arrowAt('scribble', { id: 'two' })
    const data = (ctx: any) => Buffer.from(ctx.getImageData(0, 0, 400, 300).data).toString('base64')
    expect(data(a.ctx)).toBe(data(b.ctx))
    expect(data(a.ctx)).not.toBe(data(c.ctx))
    let any = 0
    for (let y = 0; y < 300; y++) for (let x = 0; x < 400; x += 3) if (isRed(px(a.ctx, x, y))) any++
    expect(any).toBeGreaterThan(40)
  })
  it('a handwritten arrow stays inside its own box (plus the line width)', () => {
    const { ctx } = arrowAt('scribble')
    for (let y = 0; y < 300; y += 2) for (let x = 0; x < 400; x += 2) if (isRed(px(ctx, x, y))) { expect(x).toBeGreaterThan(100 - 24); expect(x).toBeLessThan(300 + 24); expect(y).toBeGreaterThan(100 - 24); expect(y).toBeLessThan(200 + 24) }
  })
})

describe('screenshot zoom and crop', () => {
  const halves = () => { const k = createCanvas(200, 200), x = k.getContext('2d'); x.fillStyle = '#ff0000'; x.fillRect(0, 0, 100, 200); x.fillStyle = '#0000ff'; x.fillRect(100, 0, 100, 200); return k }
  const render = (patch: Partial<ImageLayer>) => {
    let p = blank(400, 300)
    p = addLayer(p, { ...makeImageLayer(p, 'img', 200, 200, 'photo'), x: 100, y: 50, w: 200, h: 200, fit: 'cover', ...patch } as ImageLayer)
    return draw(p, { img: halves() })
  }
  it('shows the whole picture at zoom 1, and only its left half at zoom 2 aimed left', () => {
    const one = render({ zoom: 1 })
    expect(px(one, 105, 150)[0]).toBeGreaterThan(200); expect(px(one, 295, 150)[2]).toBeGreaterThan(200)
    const two = render({ zoom: 2, focus: { x: 0, y: 0.5 } })
    expect(px(two, 105, 150)[0]).toBeGreaterThan(200); expect(px(two, 295, 150)[0]).toBeGreaterThan(200)   // both edges are the red half
    const right = render({ zoom: 2, focus: { x: 1, y: 0.5 } })
    expect(px(right, 105, 150)[2]).toBeGreaterThan(200); expect(px(right, 295, 150)[2]).toBeGreaterThan(200)
  })
  it('ignores zoom for a picture that is not cropped, clamps it to 1–4, and treats a bad value as 1', () => {
    const same = (a: any, b: any) => Buffer.from(a.getImageData(0, 0, 400, 300).data).equals(Buffer.from(b.getImageData(0, 0, 400, 300).data))
    expect(same(render({ fit: 'contain', zoom: 3 }), render({ fit: 'contain' }))).toBe(true)
    expect(same(render({ zoom: 0.2 }), render({ zoom: 1 }))).toBe(true)
    expect(same(render({ zoom: Number.NaN as number }), render({ zoom: 1 }))).toBe(true)
    expect(same(render({ zoom: 9, focus: { x: 0, y: 0.5 } }), render({ zoom: 4, focus: { x: 0, y: 0.5 } }))).toBe(true)
  })
})

describe('device frames', () => {
  const boxes = [{ x: 100, y: 60, w: 600, h: 330 }, { x: 200, y: 40, w: 300, h: 380 }, { x: 150, y: 100, w: 400, h: 400 }]
  it('fits every device inside the screenshot\'s box, with the screen inside the device', () => {
    for (const d of DEVICES) for (const box of boxes) {
      const g = deviceGeometry(d.kind, box)
      const total = d.kind === 'laptop' ? { x: g.outer.x - g.outer.w * 0.06, y: g.outer.y, w: g.outer.w * 1.12, h: g.outer.h + (g.base ?? 0) } : g.outer
      expect(inside(g.outer, box, 2)).toBe(true)
      expect(inside(g.screen, g.outer, 1)).toBe(true)
      expect(g.screen.w).toBeGreaterThan(20); expect(g.screen.h).toBeGreaterThan(20)
      expect(total.h).toBeLessThanOrEqual(box.h + 2)
    }
  })
  it('keeps the shapes right: a phone is upright, a tablet turns on its side in a wide box, browser and laptop screens are 16:10', () => {
    const phone = deviceGeometry('phone', boxes[0]).outer
    expect(phone.w / phone.h).toBeCloseTo(0.5, 2)
    expect(deviceGeometry('tablet', boxes[0]).outer.w).toBeGreaterThan(deviceGeometry('tablet', boxes[0]).outer.h)
    expect(deviceGeometry('tablet', boxes[1]).outer.h).toBeGreaterThan(deviceGeometry('tablet', boxes[1]).outer.w)
    for (const k of ['browser', 'laptop'] as const) { const s = deviceGeometry(k, boxes[0]).screen; expect(s.w / s.h).toBeGreaterThan(1.5); expect(s.w / s.h).toBeLessThan(1.7) }
  })
  it('frames the screenshot: the picture moves into the screen unchanged, the frame sits under it, and they are one group', () => {
    for (const d of DEVICES) {
      const { p, shot } = withShot(blank())
      const q = applyDeviceFrame(p, shot.id, d.kind, { domain: 'nairdental.com' })
      const framed = q.layers.find((l) => l.id === shot.id) as ImageLayer
      expect(framed.src).toBe(shot.src); expect(framed.naturalW).toBe(shot.naturalW); expect(framed.naturalH).toBe(shot.naturalH); expect(framed.role).toBe('screenshot')
      expect(framed.fit).toBe('cover'); expect(framed.focus).toEqual({ x: 0.5, y: 0 })
      expect(deviceOf(q, shot.id)).toBe(d.kind)
      const members = q.layers.filter((l) => l.groupId === framed.groupId)
      expect(members.length).toBeGreaterThan(2)
      const idx = q.layers.findIndex((l) => l.id === shot.id)
      for (const m of members.filter((l) => l.id !== shot.id)) { expect(m.name.startsWith(FRAME_PREFIX)).toBe(true); expect(q.layers.indexOf(m)).toBeLessThan(idx) }
      expect(inside(framed, { x: 0, y: 0, w: q.width, h: q.height })).toBe(true)
      expect(framed.w).toBeLessThan(shot.w + 1)
    }
  })
  it('puts the web address in a browser window only when there is one', () => {
    const { p, shot } = withShot(blank())
    const named = (q: DesignProject) => q.layers.filter((l) => l.name === `${FRAME_PREFIX}Address`)
    expect(named(applyDeviceFrame(p, shot.id, 'browser', { domain: 'nairdental.com' }))).toHaveLength(1)
    expect((named(applyDeviceFrame(p, shot.id, 'browser', { domain: 'nairdental.com' }))[0] as { text: string }).text).toBe('nairdental.com')
    expect(named(applyDeviceFrame(p, shot.id, 'browser'))).toHaveLength(0)
    expect(named(applyDeviceFrame(p, shot.id, 'laptop', { domain: 'nairdental.com' }))).toHaveLength(0)
  })
  it('switches device without leaving the old frame behind, and removing the frame gives the screenshot its box back', () => {
    const { p, shot } = withShot(blank())
    const a = applyDeviceFrame(p, shot.id, 'browser', { domain: 'x.com' })
    const b = applyDeviceFrame(a, shot.id, 'phone')
    expect(deviceOf(b, shot.id)).toBe('phone')
    expect(b.layers.filter((l) => l.name.startsWith(FRAME_PREFIX)).every((l) => !l.name.includes('Address') && !l.name.includes('Window'))).toBe(true)
    const none = removeDeviceFrame(b, shot.id)
    expect(none.layers.filter((l) => l.name.startsWith(FRAME_PREFIX))).toHaveLength(0)
    expect(none.layers).toHaveLength(p.layers.length)
    const back = none.layers.find((l) => l.id === shot.id) as ImageLayer
    expect(back.groupId).toBeUndefined(); expect(back.frame).toBeUndefined(); expect(deviceOf(none, shot.id)).toBeNull()
    expect(back.src).toBe(shot.src)
    expect({ x: back.x, y: back.y, w: back.w, h: back.h }).toEqual({ x: shot.x, y: shot.y, w: shot.w, h: shot.h })     // exactly the box it started in
  })
  it('does not shrink the picture when the device is switched again and again', () => {
    const { p, shot } = withShot(blank())
    let q = p
    for (const k of ['phone', 'browser', 'tablet', 'laptop', 'browser'] as const) q = applyDeviceFrame(q, shot.id, k, { domain: 'x.com' })
    const again = deviceGeometry('browser', { x: shot.x, y: shot.y, w: shot.w, h: shot.h }).screen
    const framed = q.layers.find((l) => l.id === shot.id) as ImageLayer
    expect(Math.abs(framed.w - again.w)).toBeLessThanOrEqual(1); expect(Math.abs(framed.h - again.h)).toBeLessThanOrEqual(1)
  })
  it('hands back the right box after the framed group was moved or resized', () => {
    const { p, shot } = withShot(blank())
    const framed = applyDeviceFrame(p, shot.id, 'laptop')
    const ids = framed.layers.filter((l) => l.groupId === (framed.layers.find((x) => x.id === shot.id) as ImageLayer).groupId).map((l) => l.id)
    const moved = moveMany(framed, ids, 40, 25)
    const m = removeDeviceFrame(moved, shot.id).layers.find((l) => l.id === shot.id) as ImageLayer
    expect(Math.abs(m.w - shot.w)).toBeLessThanOrEqual(2); expect(Math.abs(m.h - shot.h)).toBeLessThanOrEqual(2)
    const mb = boundsOf(moved.layers.filter((l) => ids.includes(l.id)))!, fb = boundsOf(framed.layers.filter((l) => ids.includes(l.id)))!
    expect(Math.abs(m.x - (shot.x + (mb.x - fb.x)))).toBeLessThanOrEqual(2); expect(Math.abs(m.y - (shot.y + (mb.y - fb.y)))).toBeLessThanOrEqual(2)
    const half = scaleMany(framed, ids, { x: fb.x, y: fb.y }, 0.5)
    const h = removeDeviceFrame(half, shot.id).layers.find((l) => l.id === shot.id) as ImageLayer
    expect(Math.abs(h.w - shot.w * 0.5)).toBeLessThanOrEqual(2); expect(Math.abs(h.h - shot.h * 0.5)).toBeLessThanOrEqual(2)
  })
  it('leaves a design alone when the layer is not a screenshot, and finds the screenshot to frame', () => {
    const p = addLayer(blank(), makeImageLayer(blank(), 'logo', 100, 100, 'logo'))
    expect(applyDeviceFrame(p, p.layers[0].id, 'phone')).toBe(p)
    expect(applyDeviceFrame(p, 'nope', 'phone')).toBe(p)
    expect(findScreenshot(p)).toBeNull()
    const { p: q, shot } = withShot(p)
    expect(findScreenshot(q)?.id).toBe(shot.id); expect(findScreenshot(q, shot.id)?.id).toBe(shot.id)
  })
  it('draws the framed screenshot inside the screen and the frame around it (real pixels)', () => {
    const { p, shot } = withShot(blank(800, 450, '#ffffff'), 400, 1800)
    const q = applyDeviceFrame(p, shot.id, 'laptop')
    const framed = q.layers.find((l) => l.id === shot.id) as ImageLayer
    const ctx = draw(q, { shot: band(400, 1800, ['#00aa00', '#aa00aa', '#0000aa']) })
    const centre = px(ctx, Math.round(framed.x + framed.w / 2), Math.round(framed.y + framed.h / 4))
    expect(centre[1]).toBeGreaterThan(140); expect(centre[0]).toBeLessThan(60)                 // the top of the page (green) shows in the screen
    const bezel = px(ctx, Math.round(framed.x - 2), Math.round(framed.y + framed.h / 2))
    expect(bezel[0]).toBeLessThan(40); expect(bezel[1]).toBeLessThan(40)                       // the dark bezel is just outside the screen
  })
})

describe('moving a screenshot and its annotations', () => {
  const tall = () => withShot(blank(), 1662, 6000).shot
  it('knows when a page is taller than its window', () => {
    expect(hiddenHeight(tall())).toBeGreaterThan(1000)
    expect(canScroll(tall())).toBe(true)
    expect(canScroll({ ...tall(), fit: 'contain' })).toBe(false)
    expect(canScroll({ ...tall(), naturalW: 1662, naturalH: 900 })).toBe(false)               // a short page fits: nothing to scroll
    expect(hiddenHeight({ ...tall(), zoom: 2 })).toBeGreaterThan(hiddenHeight(tall()))
  })
  it('scrolls from where the page sits now toward the bottom, and not at phase 0', () => {
    const s = tall()
    expect(scrolled(s, 0).focus?.y).toBe(0)
    expect(scrolled(s, 0.5).focus?.y).toBeCloseTo(0.5, 5)
    expect(scrolled(s, 1).focus?.y).toBe(1)
    expect(scrolled({ ...s, focus: { x: 0.5, y: 0.4 } }, 1).focus?.y).toBe(1)
    const short = { ...s, naturalH: 900 }
    expect(scrolled(short, 0.8)).toBe(short)
  })
  it('only offers scrolling for a page that can scroll, and pulsing for a design with arrows or highlights', () => {
    const base = blank()
    const ids = (p: DesignProject) => applicableEffects(p).map((e) => e.id)
    expect(ids(base)).not.toContain('website-scroll'); expect(ids(base)).not.toContain('annotation-pulse')
    const { p } = withShot(base)
    expect(ids(p)).toContain('website-scroll'); expect(ids(p)).not.toContain('annotation-pulse')
    const withArrow = addLayer(p, makeAnnotation(p, 'curve'))
    expect(ids(withArrow)).toContain('annotation-pulse')
    const onlyText = addLayer(base, makeAnnotation(base, 'callout'))
    expect(ids(onlyText)).not.toContain('annotation-pulse')                                 // callout text does not move
    const { p: shortP } = withShot(base, 1662, 900)
    expect(ids(shortP)).not.toContain('website-scroll')
  })
  it('does not treat the dimming spotlight or text as a moving annotation', () => {
    const p = blank()
    expect(isMovingAnnotation(makeAnnotation(p, 'spotlight'))).toBe(false)
    expect(isMovingAnnotation(makeAnnotation(p, 'callout'))).toBe(false)
    for (const k of ['box', 'circle', 'arrow', 'curve', 'scribble', 'marker', 'underline', 'highlight'] as const) expect(isMovingAnnotation(makeAnnotation(p, k))).toBe(true)
  })
  it('makes GIF frames whose first frame is the plain design and whose scroll never changes the picture', () => {
    let { p } = withShot(blank())
    p = addLayer(p, makeAnnotation(p, 'arrow'))
    const c = compiledFromProject(p, 'website-scroll')
    const frames = animationFrames(c, 8, { kind: 'website-scroll' })
    expect(frames).toHaveLength(8)
    expect(frames[0].layers).toEqual(p.layers)                                                // frame 0 is the still thumbnail exactly
    const shots = frames.map((f) => f.layers.find((l) => l.kind === 'image') as ImageLayer)
    expect(Math.max(...shots.map((s) => s.focus?.y ?? 0))).toBeGreaterThan(0.9)
    for (const s of shots) { expect(s.src).toBe('shot'); expect(s.w).toBe(shots[0].w); expect(s.h).toBe(shots[0].h); expect(s.x).toBe(shots[0].x) }
    const arrow = (f: DesignProject) => f.layers.find((l) => l.kind === 'shape') as ShapeLayer
    for (const f of frames) expect(arrow(f)).toEqual(arrow(frames[0]))                       // scrolling leaves the annotations where they are
  })
  it('pulses arrows and highlights, leaving the first frame plain and everything else alone', () => {
    let { p } = withShot(blank())
    const arrow = { ...(makeAnnotation(p, 'arrow') as ShapeLayer), x: 300, y: 200, rotation: 0 }
    const box = makeAnnotation(p, 'box') as ShapeLayer
    const note = makeAnnotation(p, 'callout')
    for (const l of [arrow, box, note]) p = addLayer(p, l)
    const frames = animationFrames(compiledFromProject(p, 'annotation-pulse'), 8, { kind: 'annotation-pulse' })
    expect(frames[0].layers).toEqual(p.layers)
    const mid = frames[4]
    const a = mid.layers.find((l) => l.id === arrow.id) as ShapeLayer
    expect(a.x).toBeGreaterThan(arrow.x); expect(a.y).toBeCloseTo(arrow.y, 5); expect(a.strokeWidth).toBeGreaterThan(arrow.strokeWidth)   // leans toward its tip
    expect((mid.layers.find((l) => l.id === box.id) as ShapeLayer).strokeWidth).toBeGreaterThan(box.strokeWidth)
    expect(mid.layers.find((l) => l.id === note.id)).toEqual(note)                            // text does not move
    expect(mid.layers.find((l) => l.kind === 'image')).toEqual(p.layers.find((l) => l.kind === 'image'))
  })
  it('leans a turned arrow along its own direction', () => {
    const p = blank()
    const arrow = { ...(makeAnnotation(p, 'arrow') as ShapeLayer), x: 300, y: 200, rotation: 90 }
    const q = pulsed(arrow, 1, 800) as ShapeLayer
    expect(q.y).toBeGreaterThan(arrow.y); expect(Math.abs(q.x - arrow.x)).toBeLessThan(0.001)
  })
})
