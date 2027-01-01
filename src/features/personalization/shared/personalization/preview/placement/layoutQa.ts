/**
 * Layout Quality Check: the detectors, the 0-100 score and the safe corrections that the placement-based check
 * (`quality.ts`) and the readability checks (`a11y.ts`) do not cover. Pure: no React, no DOM, no network.
 *
 * Added here (everything else a business-video layout can get wrong is already detected by `quality.ts`):
 *  - `text-too-small`      a text layer drawn smaller than a phone viewer can read (measured px against the composition).
 *  - `missing-glyphs`      characters the text's font (and the system fallbacks) cannot draw, so they would show as empty boxes.
 *  - `platform-safe-area`  text or a logo inside the selected social app's own UI area (TikTok / Reels / Shorts / feed).
 *  - `low-contrast`        already detected from sampled footage in `quality.ts`; here it gets a correction.
 *
 * Every issue carries a plain explanation and a suggested fix (`issueHelp`). Corrections never touch a locked layer or one the
 * customer placed by hand (`placementSource: 'manual'`), and the score never silently blocks export.
 */
import { layerBoxMetrics } from '../../guided/overlayGeometry'
import { contractFor } from '../mediaRoles'
import { SCRIM_FLOOR_MAX, hasTextScrim, peakFromLuminance, scrimAlphaOverBox, scrimForBox, withScrimFloor } from '../scrim'
import { boxOf, samplesFor, visibleSeconds } from './engine'
import { contrastRatio, hexLuminance, regionCellLuminances } from './geometry'
import type { PlacementInput, PlacementLayer, PxRect, QualityIssue, QualityIssueCode, QualityReport } from './types'
import type { PreviewLayer } from '../types'

/** Smallest text a phone viewer reads comfortably, as a share of the SHORTER side of the composition (1080 px -> 24 px). */
export const MIN_TEXT_PX_RATIO = 0.022
/** Contrast the readability check asks for (WCAG large-text bar, the same as the sampled check). */
export const MIN_CONTRAST_RATIO = 3
const MAX_LINES = 3

export const minReadableTextPx = (width: number, height: number): number => Math.round(Math.min(width, height) * MIN_TEXT_PX_RATIO)

/** Layers a correction may change on its own. */
export function mayAutoCorrect(layer: PreviewLayer): boolean {
  return !layer.locked && layer.placementSource !== 'manual'
}

// ── help text ───────────────────────────────────────────────────────────────

const HELP: Partial<Record<QualityIssueCode, { why: string; fix: string }>> = {
  'text-too-small': { why: 'Text this small is hard to read on a phone.', fix: 'Make the text larger, or shorten it so it can be larger.' },
  'missing-glyphs': { why: 'Some characters are not in the font or any fallback, so the video would draw empty boxes.', fix: 'Remove those characters or choose a font that supports the language.' },
  'platform-safe-area': { why: 'The social app covers this part of the frame with its own buttons and captions.', fix: 'Move the layer inside the safe area.' },
  'low-contrast': { why: 'Light text on light footage (or dark on dark) is hard to read.', fix: 'Add a soft dark band behind the text, or switch to a colour that is clearer on every part of the footage behind it. The correction never makes text harder to read.' },
  'text-contrast-bright': { why: 'On bright footage this colour may be hard to read.', fix: 'Add a stronger soft band behind the text. The text colour is not changed.' },
  'design-collision': { why: 'Text inside a design runs into other text or a layer you placed, as measured on the preview.', fix: 'Move your text layer clear of the design (one click moves it by the smallest amount that clears it, and can be undone), shorten the text, or pick a different design or video shape. Nothing inside a design is changed.' },
  'text-overflow': { why: 'Too many lines of text crowd the picture.', fix: 'Shorten the text or make it a little smaller.' },
  'off-frame': { why: 'Part of the layer is cut off by the edge of the video, or sits inside the 2% safe margin along it.', fix: 'Move it back inside the frame.' },
  'overlay-collision': { why: 'Two layers are drawn on top of each other.', fix: 'Move one of them.' },
  'text-over-subject': { why: 'The text covers the main subject of the footage.', fix: 'Move the text off the subject.' },
  'media-over-subject': { why: 'The picture covers the main subject of the footage.', fix: 'Move the picture off the subject.' },
  'missing-media': { why: 'The layer has no usable image.', fix: 'Add an image or hide the layer.' },
  'duplicate-text': { why: 'Two layers say the same thing.', fix: 'Remove one of them if that is not intended.' },
  'reading-speed': { why: 'Viewers need a little longer to read this.', fix: 'Show it for longer.' },
  'overlay-crowded': { why: 'Too many pictures compete for attention.', fix: 'Hide one or use a smaller style.' },
}

