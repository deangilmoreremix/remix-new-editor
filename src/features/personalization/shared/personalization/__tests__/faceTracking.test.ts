import { describe, it, expect } from 'vitest'
import { FaceTrackingEngine, assessFace, boxOf, yawRatio, type FaceDetector, type Landmark } from '../localAI/face/FaceTrackingEngine'
import { mouthOpenness, mouthGeometry, maxShift } from '../localAI/face/talkingPhoto'
import { ARKIT_NAMES } from '../localAI/face/AudioToFaceEngine'

/** 478 landmarks placed on a face-like layout inside a box (normalized). */
const face = (x: number, y: number, w: number, h: number, noseShift = 0): Landmark[] => {
  const lm: Landmark[] = Array.from({ length: 478 }, () => ({ x: x + w / 2, y: y + h / 2 }))
  const set = (i: number, fx: number, fy: number) => { lm[i] = { x: x + w * fx, y: y + h * fy } }
  set(234, 0, 0.5); set(454, 1, 0.5); set(1, 0.5 + noseShift, 0.55); set(10, 0.5, 0); set(152, 0.5, 1)
  set(61, 0.3, 0.75); set(291, 0.7, 0.75); set(13, 0.5, 0.72)
  return lm
}
const detector = (faces: Landmark[][]): FaceDetector => ({ async detect() { return faces } })

describe('FaceTrackingEngine', () => {
  it('orders faces largest first and picks the largest by default', async () => {
    const e = new FaceTrackingEngine(detector([face(0.1, 0.1, 0.2, 0.25), face(0.4, 0.2, 0.4, 0.5)]))
    const r = await e.pick({} as never)
    expect(r.faces.map((f) => f.index)).toEqual([0, 1])
    expect(r.face.box.w).toBeCloseTo(0.4)
    expect(r.assessment.ok).toBe(true)
  })
  it('lets the person choose another face when several are present', async () => {
    const e = new FaceTrackingEngine(detector([face(0.1, 0.1, 0.2, 0.25), face(0.4, 0.2, 0.4, 0.5)]))
    expect((await e.pick({} as never, 1)).face.box.w).toBeCloseTo(0.2)
    expect((await e.pick({} as never, 9)).face.box.w).toBeCloseTo(0.4) // an invalid choice falls back to the largest
  })
  it('says plainly when there is no face', async () => {
    await expect(new FaceTrackingEngine(detector([])).pick({} as never)).rejects.toThrow(/No face was found/)
  })
  it('flags a face that is too small, cut off or turned away, instead of animating it badly', async () => {
    const small = (await new FaceTrackingEngine(detector([face(0.4, 0.4, 0.08, 0.1)])).pick({} as never)).assessment
    expect(small.ok).toBe(false); expect(small.reasons[0]).toMatch(/too small/)
    const edge = (await new FaceTrackingEngine(detector([face(0.0, 0.2, 0.4, 0.5)])).pick({} as never)).assessment
    expect(edge.reasons.join(' ')).toMatch(/edge/)
    const turned = (await new FaceTrackingEngine(detector([face(0.3, 0.2, 0.4, 0.5, 0.4)])).pick({} as never)).assessment
    expect(turned.reasons.join(' ')).toMatch(/turned away/)
    expect(yawRatio(face(0.3, 0.2, 0.4, 0.5))).toBe(0)
  })
  it('computes a bounding box', () => {
    const b = boxOf([{ x: 0.2, y: 0.3 }, { x: 0.6, y: 0.9 }])
    expect([b.x, b.y, b.w, b.h].map((v) => +v.toFixed(6))).toEqual([0.2, 0.3, 0.4, 0.6])
    expect(assessFace({ index: 0, landmarks: face(0.3, 0.2, 0.4, 0.5), box: { x: 0.3, y: 0.2, w: 0.4, h: 0.5 }, area: 0.2 }).ok).toBe(true)
  })
})

describe('talking photo math', () => {
  const weights = (o: Partial<Record<(typeof ARKIT_NAMES)[number], number>>) => { const w = new Float32Array(52); for (const [k, v] of Object.entries(o)) w[ARKIT_NAMES.indexOf(k as never)] = v as number; return w }
  it('is closed for silence and opens with the jaw and lower-lip channels, within 0-1', () => {
    expect(mouthOpenness(weights({}))).toBe(0)
    expect(mouthOpenness(weights({ jawOpen: 0.18, mouthLowerDownLeft: 0.5, mouthLowerDownRight: 0.5 }))).toBeGreaterThan(0.6)
    expect(mouthOpenness(weights({ jawOpen: 1, mouthLowerDownLeft: 1, mouthLowerDownRight: 1 }))).toBe(1)
    expect(mouthOpenness(weights({ mouthClose: 1 }))).toBe(0)
  })
  it('turns landmarks into pixel geometry and a bounded jaw shift', () => {
    const g = mouthGeometry(face(0.25, 0.2, 0.5, 0.6), 400, 400)
    expect(g.leftX).toBeCloseTo(0.25 * 400 + 0.3 * 0.5 * 400)
    expect(g.width).toBeCloseTo(0.4 * 0.5 * 400)
    expect(g.faceHeight).toBeCloseTo(0.6 * 400)
    expect(g.chinY).toBeCloseTo((0.2 + 0.6) * 400)
    expect(maxShift(g)).toBeCloseTo(g.faceHeight * 0.05)
  })
})
