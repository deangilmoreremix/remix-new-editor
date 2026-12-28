/**
 * Lottie animations placed on a personalized video (`settings.lottie`), drawn by @remotion/lottie.
 *
 * A Lottie file is JSON that the customer imports, so it is treated as untrusted input: `validateLottieJson` checks its shape and
 * refuses anything that could reach outside the file - remote images, external font files, expressions (lottie-web evaluates
 * those as JavaScript), SVG data images, oversized files. Only a file that passes is stored; the composition validates again
 * before drawing, so tampered saved settings cannot reach the renderer either.
 *
 * Pure data and functions (no React): unit-tested without a browser. Optional on the settings, so saved projects restore unchanged.
 */
import { normalizeKeyframes, type LayerKeyframe } from './keyframes'
import { normalizeMotionBlur, type MotionBlurSettings } from './motionBlur'
import type { PreviewAnimationId } from './types'

/** Largest Lottie file accepted, in bytes of JSON text (a few hundred KB covers real UI animations; photos belong on image layers). */
export const MAX_LOTTIE_BYTES = 400_000
/** Most clips on a project, and the most JSON they may add up to. */
export const MAX_LOTTIE_CLIPS = 4
export const MAX_LOTTIE_TOTAL_BYTES = 1_000_000
const MAX_DEPTH = 48
const MAX_NODES = 150_000
const MAX_LAYERS = 400
const MAX_DIMENSION = 8192
const MAX_FRAMES = 36_000

export interface LottieAnimationJson {
  fr: number
  ip: number
  op: number
  w: number
  h: number
  layers: unknown[]
  [key: string]: unknown
}

export interface LottieMeta {
  width: number
  height: number
  fps: number
  /** Frames the animation runs for (op - ip). */
  frames: number
  layers: number
  /** Seconds at the animation's own frame rate. */
  seconds: number
  name?: string
}

export type LottieValidation = { ok: true; data: LottieAnimationJson; meta: LottieMeta; bytes: number } | { ok: false; error: string }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const SAFE_DATA_IMAGE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i

/**
 * Checks a parsed or textual Lottie animation. Returns the data (a plain deep copy that lottie-web may mutate freely) and its
 * measurements, or a plain-language reason it was refused.
 */