/** Plain-language explanation and suggested fix for an issue, for any issue code. */
export function issueHelp(code: QualityIssueCode): { why: string; fix: string } {
  return HELP[code] ?? { why: 'This could not be fully checked automatically.', fix: 'Look at the preview and decide.' }
}

// ── missing glyphs ──────────────────────────────────────────────────────────

/** Answers: does a font in this stack draw a real glyph for the character? `null` = cannot tell here (no canvas). */
export type GlyphProbe = (char: string, fontFamily: string) => boolean | null

const SKIP_GLYPH = /^[\s\p{Cc}\p{Cf}\p{Zs}\p{Zl}\p{Zp}\p{Mn}]$/u

/** The distinct characters of `text` the probe says cannot be drawn. A probe that cannot tell reports nothing (never a false alarm). */
export function findMissingGlyphs(text: string, fontFamily: string, probe: GlyphProbe): string[] {
  const missing = new Set<string>()
  const seen = new Set<string>()
  for (const ch of Array.from(text.normalize('NFC'))) {
    if (seen.has(ch) || SKIP_GLYPH.test(ch)) continue
    seen.add(ch)
    if (probe(ch, fontFamily) === false) missing.add(ch)
  }
  return [...missing]
}

let probeCanvas: CanvasRenderingContext2D | null | undefined
const glyphMemo = new Map<string, boolean | null>()
function ctx2d(): CanvasRenderingContext2D | null {
  if (probeCanvas !== undefined) return probeCanvas
  try {
    probeCanvas = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  } catch { probeCanvas = null }
  return probeCanvas
}
function ink(c: CanvasRenderingContext2D, ch: string, family: string): string | null {
  try {
    c.canvas.width = 48; c.canvas.height = 48
    c.clearRect(0, 0, 48, 48)
    c.fillStyle = '#000'; c.font = `32px ${family}`; c.textBaseline = 'middle'
    c.fillText(ch, 4, 24)
    const d = c.getImageData(0, 0, 48, 48).data
    let s = ''
    for (let i = 3; i < d.length; i += 4 * 3) s += d[i] > 40 ? '1' : '0'
    return s
  } catch { return null }
}
/**
 * Browser probe: a character is missing when it draws exactly like a code point no font has (U+10FFFE), which every browser shows as the
 * "no glyph" box. Returns null (cannot tell) without a canvas (tests, SSR). Results are cached per font + character.
 */
export const canvasGlyphProbe: GlyphProbe = (ch, family) => {
  const k = `${family}\u0001${ch}`
  const hit = glyphMemo.get(k)
  if (hit !== undefined) return hit
  const c = ctx2d()
  let out: boolean | null = null
  if (c) {
    const tofu = ink(c, '\u{10FFFE}', family)
    const mine = ink(c, ch, family)
    out = tofu === null || mine === null || !tofu.includes('1') ? null : mine !== tofu
  }
  glyphMemo.set(k, out)
  return out
}

// ── detectors ───────────────────────────────────────────────────────────────

export interface QaOptions {
  /** Font family the text is drawn with, per layer (resolved by the caller). Default: sans-serif. */
  fontFor?: (layer: PreviewLayer) => string
  glyphProbe?: GlyphProbe
  /** The selected platform's UI zone as fractions of the frame (see intelligence/safeZones). */
  platformZone?: { id: string; label: string; top: number; bottom: number; left: number; right: number } | null
}

function window(input: PlacementInput, l: PlacementLayer): { tStart: number; tEnd: number } {
  const [tStart, tEnd] = visibleSeconds(l.layer, input.fps, input.durationInFrames, input.endCardStartFrame)
  return { tStart, tEnd }
}

