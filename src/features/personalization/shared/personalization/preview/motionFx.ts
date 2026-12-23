/**
 * Motion controls and the extra animation ids (typewriter, blur, mask, wipe, flip, glitch, pulse, shake, float).
 *
 * Everything is a pure function of (layer, frame, fps): springs and easings come from Remotion, noise is a seeded hash of the
 * frame number, nothing reads the clock or Math.random and no CSS animation is used. So the live Player, the editor still and
 * the browser export (@remotion/web-renderer) draw identical frames, and the same frame always gives the same output.
 *
 * `LayerMotion` is optional on a layer: a layer without it animates exactly as before.
 */
import { Easing, spring } from 'remotion'

export type MotionEasing = 'spring' | 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'back' | 'bounce' | 'elastic'
export type MotionDirection = 'up' | 'down' | 'left' | 'right'
export type MotionStagger = 'none' | 'char' | 'word' | 'line'

export const MOTION_EASINGS: { id: MotionEasing; label: string }[] = [
  { id: 'spring', label: 'Spring' },
  { id: 'linear', label: 'Linear' },
  { id: 'ease-in', label: 'Ease in' },
  { id: 'ease-out', label: 'Ease out' },
  { id: 'ease-in-out', label: 'Ease in-out' },
  { id: 'back', label: 'Overshoot' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'elastic', label: 'Elastic' },
]
export const MOTION_DIRECTIONS: { id: MotionDirection; label: string }[] = [
  { id: 'up', label: 'Rises up' },
  { id: 'down', label: 'Drops down' },
  { id: 'left', label: 'Moves left' },
  { id: 'right', label: 'Moves right' },
]
export const MOTION_STAGGERS: { id: MotionStagger; label: string }[] = [
  { id: 'none', label: 'Whole text' },
  { id: 'char', label: 'By character' },
  { id: 'word', label: 'By word' },
  { id: 'line', label: 'By line' },
]

/** Optional per-layer motion controls. Every field is optional; absent = the animation's own default. */
export interface LayerMotion {
  easing?: MotionEasing
  /** Spring controls (used when easing is `spring` or absent). */
  stiffness?: number
  damping?: number
  mass?: number
  /** Length of the entrance in frames for non-spring easings and for effects that have a fixed length. */
  durationFrames?: number
  direction?: MotionDirection
  /** Travel distance in px (composition pixels). */
  distance?: number
  /** Strength multiplier for pulse / shake / float / glitch / pop / flip. 1 = default. */
  intensity?: number
  stagger?: MotionStagger
  /** Frames between one unit and the next when staggering. */
  staggerFrames?: number
  /** Repeat the animation. pulse / shake / float repeat by default; `false` plays them once and settles. */
  loop?: boolean
  /** Length of one loop in frames. */
  loopFrames?: number
}

export const NEW_ANIMATION_IDS = ['typewriter', 'blur-in', 'mask-reveal', 'wipe', 'flip', 'glitch', 'pulse', 'shake', 'float'] as const
export type NewAnimationId = (typeof NEW_ANIMATION_IDS)[number]
export const isNewAnimation = (id: string): id is NewAnimationId => (NEW_ANIMATION_IDS as readonly string[]).includes(id)
/** New ids that only make sense on text (they need the text box itself: clip, blur, per-character reveal). */
export const TEXT_ONLY_NEW_ANIMATIONS: readonly NewAnimationId[] = ['typewriter', 'blur-in', 'mask-reveal', 'wipe']

const LIMITS = {
  stiffness: [20, 600], damping: [2, 80], mass: [0.1, 5], durationFrames: [2, 240], distance: [0, 600], intensity: [0.2, 3], staggerFrames: [0, 20], loopFrames: [8, 600],
} as const
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const num = (v: unknown, key: keyof typeof LIMITS): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, LIMITS[key][0], LIMITS[key][1]) : undefined

/** Reads saved motion defensively: unknown values are dropped, numbers clamped. Undefined when nothing is set. */
export function normalizeMotion(raw: unknown): LayerMotion | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const r = raw as Record<string, unknown>
  const out: LayerMotion = {}
  if (MOTION_EASINGS.some((e) => e.id === r.easing)) out.easing = r.easing as MotionEasing
  for (const key of ['stiffness', 'damping', 'mass', 'durationFrames', 'distance', 'intensity', 'staggerFrames', 'loopFrames'] as const) {
    const v = num(r[key], key)
    if (v !== undefined) out[key] = v
  }
  if (MOTION_DIRECTIONS.some((d) => d.id === r.direction)) out.direction = r.direction as MotionDirection
  if (MOTION_STAGGERS.some((s) => s.id === r.stagger)) out.stagger = r.stagger as MotionStagger
  if (typeof r.loop === 'boolean') out.loop = r.loop
  return Object.keys(out).length > 0 ? out : undefined
}