export function validateLottieJson(input: unknown): LottieValidation {
  let parsed: unknown = input
  let bytes = 0
  if (typeof input === 'string') {
    bytes = input.length
    if (bytes > MAX_LOTTIE_BYTES) return { ok: false, error: `This Lottie file is too large (${Math.round(bytes / 1000)} KB). The limit is ${Math.round(MAX_LOTTIE_BYTES / 1000)} KB.` }
    try {
      parsed = JSON.parse(input)
    } catch {
      return { ok: false, error: 'This file is not valid JSON. Export the animation as Lottie JSON (not .lottie or GIF).' }
    }
  } else {
    try {
      bytes = JSON.stringify(input)?.length ?? 0
    } catch {
      return { ok: false, error: 'The animation data could not be read.' }
    }
    if (bytes > MAX_LOTTIE_BYTES) return { ok: false, error: `This Lottie animation is too large (${Math.round(bytes / 1000)} KB). The limit is ${Math.round(MAX_LOTTIE_BYTES / 1000)} KB.` }
  }
  if (!isRecord(parsed)) return { ok: false, error: 'This is not a Lottie animation (expected a JSON object).' }
  const d = parsed
  if (!fin(d.fr) || d.fr < 1 || d.fr > 120) return { ok: false, error: 'Missing or invalid frame rate ("fr" must be 1 to 120).' }
  if (!fin(d.w) || !fin(d.h) || d.w < 1 || d.h < 1 || d.w > MAX_DIMENSION || d.h > MAX_DIMENSION) return { ok: false, error: 'Missing or invalid size ("w" and "h" must be 1 to 8192).' }
  if (!fin(d.ip) || !fin(d.op) || d.op <= d.ip) return { ok: false, error: 'Missing or invalid frame range ("ip" and "op").' }
  const frames = d.op - d.ip
  if (frames > MAX_FRAMES) return { ok: false, error: 'This animation is too long.' }
  if (!Array.isArray(d.layers) || d.layers.length === 0) return { ok: false, error: 'This animation has no layers.' }
  if (d.layers.length > MAX_LAYERS) return { ok: false, error: 'This animation has too many layers.' }
  for (const layer of d.layers) {
    if (!isRecord(layer) || !fin(layer.ty) || !Number.isInteger(layer.ty) || layer.ty < 0 || layer.ty > 15) return { ok: false, error: 'This animation has a layer of an unknown type.' }
  }

  // Resources outside the file: images by URL or path, fonts by URL, and anything that is not a plain embedded raster picture.
  if (d.assets !== undefined) {
    if (!Array.isArray(d.assets)) return { ok: false, error: 'The animation\'s "assets" are malformed.' }
    for (const a of d.assets) {
      if (!isRecord(a)) return { ok: false, error: 'The animation\'s "assets" are malformed.' }
      if (typeof a.u === 'string' && a.u.trim() !== '') return { ok: false, error: 'This animation loads pictures from a folder or web address. Use a file with the pictures embedded, or one without pictures.' }
      if (typeof a.p === 'string' && a.p.trim() !== '' && !SAFE_DATA_IMAGE.test(a.p.trim())) {
        const remote = /^(https?:)?\/\//i.test(a.p.trim())
        return { ok: false, error: remote ? 'This animation loads a picture from the web, which is not allowed.' : 'This animation uses a picture that is not an embedded PNG, JPEG, WebP or GIF.' }
      }
    }
  }
  if (isRecord(d.fonts) && Array.isArray(d.fonts.list)) {
    for (const f of d.fonts.list) {
      if (isRecord(f) && ((typeof f.fPath === 'string' && f.fPath.trim() !== '') || (typeof f.fOrigin === 'string' && f.fOrigin !== 'n' && f.fOrigin !== ''))) return { ok: false, error: 'This animation loads a font file from the web, which is not allowed. Convert the text to shapes first.' }
    }
  }

  // Whole-tree scan: expressions (lottie-web runs a string "x" as JavaScript), prototype keys, runaway size.
  let nodes = 0
  const stack: Array<{ v: unknown; depth: number }> = [{ v: d, depth: 0 }]
  while (stack.length) {
    const { v, depth } = stack.pop() as { v: unknown; depth: number }
    if (++nodes > MAX_NODES) return { ok: false, error: 'This animation is too complex.' }
    if (depth > MAX_DEPTH) return { ok: false, error: 'This animation is nested too deeply.' }
    if (Array.isArray(v)) {
      for (const item of v) if (typeof item === 'object' && item !== null) stack.push({ v: item, depth: depth + 1 })
      continue
    }
    if (!isRecord(v)) continue
    for (const key of Object.keys(v)) {
      if (FORBIDDEN_KEYS.has(key)) return { ok: false, error: 'This animation contains reserved names and was refused.' }
      const value = v[key]
      if (key === 'x' && typeof value === 'string') return { ok: false, error: 'This animation uses expressions (scripts). Bake or remove the expressions in your animation tool and export again.' }
      if (typeof value === 'string' && /^\s*(javascript|vbscript):/i.test(value)) return { ok: false, error: 'This animation contains a script link and was refused.' }
      if (typeof value === 'object' && value !== null) stack.push({ v: value, depth: depth + 1 })
    }
  }

  // A plain deep copy: what is stored and handed to lottie-web is exactly the data that was checked.
  const data = JSON.parse(JSON.stringify(d)) as LottieAnimationJson
  return {
    ok: true,
    data,
    bytes,
    meta: { width: data.w, height: data.h, fps: data.fr, frames, layers: data.layers.length, seconds: Math.round((frames / data.fr) * 100) / 100, name: typeof data.nm === 'string' ? data.nm.slice(0, 80) : undefined },
  }
}

