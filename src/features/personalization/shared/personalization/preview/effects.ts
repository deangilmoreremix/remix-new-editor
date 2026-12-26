/**
 * Color and effects, as plain data plus pure functions that turn it into CSS the in-browser exporter can draw.
 *
 * Verified in the real exporter (Chromium 158, @remotion/web-renderer 4.0.540; still frames compared with the live preview, see
 * docs/remotion-upgrade/effects-export-matrix.md): brightness, contrast, saturate, grayscale, sepia, hue-rotate, blur, drop-shadow,
 * mix-blend-mode, linear/radial CSS gradients, linear-gradient and raster-URL masks, clip-path, canvas drawing and text-shadow all export.
 * Do NOT export (preview only): backdrop-filter, SVG `filter: url(#...)`, radial-gradient `mask-image`, stacked `mask-composite`.
 * Temperature and tint stay flat low-opacity color overlays and the vignette stays a canvas (both work and are verified); they were
 * built when blend modes were believed not to export.
 *
 * Nothing here changes a file: effects are settings applied when drawing, and Reset removes them.
 */

import { isMotionBlurActive, normalizeMotionBlur, type MotionBlurSettings } from './motionBlur'

export interface LookOverlay {
  color: string
  /** 0 (invisible) .. 0.8 */
  opacity: number
}

/** A look for the whole video footage (not the brand overlays on top of it). 1 = unchanged for multipliers. */
export interface LookSettings {
  /** Which preset filled the sliders, for display only. */
  preset?: string
  /** Exposure in stops (-2 darker .. 2 brighter). */
  exposure: number
  contrast: number
  saturation: number
  /** -1 cool .. 1 warm. */
  temperature: number
  /** -1 green .. 1 magenta. */
  tint: number
  /** Blur in pixels of the 1080p-style frame. */
  blur: number
  /** 0 none .. 1 strong dark edges. */
  vignette: number
  overlay?: LookOverlay
  /**
   * A light leak (the warm film flare of `@remotion/light-leaks`) over the footage, on screen blend. Verified in the real exporter:
   * the draw matches the preview (docs/remotion-upgrade/effects-export-matrix.md). Optional so saved projects restore unchanged.
   */
  lightLeak?: LightLeakSettings
  /** Rotate the colours, degrees -180..180 (CSS hue-rotate). Optional; absent = 0. */
  hue?: number
  /** 0..1 fade to grayscale / to a sepia tone (CSS filters, verified in the exporter). Optional; absent = 0. */
  grayscale?: number
  sepia?: number
  /** 0..1 film grain: seeded noise drawn on a canvas, different on every frame (verified in the exporter). Optional; absent = 0. */
  grain?: number
  /**
   * A stylised footage effect drawn by the official `@remotion/effects` canvas effects on the footage itself (`lookStyleEffects.ts`):
   * an RGB split, retro scanlines or pixelation. Optional so saved projects restore unchanged; absent = none.
   */
  stylize?: StylizeSettings
}

export type StylizeKind = 'rgb-split' | 'scanlines' | 'pixelate'
export interface StylizeSettings {
  kind: StylizeKind
  /** 0..1 strength (maps to pixels of channel split, scanline depth or block size). */
  amount: number
}
export const STYLIZE_KINDS: { id: StylizeKind; label: string }[] = [
  { id: 'rgb-split', label: 'RGB split (glitch)' },
  { id: 'scanlines', label: 'Retro scanlines' },
  { id: 'pixelate', label: 'Pixelate' },
]

export interface LightLeakSettings {
  /** Which leak: the same seed always draws the same shapes. 0..100. */
  seed: number
  /** Rotates the leak's colours, degrees 0..360. */
  hueShift: number
  /** 0..1 how strongly it shows. */
  strength: number
  /** First frame of the main video it plays on, and how many frames it plays (it swells and fades over that time). */
  startFrame: number
  durationInFrames: number
  /**
   * Which renderer draws the leak. Absent or `classic` = the `@remotion/light-leaks` flare every saved project already uses.
   * `effects` = the official `@remotion/effects` `lightLeak()` effect on a solid layer (verified in the real exporter, see
   * `slice-export2.md`). Optional so saved projects restore unchanged.
   */
  engine?: LightLeakEngine
}

export type LightLeakEngine = 'classic' | 'effects'
export const LIGHT_LEAK_ENGINES: { id: LightLeakEngine; label: string }[] = [
  { id: 'classic', label: 'Classic film flare' },
  { id: 'effects', label: 'Remotion effects light leak' },
]