/** Issues from the extra detectors. Hidden, empty, locked-design layers are skipped exactly as `evaluateLayoutQuality` skips them. */
export function detectLayoutIssues(input: PlacementInput, opts: QaOptions = {}): QualityIssue[] {
  const { width, height } = input
  const issues: QualityIssue[] = []
  const minPx = minReadableTextPx(width, height)
  for (const l of input.layers) {
    if (!l.layer.visible || l.layer.kind === 'design') continue
    const contract = contractFor(l.role)
    const isImage = l.role === 'logo' || l.role === 'product-image' || l.role === 'service-image'
    const drawn = isImage ? (l.imageUrl ?? '').trim() !== '' : Boolean(l.text.trim())
    if (!drawn) continue
    const box = boxOf(l.layer, l.text, l.layer.x, l.layer.y, width, height, l.imageAspect, input.brandFonts)
    const w = window(input, l)

    if (l.text.trim()) {
      const m = layerBoxMetrics(l.layer, width, height, l.text, input.brandFonts)
      if (m.fontSizePx > 0 && m.fontSizePx < minPx) {
        issues.push({ code: 'text-too-small', severity: 'adjust', layerId: l.layer.id, ...w, fixable: false,
          message: `${contract.label} is drawn at ${Math.round(m.fontSizePx)} px, below the ${minPx} px that is comfortable to read.` })
      }
      if (opts.glyphProbe) {
        const bad = findMissingGlyphs(l.text, opts.fontFor?.(l.layer) ?? 'sans-serif', opts.glyphProbe)
        if (bad.length) {
          issues.push({ code: 'missing-glyphs', severity: 'adjust', layerId: l.layer.id, ...w, fixable: false,
            message: `${contract.label} has ${bad.length} character${bad.length === 1 ? '' : 's'} the font cannot draw (${bad.slice(0, 4).join(' ')}${bad.length > 4 ? ' …' : ''}); they would show as empty boxes.` })
        }
      }
    }

    const z = opts.platformZone
    if (z && contract.clampToSafeArea) {
      const sides: string[] = []
      if (box.top < z.top * height - 1) sides.push('top')
      if (box.top + box.height > height - z.bottom * height + 1) sides.push('bottom')
      if (box.left < z.left * width - 1) sides.push('left')
      if (box.left + box.width > width - z.right * width + 1) sides.push('right')
      if (sides.length) {
        issues.push({ code: 'platform-safe-area', severity: 'review', layerId: l.layer.id, ...w, fixable: false,
          message: `${contract.label} reaches the ${sides.join(' and ')} area ${z.label} uses for its own buttons and captions.` })
      }
    }
  }
  return issues
}

// ── score ───────────────────────────────────────────────────────────────────

const PENALTY = { critical: 35, adjust: 10, review: 2 } as const

/**
 * 0-100 layout quality score. Every unresolved issue costs points by severity (critical 35, adjust 10, review 2); repeated issues of
 * the same kind on the same layer count once, so one long name does not take the score to zero. A clean layout is 100.
 */