// ── compatibility: what has been checked in a real export ─────────────────────────────────────────────────────
export interface LottieCompat {
  /** True only when no feature outside the checked list was found. */
  verified: boolean
  /** Plain-language names of the features that were NOT checked in a real exported video (they may render wrongly). */
  unverified: string[]
}

/**
 * Lists the parts of an animation that have not been confirmed to look the same in the downloaded video. Linear gradient
 * fills, add masks, alpha mattes, merge/trim paths, pre-compositions, time remap, normal and blend mode 10 layers and text
 * with embedded glyphs were rendered through the real export and matched the preview. Everything else is reported here and
 * the panel must not call such an animation export-compatible.
 */
export function lottieCompat(data: LottieAnimationJson): LottieCompat {
  const found = new Set<string>()
  const assets = Array.isArray((data as { assets?: unknown }).assets) ? ((data as { assets: unknown[] }).assets) : []
  const layerLists: unknown[][] = [data.layers as unknown[]]
  for (const a of assets) {
    if (!isRecord(a)) continue
    if (Array.isArray(a.layers)) layerLists.push(a.layers)
    else if (typeof a.p === 'string' && a.p !== '') found.add('embedded pictures')
  }
  const chars = Array.isArray((data as { chars?: unknown }).chars) ? ((data as { chars: unknown[] }).chars).length : 0
  const walkShapes = (items: unknown): void => {
    if (!Array.isArray(items)) return
    for (const it of items) {
      if (!isRecord(it)) continue
      if (it.ty === 'gf' && it.t !== 1) found.add('radial gradients')
      if (it.ty === 'gs') found.add('gradient strokes')
      if (Array.isArray(it.it)) walkShapes(it.it)
    }
  }
  for (const list of layerLists) {
    for (const l of list) {
      if (!isRecord(l)) continue
      if (l.ddd === 1) found.add('3D layers')
      if (Array.isArray(l.ef) && l.ef.length) found.add('layer effects')
      if (fin(l.bm) && l.bm !== 0 && l.bm !== 10) found.add('blend modes')
      if (fin(l.tt) && l.tt !== 1) found.add('luma and inverted mattes')
      if (l.ty === 5 && chars === 0) found.add('text without embedded glyphs')
      if (l.ty === 2) found.add('embedded pictures')
      if (Array.isArray(l.masksProperties)) {
        for (const m of l.masksProperties) if (isRecord(m) && ((m.mode !== undefined && m.mode !== 'a' && m.mode !== 'n') || m.inv === true)) found.add('subtract, intersect or inverted masks')
      }
      walkShapes(l.shapes)
    }
  }
  const unverified = [...found].sort()
  return { verified: unverified.length === 0, unverified }
}

// ── the clip placed on the video ─────────────────────────────────────────────────────────────────────────────
export interface LottieClip {
  id: string
  /** File name or title shown in the editor. */
  name: string
  /** The validated animation. */
  data: LottieAnimationJson
  visible: boolean
  /** Centre as 0..1 fractions of the frame, and width as a fraction of the frame width (height follows the animation's own ratio). */
  x: number
  y: number
  width: number
  rotation: number
  opacity: number
  /** Playback speed 0.25..4 (1 = the animation's own speed). */
  speed: number
  /** Repeat until the end frame. */
  loop: boolean
  startFrame: number
  endFrame?: number
  /** Entrance for the whole clip. */
  animation: PreviewAnimationId
  /** Drawn above the text layers. */
  front?: boolean
  /** The customer locked it: never dragged, resized, rotated, aligned or auto-placed until unlocked. Optional so saved projects restore unchanged. */
  locked?: boolean
  /** Values the clip takes at chosen moments (move, size, fade, tilt); same model as the other layers. Optional. */
  keyframes?: LayerKeyframe[]
  /** Motion blur or a trail while the clip moves (keyframes). Optional; absent = none. */
  motionBlur?: MotionBlurSettings
  /** Brand colours: original fill/stroke colour (#rrggbb) -> replacement. Optional; absent = the animation's own colours. */
  colors?: Record<string, string>
}