// Built on first use (not at import) so a partial `remotion` mock in a test never breaks importing this module.
const easeFn = (id: Exclude<MotionEasing, 'spring'>): ((t: number) => number) => {
  switch (id) {
    case 'ease-in': return Easing.in(Easing.cubic)
    case 'ease-out': return Easing.out(Easing.cubic)
    case 'ease-in-out': return Easing.inOut(Easing.cubic)
    case 'back': return Easing.out(Easing.back(1.7))
    case 'bounce': return Easing.bounce
    case 'elastic': return Easing.out(Easing.elastic(1))
    case 'linear':
    default: return (t) => t
  }
}

export interface SpringDefaults { damping: number; stiffness: number; mass: number }

/**
 * Progress 0..1 (may overshoot for spring / back / elastic) of an entrance `local` frames after it started.
 * Without `motion.easing` (or with `spring`) it is a Remotion spring; `motion.stiffness / damping / mass` override `defaults`.
 */
export function motionProgress(local: number, fps: number, motion: LayerMotion | undefined, defaults: SpringDefaults, defaultDuration = 18): number {
  const f = Math.max(0, local)
  const easing = motion?.easing ?? 'spring'
  if (easing === 'spring') {
    return spring({
      frame: f,
      fps: Math.max(1, fps),
      config: { damping: motion?.damping ?? defaults.damping, stiffness: motion?.stiffness ?? defaults.stiffness, mass: motion?.mass ?? defaults.mass },
    })
  }
  const duration = motion?.durationFrames ?? defaultDuration
  return easeFn(easing)(clamp(f / Math.max(1, duration), 0, 1))
}

/** The frame inside a repeating animation: `local` itself, or wrapped by `loopFrames` when `motion.loop` is on. */
export function loopedLocal(local: number, motion: LayerMotion | undefined, defaultLoop = 60): number {
  if (!motion?.loop) return local
  const period = Math.max(1, Math.round(motion.loopFrames ?? defaultLoop))
  return local < 0 ? local : local % period
}

/** Unit vector the content travels along while it enters: `up` means it moves upward, so it starts below. */
export function directionVector(direction: MotionDirection): { x: number; y: number } {
  switch (direction) {
    case 'up': return { x: 0, y: 1 }
    case 'down': return { x: 0, y: -1 }
    case 'left': return { x: 1, y: 0 }
    case 'right': return { x: -1, y: 0 }
  }
}

/** Deterministic noise in [0, 1): a seeded integer hash of (seed, frame, channel). Never Math.random. */
export function seededNoise(seed: number, frame: number, channel = 0): number {
  let h = (Math.imul(Math.floor(frame) | 0, 0x9e3779b1) ^ Math.imul((seed | 0) + channel * 0x85ebca6b, 0xc2b2ae35)) | 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  h ^= h >>> 15
  return (h >>> 0) / 4294967296
}

/** A small stable integer from a string (a layer id), used to seed the noise. */
export function seedFromId(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return h | 0
}

export interface FxTransform {
  translateX: number
  translateY: number
  scale: number
  rotate: number
  skewX: number
  /** Degrees about the horizontal axis (a flip), applied with a perspective. */
  rotateX: number
  /** Extra opacity multiplier (glitch flicker). */
  opacity: number
}

export const NEUTRAL_FX: FxTransform = { translateX: 0, translateY: 0, scale: 1, rotate: 0, skewX: 0, rotateX: 0, opacity: 1 }

/**
 * Transform part of the continuous / effect animations, `local` frames after the entrance started (negative = before it).
 * Amplitudes are in px for a 1080-high composition; the caller scales by `unit` (= composition short side / 1080).
 */
