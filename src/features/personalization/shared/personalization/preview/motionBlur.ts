/**
 * Motion blur and trails for moving layers (`@remotion/motion-blur`): data, defaults and the numbers handed to the library.
 *
 * `blur` draws the layer at several moments inside one shutter opening (CameraMotionBlur); `trail` leaves fading copies behind it (Trail).
 * Both only change anything while the layer MOVES (keyframes, or a moving shape), and both are plain DOM draws (the copies are blended with
 * `plus-lighter` or faded with opacity), so the browser exporter produces them frame by frame like the preview. Pure data; no React.
 */
export const MOTION_BLUR_MODES = ['blur', 'trail'] as const
export type MotionBlurMode = (typeof MOTION_BLUR_MODES)[number]

export interface MotionBlurSettings {
  /** 0 = off .. 1 = strongest. Blur: shutter angle 0..360 degrees. Trail: how long and how visible the trail is. */
  intensity: number
  mode?: MotionBlurMode
}

export const MOTION_BLUR_LABELS: Record<MotionBlurMode, string> = { blur: 'Motion blur', trail: 'Trail' }

/** Samples drawn per frame for the blur: a copy of the layer is drawn for each, so this is the cost knob. */
export const MOTION_BLUR_SAMPLES = 8
const TRAIL_LAYERS = 5

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function normalizeMotionBlur(raw: unknown): MotionBlurSettings | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const r = raw as Record<string, unknown>
  const intensity = typeof r.intensity === 'number' && Number.isFinite(r.intensity) ? clamp(r.intensity, 0, 1) : 0
  if (intensity <= 0) return undefined
  return { intensity: Math.round(intensity * 100) / 100, mode: r.mode === 'trail' ? 'trail' : 'blur' }
}

export const isMotionBlurActive = (m: MotionBlurSettings | undefined): m is MotionBlurSettings => !!m && m.intensity > 0

/** Props for `<CameraMotionBlur>` / `<Trail>`. */
export function motionBlurProps(m: MotionBlurSettings): { mode: MotionBlurMode; shutterAngle: number; samples: number; layers: number; lagInFrames: number; trailOpacity: number } {
  const i = clamp(m.intensity, 0, 1)
  return {
    mode: m.mode === 'trail' ? 'trail' : 'blur',
    shutterAngle: Math.round(i * 360),
    samples: MOTION_BLUR_SAMPLES,
    layers: TRAIL_LAYERS,
    lagInFrames: Math.round((0.5 + i * 2) * 100) / 100,
    trailOpacity: Math.round((0.25 + i * 0.5) * 100) / 100,
  }
}