// ── brand colour customisation ───────────────────────────────────────────────────────────────────────────────
export const MAX_LOTTIE_COLORS = 12
const HEX6 = /^#[0-9a-f]{6}$/i
const toHex = (c: number) => Math.round(clamp(c, 0, 1) * 255).toString(16).padStart(2, '0')
const rgbHex = (k: unknown): string | null => (Array.isArray(k) && k.length >= 3 && k.slice(0, 3).every(fin) ? `#${toHex(k[0] as number)}${toHex(k[1] as number)}${toHex(k[2] as number)}` : null)
const hexRgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]

/** Visits every solid fill/stroke colour property (`ty` "fl" / "st", value `c`) in layers and pre-composition assets. */
function eachSolidColor(data: LottieAnimationJson, visit: (arr: number[]) => void): void {
  const walkProp = (c: unknown) => {
    if (!isRecord(c)) return
    if (c.a === 1 && Array.isArray(c.k)) {
      for (const kf of c.k) if (isRecord(kf)) { if (Array.isArray(kf.s)) visit(kf.s as number[]); if (Array.isArray(kf.e)) visit(kf.e as number[]) }
    } else if (Array.isArray(c.k)) visit(c.k as number[])
  }
  const walkShapes = (items: unknown) => {
    if (!Array.isArray(items)) return
    for (const it of items) {
      if (!isRecord(it)) continue
      if (it.ty === 'fl' || it.ty === 'st') walkProp(it.c)
      if (Array.isArray(it.it)) walkShapes(it.it)
    }
  }
  const walkLayers = (layers: unknown) => { if (Array.isArray(layers)) for (const l of layers) if (isRecord(l)) walkShapes(l.shapes) }
  walkLayers(data.layers)
  if (Array.isArray((data as { assets?: unknown }).assets)) for (const a of (data as { assets: unknown[] }).assets) if (isRecord(a)) walkLayers(a.layers)
}

/** The distinct solid fill/stroke colours of an animation, as #rrggbb, in order of first use (gradients are not listed). */
export function lottieColors(data: LottieAnimationJson): string[] {
  const seen: string[] = []
  eachSolidColor(data, (arr) => { const h = rgbHex(arr); if (h && !seen.includes(h) && seen.length < MAX_LOTTIE_COLORS) seen.push(h) })
  return seen
}

/** A copy of the animation with the mapped solid colours replaced (alpha kept). Unmapped colours and everything else stay as they were. */
export function recolorLottie(data: LottieAnimationJson, map: Record<string, string> | undefined): LottieAnimationJson {
  const entries = Object.entries(map ?? {}).filter(([a, b]) => HEX6.test(a) && HEX6.test(b) && a.toLowerCase() !== b.toLowerCase())
  if (!entries.length) return data
  const lookup = new Map(entries.map(([a, b]) => [a.toLowerCase(), b.toLowerCase()]))
  const copy = JSON.parse(JSON.stringify(data)) as LottieAnimationJson
  eachSolidColor(copy, (arr) => {
    const h = rgbHex(arr)
    const to = h ? lookup.get(h) : undefined
    if (to) { const [r, g, b] = hexRgb(to); arr[0] = r; arr[1] = g; arr[2] = b }
  })
  return copy
}