export function fxTransformFor(id: string, local: number, fps: number, motion: LayerMotion | undefined, seed: number, unit = 1): FxTransform {
  if (local < 0) return NEUTRAL_FX
  const k = clamp(motion?.intensity ?? 1, LIMITS.intensity[0], LIMITS.intensity[1])
  const period = Math.max(8, Math.round(motion?.loopFrames ?? 60))
  // Continuous ones repeat unless loop === false; then they play for one period and settle (amplitude decays to 0).
  const continuous = motion?.loop !== false
  const envelope = continuous ? 1 : clamp(1 - local / period, 0, 1) ** 2
  const w = (2 * Math.PI * local) / period
  switch (id) {
    case 'pulse':
      return { ...NEUTRAL_FX, scale: 1 + 0.05 * k * envelope * Math.sin(w) }
    case 'float':
      return { ...NEUTRAL_FX, translateY: -8 * k * unit * envelope * Math.sin(w), translateX: 2 * k * unit * envelope * Math.sin(2 * w) }
    case 'shake': {
      // A fast, decaying horizontal shake (a burst at the start, repeated every period while it loops).
      const t = continuous ? local % period : local
      const decay = continuous ? clamp(1 - t / (period * 0.5), 0, 1) : envelope
      return { ...NEUTRAL_FX, translateX: 10 * k * unit * decay * Math.sin(t * 1.9), rotate: 1.2 * k * decay * Math.sin(t * 2.3) }
    }
    case 'glitch': {
      // Frames inside the burst window jump by seeded noise; outside it the layer sits still.
      const burst = Math.max(4, Math.round(motion?.durationFrames ?? 12))
      const t = continuous ? local % period : local
      if (t >= burst) return NEUTRAL_FX
      const f = Math.floor(local)
      const fade = 1 - t / burst
      return {
        ...NEUTRAL_FX,
        translateX: (seededNoise(seed, f, 1) - 0.5) * 2 * 18 * k * unit * fade,
        translateY: (seededNoise(seed, f, 2) - 0.5) * 2 * 4 * k * unit * fade,
        skewX: (seededNoise(seed, f, 3) - 0.5) * 2 * 14 * k * fade,
        opacity: seededNoise(seed, f, 4) > 0.82 ? 0.55 : 1,
      }
    }
    case 'flip': {
      const p = motionProgress(local, fps, motion, { damping: 18, stiffness: 120, mass: 0.9 }, 20)
      return { ...NEUTRAL_FX, rotateX: (1 - p) * -90 * Math.min(1.5, k) }
    }
    default:
      return NEUTRAL_FX
  }
}

/** CSS transform parts for an fx state (order: perspective, translate, scale, rotate, skew). Empty when neutral. */
export function fxTransformParts(fx: FxTransform): string[] {
  const parts: string[] = []
  if (fx.rotateX) parts.push(`perspective(900px) rotateX(${fx.rotateX}deg)`)
  if (fx.translateX || fx.translateY) parts.push(`translate(${fx.translateX}px, ${fx.translateY}px)`)
  if (fx.scale !== 1) parts.push(`scale(${fx.scale})`)
  if (fx.rotate) parts.push(`rotate(${fx.rotate}deg)`)
  if (fx.skewX) parts.push(`skewX(${fx.skewX}deg)`)
  return parts
}

export interface TextRevealFx {
  /** CSS `clip-path` for the text block, or undefined when it is fully revealed. */
  clipPath?: string
  /** Blur radius in px (0 = sharp). */
  blurPx: number
  /** Opacity multiplier for the text itself. */
  opacity: number
}

const FULL_REVEAL: TextRevealFx = { blurPx: 0, opacity: 1 }

/**
 * Blur / mask / wipe reveals of the text block. The box itself never moves: only what is visible inside it changes, so the text
 * keeps the position and alignment the layout gave it.
 */