export const DEFAULT_LIGHT_LEAK: LightLeakSettings = { seed: 3, hueShift: 0, strength: 0.6, startFrame: 0, durationInFrames: 60 }

export const NEUTRAL_LOOK: LookSettings = { exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0, blur: 0, vignette: 0 }

/** Effects for one overlay layer (picture, text or button). */
export interface LayerEffects {
  brightness: number
  contrast: number
  saturation: number
  blur: number
  /** A soft colored glow around the layer. */
  glow?: { color: string; amount: number }
  /** A soft dark drop shadow, 0..1. */
  shadow?: number
  /** Motion blur or a trail while the layer moves with keyframes (`@remotion/motion-blur`). Optional so saved projects restore unchanged. */
  motionBlur?: MotionBlurSettings
}

export const NEUTRAL_LAYER_EFFECTS: LayerEffects = { brightness: 1, contrast: 1, saturation: 1, blur: 0 }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, fallback: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback)
const color = (v: unknown, fallback: string) => (typeof v === 'string' && /^#?[0-9a-f]{3,8}$|^rgba?\(|^hsla?\(/i.test(v.trim()) ? v.trim() : fallback)

// ── presets ─────────────────────────────────────────────────────────────────────────────────────────────────
export interface LookPreset {
  id: string
  label: string
  look: Omit<LookSettings, 'preset'>
}

const base = (patch: Partial<LookSettings>): Omit<LookSettings, 'preset'> => ({ ...NEUTRAL_LOOK, ...patch })

/** Film-style looks. They only fill the sliders, which stay fully editable. */
export const LOOK_PRESETS: LookPreset[] = [
  { id: 'cinematic', label: 'Cinematic', look: base({ contrast: 1.12, saturation: 0.9, temperature: 0.15, vignette: 0.45, exposure: -0.1 }) },
  { id: 'vintage', label: 'Vintage', look: base({ contrast: 0.95, saturation: 0.75, temperature: 0.35, tint: 0.08, vignette: 0.4, overlay: { color: '#c9a063', opacity: 0.12 } }) },
  { id: 'bw', label: 'Black and white', look: base({ contrast: 1.12, saturation: 0, vignette: 0.25 }) },
  { id: 'vivid', label: 'Vivid', look: base({ contrast: 1.08, saturation: 1.4 }) },
  { id: 'cool', label: 'Cool', look: base({ temperature: -0.5, saturation: 1.05, contrast: 1.05 }) },
  { id: 'warm', label: 'Warm', look: base({ temperature: 0.5, saturation: 1.08 }) },
  // The Timeline Editor's film looks, approximated with the same sliders (no WebGL here). Same names as its Looks library.
  { id: 'teal-orange', label: 'Teal and orange', look: base({ contrast: 1.15, saturation: 1.2, temperature: 0.2, tint: -0.1, vignette: 0.2, overlay: { color: '#1f7a8c', opacity: 0.08 } }) },
  { id: 'sunset', label: 'Sunset', look: base({ contrast: 1.05, saturation: 1.25, temperature: 0.6, tint: 0.1, overlay: { color: '#ff7a3d', opacity: 0.1 } }) },
  { id: 'cyber', label: 'Cyber', look: base({ contrast: 1.2, saturation: 1.35, temperature: -0.4, tint: 0.35, vignette: 0.25, overlay: { color: '#3a2bff', opacity: 0.1 } }) },
  { id: 'bleach', label: 'Bleach bypass', look: base({ contrast: 1.3, saturation: 0.45, vignette: 0.3, exposure: 0.05 }) },
  { id: 'fuji-chrome', label: 'Fuji Classic Chrome', look: base({ contrast: 1.1, saturation: 0.8, temperature: -0.1, vignette: 0.2 }) },
  { id: 'fuji-portra', label: 'Portra', look: base({ contrast: 0.95, saturation: 0.95, temperature: 0.2, exposure: 0.1, overlay: { color: '#f2c9a0', opacity: 0.06 } }) },
  { id: 'fuji-velvia', label: 'Velvia', look: base({ contrast: 1.15, saturation: 1.55, vignette: 0.15 }) },
  { id: 'ricoh-gr', label: 'High-contrast mono', look: base({ contrast: 1.4, saturation: 0.15, vignette: 0.3, exposure: -0.1 }) },
  { id: 'kodak-gold', label: 'Kodak Gold', look: base({ contrast: 1.0, saturation: 1.1, temperature: 0.45, exposure: 0.05, overlay: { color: '#e8b64a', opacity: 0.09 } }) },
  { id: 'disposable', label: 'Disposable camera', look: base({ contrast: 1.18, saturation: 1.1, temperature: 0.25, tint: 0.1, vignette: 0.5, exposure: 0.15 }) },
  { id: 'cinestill', label: 'CineStill', look: base({ contrast: 1.1, saturation: 1.05, temperature: -0.2, tint: -0.1, vignette: 0.35, overlay: { color: '#ff4d4d', opacity: 0.05 } }) },
]

export function applyLookPreset(id: string): LookSettings | undefined {
  const p = LOOK_PRESETS.find((x) => x.id === id)
  return p ? { ...p.look, preset: p.id } : undefined
}

// ── normalizing saved data ───────────────────────────────────────────────────────────────────────────────────
export function normalizeLook(raw: unknown): LookSettings | undefined {
  if (!isRecord(raw)) return undefined
  const look: LookSettings = {
    exposure: num(raw.exposure, 0, -2, 2),
    contrast: num(raw.contrast, 1, 0.5, 1.8),
    saturation: num(raw.saturation, 1, 0, 2),
    temperature: num(raw.temperature, 0, -1, 1),
    tint: num(raw.tint, 0, -1, 1),
    blur: num(raw.blur, 0, 0, 20),
    vignette: num(raw.vignette, 0, 0, 1),
  }
  if (typeof raw.preset === 'string' && LOOK_PRESETS.some((p) => p.id === raw.preset)) look.preset = raw.preset
  if (isRecord(raw.overlay)) {
    const opacity = num(raw.overlay.opacity, 0, 0, 0.8)
    if (opacity > 0) look.overlay = { color: color(raw.overlay.color, '#000000'), opacity }
  }
  const hue = num(raw.hue, 0, -180, 180)
  if (hue !== 0) look.hue = hue
  const grayscale = num(raw.grayscale, 0, 0, 1)
  if (grayscale > 0) look.grayscale = grayscale
  const sepia = num(raw.sepia, 0, 0, 1)
  if (sepia > 0) look.sepia = sepia
  const grain = num(raw.grain, 0, 0, 1)
  if (grain > 0) look.grain = grain
  if (isRecord(raw.stylize) && (STYLIZE_KINDS as { id: string }[]).some((k) => k.id === raw.stylize.kind)) {
    const amount = num(raw.stylize.amount, 0.5, 0, 1)
    if (amount > 0) look.stylize = { kind: raw.stylize.kind as StylizeKind, amount }
  }
  if (isRecord(raw.lightLeak)) {
    const strength = num(raw.lightLeak.strength, DEFAULT_LIGHT_LEAK.strength, 0, 1)
    if (strength > 0) {
      look.lightLeak = {
        seed: Math.round(num(raw.lightLeak.seed, DEFAULT_LIGHT_LEAK.seed, 0, 100)),
        hueShift: num(raw.lightLeak.hueShift, 0, 0, 360),
        strength,
        startFrame: Math.round(num(raw.lightLeak.startFrame, 0, 0, 360000)),
        durationInFrames: Math.round(num(raw.lightLeak.durationInFrames, DEFAULT_LIGHT_LEAK.durationInFrames, 2, 3600)),
        ...(raw.lightLeak.engine === 'effects' ? { engine: 'effects' as const } : {}),
      }
    }
  }
  return isNeutralLook(look) ? undefined : look
}

export function normalizeLayerEffects(raw: unknown): LayerEffects | undefined {
  if (!isRecord(raw)) return undefined
  const fx: LayerEffects = {
    brightness: num(raw.brightness, 1, 0.2, 2),
    contrast: num(raw.contrast, 1, 0.5, 2),
    saturation: num(raw.saturation, 1, 0, 2),
    blur: num(raw.blur, 0, 0, 20),
  }
  if (isRecord(raw.glow)) {
    const amount = num(raw.glow.amount, 0, 0, 1)
    if (amount > 0) fx.glow = { color: color(raw.glow.color, '#ffffff'), amount }
  }
  const shadow = num(raw.shadow, 0, 0, 1)
  if (shadow > 0) fx.shadow = shadow
  const mb = normalizeMotionBlur(raw.motionBlur)
  if (mb) fx.motionBlur = mb
  return isNeutralLayerEffects(fx) ? undefined : fx
}

// ── neutrality ───────────────────────────────────────────────────────────────────────────────────────────────
export function isNeutralLook(l: LookSettings | undefined): boolean {
  return !l || (l.exposure === 0 && l.contrast === 1 && l.saturation === 1 && l.temperature === 0 && l.tint === 0 && l.blur === 0 && l.vignette === 0 && !(l.overlay && l.overlay.opacity > 0) && !(l.lightLeak && l.lightLeak.strength > 0) && !l.hue && !l.grayscale && !l.sepia && !l.grain && !(l.stylize && l.stylize.amount > 0))
}

export function isNeutralLayerEffects(e: LayerEffects | undefined): boolean {
  return !e || (e.brightness === 1 && e.contrast === 1 && e.saturation === 1 && e.blur === 0 && !e.glow && !e.shadow && !isMotionBlurActive(e.motionBlur))
}

// ── CSS ──────────────────────────────────────────────────────────────────────────────────────────────────────
const r = (n: number) => Math.round(n * 1000) / 1000

/** The CSS `filter` for the footage, or undefined when nothing needs filtering. Exposure is stops: brightness = 2^EV. */
export function lookFilter(look: LookSettings | undefined): string | undefined {
  if (!look) return undefined
  const parts: string[] = []
  if (look.exposure !== 0) parts.push(`brightness(${r(2 ** look.exposure)})`)
  if (look.contrast !== 1) parts.push(`contrast(${r(look.contrast)})`)
  if (look.saturation !== 1) parts.push(`saturate(${r(look.saturation)})`)
  if (look.hue) parts.push(`hue-rotate(${r(look.hue)}deg)`)
  if (look.grayscale) parts.push(`grayscale(${r(look.grayscale)})`)
  if (look.sepia) parts.push(`sepia(${r(look.sepia)})`)
  if (look.blur > 0) parts.push(`blur(${r(look.blur)}px)`)
  return parts.length ? parts.join(' ') : undefined
}

/** The CSS `filter` for one layer, or undefined. */
export function layerEffectsFilter(fx: LayerEffects | undefined): string | undefined {
  if (!fx || isNeutralLayerEffects(fx)) return undefined
  const parts: string[] = []
  if (fx.brightness !== 1) parts.push(`brightness(${r(fx.brightness)})`)
  if (fx.contrast !== 1) parts.push(`contrast(${r(fx.contrast)})`)
  if (fx.saturation !== 1) parts.push(`saturate(${r(fx.saturation)})`)
  if (fx.blur > 0) parts.push(`blur(${r(fx.blur)}px)`)
  if (fx.shadow) parts.push(`drop-shadow(0 ${r(fx.shadow * 8)}px ${r(fx.shadow * 18)}px rgba(0,0,0,0.6))`)
  if (fx.glow) parts.push(`drop-shadow(0 0 ${r(fx.glow.amount * 24)}px ${fx.glow.color})`)
  return parts.length ? parts.join(' ') : undefined
}

export interface LookOverlayLayer {
  key: string
  color: string
}

const rgba = (rgb: [number, number, number], a: number) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${r(a)})`

/**
 * Flat color layers drawn over the footage. Temperature and tint are approximated this way (an overlay of orange or
 * blue, magenta or green at low opacity) because the exporter has no blend modes. Order: temperature, tint, overlay.
 */
export function lookOverlays(look: LookSettings | undefined): LookOverlayLayer[] {
  if (!look) return []
  const out: LookOverlayLayer[] = []
  if (look.temperature !== 0) out.push({ key: 'temperature', color: look.temperature > 0 ? rgba([255, 150, 40], look.temperature * 0.22) : rgba([60, 140, 255], -look.temperature * 0.22) })
  if (look.tint !== 0) out.push({ key: 'tint', color: look.tint > 0 ? rgba([255, 60, 200], look.tint * 0.18) : rgba([60, 220, 110], -look.tint * 0.18) })
  if (look.overlay && look.overlay.opacity > 0) out.push({ key: 'overlay', color: hexWithAlpha(look.overlay.color, look.overlay.opacity) })
  return out
}

/** `#rrggbb` (or `#rgb`) plus an alpha as an rgba() string; other color syntaxes are returned unchanged. */
export function hexWithAlpha(c: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(c.trim())
  if (!m) return c
  const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1]
  const n = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
  return rgba(n, clamp(alpha, 0, 1))
}

/** Stops of the vignette's radial gradient: clear in the middle, dark at the corners. Drawn on a canvas. */
export function vignetteStops(strength: number): { at: number; alpha: number }[] {
  const s = clamp(strength, 0, 1)
  return [
    { at: 0, alpha: 0 },
    { at: 0.55, alpha: 0 },
    { at: 1, alpha: r(0.75 * s) },
  ]
}
