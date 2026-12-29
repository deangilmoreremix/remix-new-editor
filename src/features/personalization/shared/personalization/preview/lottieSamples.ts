/**
 * First-party sample Lottie animations (written for this product, no third-party content, free to use). They use only features that
 * were checked in a downloaded video (solid fills and strokes, ellipses, rectangles, trim paths, position/scale/rotation/opacity
 * keyframes) and no expressions, pictures or fonts, so they pass `validateLottieJson` and `lottieCompat` as export-compatible.
 * Their fill/stroke colours are plain values, so the brand-colour control in the Lottie panel can recolour them.
 */
import type { LottieAnimationJson } from './lottie'

export interface LottieSample {
  id: string
  name: string
  description: string
  build: () => LottieAnimationJson
}

const EASE = { i: { x: [0.4], y: [1] }, o: { x: [0.6], y: [0] } }
const EASE3 = { i: { x: [0.4, 0.4, 0.4], y: [1, 1, 1] }, o: { x: [0.6, 0.6, 0.6], y: [0, 0, 0] } }
const stat = (k: number | number[]) => ({ a: 0, k })
const anim = (frames: Array<{ t: number; s: number[] }>, three = false) => ({
  a: 1,
  k: frames.map((f, i) => (i < frames.length - 1 ? { t: f.t, s: f.s, ...(three ? EASE3 : EASE) } : { t: f.t, s: f.s })),
})
const transform = (o: { p?: unknown; s?: unknown; r?: unknown; o?: unknown; anchor?: number[] }) => ({
  o: o.o ?? stat(100), r: o.r ?? stat(0), p: o.p ?? stat([100, 100, 0]), a: stat(o.anchor ?? [0, 0, 0]), s: o.s ?? stat([100, 100, 100]),
})
const shapeLayer = (name: string, ind: number, op: number, ks: unknown, shapes: unknown[]) => ({ ddd: 0, ind, ty: 4, nm: name, sr: 1, ks, ao: 0, shapes, ip: 0, op, st: 0, bm: 0 })
const group = (name: string, items: unknown[]) => ({ ty: 'gr', nm: name, it: [...items, { ty: 'tr', p: stat([0, 0]), a: stat([0, 0]), s: stat([100, 100]), r: stat(0), o: stat(100), sk: stat(0), sa: stat(0) }] })
const ellipse = (size: number) => ({ ty: 'el', nm: 'Ellipse', d: 1, s: stat([size, size]), p: stat([0, 0]) })
const fill = (rgb: number[]) => ({ ty: 'fl', nm: 'Fill', c: stat([...rgb, 1]), o: stat(100), r: 1 })
const stroke = (rgb: number[], width: number) => ({ ty: 'st', nm: 'Stroke', c: stat([...rgb, 1]), o: stat(100), w: stat(width), lc: 2, lj: 2 })
const base = (nm: string, op: number, layers: unknown[]): LottieAnimationJson => ({ v: '5.7.0', nm, fr: 30, ip: 0, op, w: 200, h: 200, ddd: 0, assets: [], layers })

// Brand-blue and accent-orange are the default colours; the panel's colour swatches replace them.
const BLUE = [0.145, 0.388, 0.922]
const ORANGE = [0.976, 0.451, 0.086]

/** Two rings that grow and fade out one after the other around a solid dot. */
const pulse = (): LottieAnimationJson => base('Pulse rings', 60, [
  shapeLayer('Dot', 1, 60, transform({ p: stat([100, 100, 0]) }), [group('Dot', [ellipse(46), fill(ORANGE)])]),
  shapeLayer('Ring B', 2, 60, transform({ p: stat([100, 100, 0]), s: anim([{ t: 15, s: [30, 30, 100] }, { t: 60, s: [100, 100, 100] }], true), o: anim([{ t: 15, s: [100] }, { t: 60, s: [0] }]) }), [group('Ring', [ellipse(150), stroke(BLUE, 8)])]),
  shapeLayer('Ring A', 3, 60, transform({ p: stat([100, 100, 0]), s: anim([{ t: 0, s: [30, 30, 100] }, { t: 45, s: [100, 100, 100] }], true), o: anim([{ t: 0, s: [100] }, { t: 45, s: [0] }]) }), [group('Ring', [ellipse(150), stroke(BLUE, 8)])]),
])

/** A ring drawn by a trim path that grows and shrinks while it turns: a loading spinner. */
const spinner = (): LottieAnimationJson => base('Spinner', 60, [
  shapeLayer('Arc', 1, 60, transform({ p: stat([100, 100, 0]), r: anim([{ t: 0, s: [0] }, { t: 60, s: [360] }]) }), [
    group('Arc', [ellipse(120), { ty: 'tm', nm: 'Trim', s: stat(0), e: anim([{ t: 0, s: [8] }, { t: 30, s: [65] }, { t: 60, s: [8] }]), o: stat(0), m: 1 }, stroke(BLUE, 14)]),
  ]),
  shapeLayer('Track', 2, 60, transform({ p: stat([100, 100, 0]), o: stat(25) }), [group('Track', [ellipse(120), stroke(BLUE, 14)])]),
])

/** Three dots that bounce one after the other. */
const dots = (): LottieAnimationJson => {
  const dot = (i: number, x: number, delay: number) => shapeLayer(`Dot ${i}`, i, 60, transform({ p: anim([{ t: delay, s: [x, 120, 0] }, { t: delay + 12, s: [x, 70, 0] }, { t: delay + 24, s: [x, 120, 0] }], true) }), [group('Dot', [ellipse(36), fill(i === 2 ? ORANGE : BLUE)])])
  return base('Bouncing dots', 60, [dot(1, 50, 0), dot(2, 100, 8), dot(3, 150, 16)])
}

export const LOTTIE_SAMPLES: readonly LottieSample[] = [
  { id: 'sample-pulse', name: 'Pulse rings', description: 'Two rings expand and fade around a dot (call-out, location, live).', build: pulse },
  { id: 'sample-spinner', name: 'Spinner', description: 'A ring that grows and shrinks while it turns (loading, waiting).', build: spinner },
  { id: 'sample-dots', name: 'Bouncing dots', description: 'Three dots bounce in turn (typing, thinking).', build: dots },
]