export function textRevealFor(id: string, local: number, fps: number, motion: LayerMotion | undefined, fontSizePx: number): TextRevealFx {
  if (id !== 'blur-in' && id !== 'mask-reveal' && id !== 'wipe') return FULL_REVEAL
  if (local < 0) return id === 'blur-in' ? { blurPx: fontSizePx * 0.4, opacity: 0 } : { clipPath: 'inset(0 100% 0 0)', blurPx: 0, opacity: 1 }
  const p = clamp(motionProgress(local, fps, motion, { damping: 26, stiffness: 140, mass: 0.9 }, 22), 0, 1)
  if (p >= 0.999) return FULL_REVEAL
  const k = clamp(motion?.intensity ?? 1, LIMITS.intensity[0], LIMITS.intensity[1])
  if (id === 'blur-in') {
    return { blurPx: (1 - p) * fontSizePx * 0.4 * k, opacity: clamp(p * 2, 0, 1) }
  }
  const pct = (1 - p) * 100
  if (id === 'mask-reveal') {
    // Opens from the middle outwards (direction defaults to horizontal; up/down opens vertically).
    const vertical = motion?.direction === 'up' || motion?.direction === 'down'
    const half = pct / 2
    return { clipPath: vertical ? `inset(${half}% 0 ${half}% 0)` : `inset(0 ${half}% 0 ${half}%)`, blurPx: 0, opacity: 1 }
  }
  // wipe: a hard edge travels across; `direction` is the way the edge moves (default left to right = `right`).
  switch (motion?.direction ?? 'right') {
    case 'right': return { clipPath: `inset(0 ${pct}% 0 0)`, blurPx: 0, opacity: 1 }
    case 'left': return { clipPath: `inset(0 0 0 ${pct}%)`, blurPx: 0, opacity: 1 }
    case 'down': return { clipPath: `inset(0 0 ${pct}% 0)`, blurPx: 0, opacity: 1 }
    case 'up': return { clipPath: `inset(${pct}% 0 0 0)`, blurPx: 0, opacity: 1 }
  }
}

/**
 * The block's own blur (`textRevealFor`) and a unit's blur (`unitMotion`) are two Gaussian blurs one after the other in a browser, which is one blur of
 * their root-sum-square radius. The web renderer draws a canvas `filter` as a replacement, not a stack: the innermost element's filter wins and every
 * ancestor's is dropped, so for staggered text the block's blur is folded into each unit instead of being set on the block (see `unitBlurPx`).
 */
export const foldBlurPx = (unitBlurPx: number, blockBlurPx = 0): number => Math.round(Math.hypot(unitBlurPx, blockBlurPx) * 100) / 100

export interface UnitMotion { opacity: number; translateX: number; translateY: number; scale: number; blurPx: number }

/**
 * One unit (character / word / line) of a staggered text. `index` counts animated units only. With the `typewriter` animation a
 * unit simply appears (no travel) one step after the previous one; otherwise it rises/slides in on the layer's spring or easing.
 */
export function unitMotion(
  index: number,
  count: number,
  frame: number,
  startFrame: number,
  fps: number,
  motion: LayerMotion | undefined,
  animation: string,
  fontSizePx: number,
  mode: MotionStagger,
): UnitMotion {
  const n = Math.max(1, count)
  const typed = animation === 'typewriter'
  const budget = mode === 'char' ? 30 : 18
  const maxStep = typed ? 2 : 3
  const step = motion?.staggerFrames ?? Math.min(maxStep, budget / n)
  const unitStart = startFrame + Math.max(0, index) * step
  if (typed) return { opacity: frame >= unitStart ? 1 : 0, translateX: 0, translateY: 0, scale: 1, blurPx: 0 }
  const k = clamp(motion?.intensity ?? 1, LIMITS.intensity[0], LIMITS.intensity[1])
  const dist = (motion?.distance ?? fontSizePx * 0.45) * (motion?.distance === undefined ? k : 1)
  const v = directionVector(motion?.direction ?? 'up')
  if (frame < unitStart) return { opacity: 0, translateX: v.x * dist, translateY: v.y * dist, scale: 1, blurPx: animation === 'blur-in' ? fontSizePx * 0.2 : 0 }
  const p = motionProgress(frame - unitStart, fps, motion, { damping: 20, stiffness: 150, mass: 1 }, 14)
  const q = clamp(p, 0, 1)
  return {
    opacity: clamp(q * 1.8, 0, 1),
    translateX: (1 - p) * v.x * dist,
    translateY: (1 - p) * v.y * dist,
    scale: 1,
    blurPx: animation === 'blur-in' ? (1 - q) * fontSizePx * 0.2 * k : 0,
  }
}

/** Opacity-only helper for tests/preview: fraction of units visible for a typewriter at `frame`. */
export const typedFraction = (count: number, frame: number, startFrame: number, motion: LayerMotion | undefined): number => {
  const n = Math.max(1, count)
  const step = motion?.staggerFrames ?? Math.min(2, 30 / n)
  return clamp(Math.floor((frame - startFrame) / Math.max(0.01, step) + 1) / n, 0, 1)
}