export function layoutQualityScore(issues: readonly QualityIssue[]): number {
  const seen = new Set<string>()
  let lost = 0
  for (const i of issues) {
    const key = `${i.code}|${i.layerId ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    lost += PENALTY[i.severity]
  }
  return Math.max(0, Math.min(100, 100 - lost))
}

export type QualityBand = 'excellent' | 'good' | 'fair' | 'poor'
export function scoreBand(score: number): QualityBand {
  return score >= 90 ? 'excellent' : score >= 75 ? 'good' : score >= 50 ? 'fair' : 'poor'
}

/** Adds extra issues to a report, recomputes its status and score. Never sets `blocksExport` (only critical rendering failures do). */
export function withLayoutQa(report: QualityReport, extra: readonly QualityIssue[]): QualityReport {
  const issues = extra.length ? [...report.issues, ...extra] : [...report.issues]
  const hasAdjust = issues.some((i) => i.severity === 'adjust' || i.severity === 'critical')
  const hasReview = issues.some((i) => i.severity === 'review')
  const status = hasAdjust ? 'needs-adjustment' : hasReview ? 'review-required' : report.status
  return { ...report, issues, status: report.status === 'needs-adjustment' ? 'needs-adjustment' : status, score: layoutQualityScore(issues) }
}

/**
 * Severe unresolved problems that deserve a warning before export (the export still runs when the customer confirms): any critical
 * issue, any text that is unreadable (contrast, size, missing glyphs) or cut off by the frame. Returns the messages to show.
 */
export function severeBeforeExport(report: QualityReport): QualityIssue[] {
  const SEVERE: ReadonlySet<QualityIssueCode> = new Set(['low-contrast', 'text-too-small', 'missing-glyphs', 'off-frame'])
  return (report?.issues ?? []).filter((i) => i.severity === 'critical' || (i.severity === 'adjust' && SEVERE.has(i.code)))
}

// ── corrections ─────────────────────────────────────────────────────────────

export interface Correction { layerId: string; patch: Partial<PreviewLayer> }

function layerById(input: PlacementInput, id: string | undefined): PlacementLayer | undefined {
  return input.layers.find((l) => l.layer.id === id)
}

function fitsFrame(box: PxRect, width: number, height: number, margin = 0.02): boolean {
  return box.left >= width * margin - 1 && box.top >= height * margin - 1 && box.left + box.width <= width * (1 - margin) + 1 && box.top + box.height <= height * (1 - margin) + 1
}

/** Scale text up until it is readable, if it still fits the frame and the line limit. Null = no safe correction. */
export function fixTextTooSmall(issue: QualityIssue, input: PlacementInput): Correction | null {
  const l = layerById(input, issue.layerId)
  if (!l || !l.text.trim() || !mayAutoCorrect(l.layer)) return null
  const { width, height } = input
  const minPx = minReadableTextPx(width, height)
  let scale = l.layer.scale
  for (let i = 0; i < 24; i += 1) {
    const m = layerBoxMetrics({ ...l.layer, scale }, width, height, l.text, input.brandFonts)
    if (m.fontSizePx >= minPx) break
    scale *= 1.1
  }
  scale = Math.ceil(scale * 1000) / 1000
  if (scale <= l.layer.scale || scale > 1) return null
  const m = layerBoxMetrics({ ...l.layer, scale }, width, height, l.text, input.brandFonts)
  const lines = m.lines?.length ?? Math.round(m.heightPx / Math.max(1, m.fontSizePx * 1.15))
  const box = boxOf({ ...l.layer, scale }, l.text, l.layer.x, l.layer.y, width, height, l.imageAspect, input.brandFonts)
  if (m.fontSizePx < minPx || lines > MAX_LINES || !fitsFrame(box, width, height)) return null
  return { layerId: l.layer.id, patch: { scale } }
}

/**
 * Worst contrast of a text colour against EVERY measured cell of the footage behind the box (not their mean: busy footage has bright and
 * dark cells in one box, and the mean hides the cell the text is lost on), with the scrim credited exactly as it is drawn
 * (adaptive strength, raised to `scrimFloor`). Null when nothing could be measured.
 */
export function worstCellContrast(l: PlacementLayer, input: PlacementInput, color: string, scrimFloor?: number | null): number | null {
  const { width, height } = input
  const box = boxOf(l.layer, l.text, l.layer.x, l.layer.y, width, height, l.imageAspect, input.brandFonts)
  const samples = samplesFor(input.samples, visibleSeconds(l.layer, input.fps, input.durationInFrames, input.endCardStartFrame))
  const band = scrimForBox(box, width, height)
  const lt = hexLuminance(color)
  const scrims = hasTextScrim(l.layer.kind)
  let worst: number | null = null
  for (const s of samples) {
    for (const lum of regionCellLuminances(s, box, width, height)) {
      const alpha = scrims ? scrimAlphaOverBox(band, box, withScrimFloor(peakFromLuminance(lum, lt), scrimFloor)) : 0
      const ratio = contrastRatio(lt, lum * (1 - alpha))
      if (worst === null || ratio < worst) worst = ratio
    }
  }
  return worst
}

/** Scrim floors a correction may ask for, mildest first. */
const SCRIM_FLOORS = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, SCRIM_FLOOR_MAX] as const

/**
 * Readability correction. It can never make text harder to read:
 *  - a colour is switched only when its worst measured cell clears the bar AND beats the current colour's worst cell, so near-black text is
 *    never chosen over dark or busy footage (the mean luminance can look bright while one dark cell swallows it);
 *  - otherwise light text gets the soft dark band (the scrim the render already draws) raised to the smallest strength that clears the bar;
 *  - if neither reaches the bar there is no correction (the customer moves the text instead).
 */
export function fixLowContrast(issue: QualityIssue, input: PlacementInput): Correction | null {
  const l = layerById(input, issue.layerId)
  if (!l || !l.text.trim() || !mayAutoCorrect(l.layer) || !input.samples.length) return null
  const current = l.layer.color ?? input.textColor
  const now = worstCellContrast(l, input, current, l.layer.scrimStrength)
  if (now === null || now >= MIN_CONTRAST_RATIO) return null
  let best: { color: string; ratio: number } | null = null
  for (const color of ['#ffffff', '#111111']) {
    const ratio = worstCellContrast(l, input, color, l.layer.scrimStrength)
    if (ratio !== null && (!best || ratio > best.ratio)) best = { color, ratio }
  }
  if (best && best.ratio >= MIN_CONTRAST_RATIO && best.ratio >= now + 0.5) return { layerId: l.layer.id, patch: { color: best.color } }
  // Colour cannot fix it: a stronger band behind LIGHT text can (dark text gets no band; it would only darken what it sits on).
  if (hexLuminance(current) >= 0.3 && hasTextScrim(l.layer.kind)) {
    const have = l.layer.scrimStrength ?? 0
    for (const floor of SCRIM_FLOORS) {
      if (floor <= have) continue
      const ratio = worstCellContrast(l, input, current, floor)
      if (ratio !== null && ratio >= MIN_CONTRAST_RATIO && ratio > now) return { layerId: l.layer.id, patch: { scrimStrength: floor } }
    }
  }
  return null
}

/** Move a layer inside the selected platform's safe area by the smallest shift (null when it cannot fit or may not be moved). */
export function fixPlatformSafeArea(issue: QualityIssue, input: PlacementInput, zone: NonNullable<QaOptions['platformZone']>): Correction | null {
  const l = layerById(input, issue.layerId)
  if (!l || !mayAutoCorrect(l.layer)) return null
  const { width, height } = input
  const box = boxOf(l.layer, l.text, l.layer.x, l.layer.y, width, height, l.imageAspect, input.brandFonts)
  const left = zone.left * width, right = width - zone.right * width, top = zone.top * height, bottom = height - zone.bottom * height
  if (box.width > right - left || box.height > bottom - top) return null
  let dx = 0, dy = 0
  if (box.left < left) dx = left - box.left
  else if (box.left + box.width > right) dx = right - (box.left + box.width)
  if (box.top < top) dy = top - box.top
  else if (box.top + box.height > bottom) dy = bottom - (box.top + box.height)
  if (!dx && !dy) return null
  return { layerId: l.layer.id, patch: { x: l.layer.x + dx / width, y: l.layer.y + dy / height, placementSource: 'recommended' } }
}

/**
 * Move the customer's layer clear of the design it collides with, by the smallest shift measured on the preview (see designCollisionFix.ts). Only a
 * layer a correction may change on its own: a layer the customer placed by hand is offered the same move with a preview instead (`manualDesignMove`).
 */
export function fixDesignCollision(issue: QualityIssue, input: PlacementInput): Correction | null {
  const l = layerById(input, issue.layerId)
  if (!l || !issue.move || issue.move.layerId !== l.layer.id || !mayAutoCorrect(l.layer)) return null
  return { layerId: l.layer.id, patch: movePatch(l.layer, issue.move) }
}

/** The x / y patch of a planned move (kept inside the frame). A layer the customer placed stays theirs ('manual'): they confirmed this move. */
export function movePatch(layer: Pick<PreviewLayer, 'x' | 'y' | 'scale' | 'placementSource'>, move: { dx: number; dy: number; scaleBy?: number }): Partial<PreviewLayer> {
  const clamp = (v: number) => Math.min(1, Math.max(0, Math.round(v * 10000) / 10000))
  // A resize multiplies the layer's own scale (never below the editor's minimum); the move was planned after the resize.
  const scale = move.scaleBy !== undefined && move.scaleBy < 1 ? { scale: Math.max(0.05, Math.round(layer.scale * move.scaleBy * 10000) / 10000) } : {}
  return { x: clamp(layer.x + move.dx), y: clamp(layer.y + move.dy), ...scale, placementSource: layer.placementSource === 'manual' ? 'manual' : 'recommended' }
}

/** The correction for an issue from these detectors, or null (then no button is shown). */
export function correctionFor(issue: QualityIssue, input: PlacementInput, zone?: QaOptions['platformZone']): Correction | null {
  switch (issue.code) {
    case 'text-too-small': return fixTextTooSmall(issue, input)
    case 'low-contrast': return fixLowContrast(issue, input)
    case 'platform-safe-area': return zone ? fixPlatformSafeArea(issue, input, zone) : null
    case 'design-collision': return fixDesignCollision(issue, input)
    default: return null
  }
}