function normalizeColorMap(raw: unknown): Record<string, string> | undefined {
  if (!isRecord(raw)) return undefined
  const out: Record<string, string> = {}
  for (const [from, to] of Object.entries(raw).slice(0, MAX_LOTTIE_COLORS)) {
    if (typeof to === 'string' && HEX6.test(from) && HEX6.test(to) && from.toLowerCase() !== to.toLowerCase()) out[from.toLowerCase()] = to.toLowerCase()
  }
  return Object.keys(out).length ? out : undefined
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const num = (v: unknown, fallback: number, lo: number, hi: number) => (fin(v) ? clamp(v, lo, hi) : fallback)
const ANIMS: PreviewAnimationId[] = ['none', 'fade', 'slide-up', 'slide-down', 'slide-left', 'pop']

export function defaultLottieClip(id: string, name: string, data: LottieAnimationJson, over: Partial<LottieClip> = {}): LottieClip {
  return { id, name: name.slice(0, 80), data, visible: true, x: 0.5, y: 0.5, width: 0.4, rotation: 0, opacity: 1, speed: 1, loop: true, startFrame: 0, animation: 'fade', ...over }
}

/** Reads saved clips; any clip whose animation fails validation is dropped. Returns undefined when nothing valid remains. */
export function normalizeLottieClips(raw: unknown): LottieClip[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: LottieClip[] = []
  const seen = new Set<string>()
  let total = 0
  for (const r of raw.slice(0, MAX_LOTTIE_CLIPS)) {
    if (!isRecord(r) || typeof r.id !== 'string' || !r.id || seen.has(r.id)) continue
    const v = validateLottieJson(r.data)
    if (!v.ok) continue
    total += v.bytes
    if (total > MAX_LOTTIE_TOTAL_BYTES) break
    seen.add(r.id)
    const clip = defaultLottieClip(r.id, typeof r.name === 'string' && r.name ? r.name : 'Lottie', v.data, {
      visible: r.visible !== false,
      x: num(r.x, 0.5, -0.5, 1.5),
      y: num(r.y, 0.5, -0.5, 1.5),
      width: num(r.width, 0.4, 0.02, 2),
      rotation: num(r.rotation, 0, -180, 180),
      opacity: num(r.opacity, 1, 0, 1),
      speed: num(r.speed, 1, 0.25, 4),
      loop: r.loop !== false,
      startFrame: Math.round(num(r.startFrame, 0, 0, 360000)),
      animation: ANIMS.includes(r.animation as PreviewAnimationId) ? (r.animation as PreviewAnimationId) : 'fade',
    })
    if (fin(r.endFrame)) clip.endFrame = Math.max(clip.startFrame, Math.round(clamp(r.endFrame, 0, 360000)))
    if (r.front === true) clip.front = true
    if (r.locked === true) clip.locked = true
    const kfs = normalizeKeyframes(r.keyframes)
    if (kfs) clip.keyframes = kfs
    const mb = normalizeMotionBlur(r.motionBlur)
    if (mb) clip.motionBlur = mb
    const colors = normalizeColorMap(r.colors)
    if (colors) clip.colors = colors
    out.push(clip)
  }
  return out.length ? out : undefined
}

/** The clip's box height in px for a given width, from the animation's own aspect ratio. */
export function lottieBoxPx(clip: Pick<LottieClip, 'width' | 'data'>, compW: number): { width: number; height: number } {
  const w = Math.max(1, Math.round(clip.width * compW))
  return { width: w, height: Math.max(1, Math.round((w * clip.data.h) / clip.data.w)) }
}

/**
 * Frames the clip plays for at its speed (one pass), in composition frames. At 30 fps composition and a 24 fps animation of 48 frames
 * at speed 1 this is 60.
 */
export function lottiePassFrames(clip: Pick<LottieClip, 'data' | 'speed'>, compFps: number): number {
  const seconds = (clip.data.op - clip.data.ip) / clip.data.fr / Math.max(0.01, clip.speed)
  return Math.max(1, Math.round(seconds * compFps))
}

let counter = 0
export function nextLottieId(existing: readonly Pick<LottieClip, 'id'>[]): string {
  const used = new Set(existing.map((c) => c.id))
  for (;;) {
    const id = `lottie-${++counter}`
    if (!used.has(id)) return id
  }
}
