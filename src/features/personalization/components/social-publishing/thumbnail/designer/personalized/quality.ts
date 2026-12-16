/**
 * Transparent thumbnail quality check. Each category is a plain rule with a stated reason; a category that
 * cannot be measured (no pixels or face data supplied) is shown as "not measured" and left out of the score.
 * This is a design-quality heuristic. It is NOT a click-through-rate predictor and says nothing about opens or clicks.
 */
import { contrastRatio, designChecks, textLayout, type DesignProject, type Measure, type TextLayer } from '../model'
import { PLATFORM_ZONES } from '../model'

export interface QualityIssue { category: string; message: string; fix?: 'shrink-text' | 'add-outline' | 'move-inside' | 'add-play-button' | 'add-logo' | 'reduce-gif' | 'resize' }
export interface QualityCategory { id: string; label: string; score: number | null; note: string }
export interface QualityReport { score: number; label: string; categories: QualityCategory[]; issues: QualityIssue[]; disclaimer: string }

export interface QualityInput {
  project: DesignProject
  measure: Measure
  /** Pixel stats of the picture behind the text/subject, when known (see outreach/thumbnailPick.frameStats). */
  imageStats?: { sharpness: number; brightness: number; contrast: number }
  /** Face boxes (0..1 of the canvas) from a local detector, when one ran. Never identities. */
  faces?: Array<{ x: number; y: number; w: number; h: number }>
  logoAvailable?: boolean
  brandColor?: string
  /** For email exports. */
  bytes?: number
  maxBytes?: number
  /** Output size the user asked for. */
  expected?: { width: number; height: number }
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
export const qualityLabel = (s: number) => (s >= 90 ? 'Excellent design quality' : s >= 75 ? 'Good: a few things to polish' : s >= 55 ? 'Needs work' : 'Hard to read: fix the issues below')

export function checkQuality(i: QualityInput): QualityReport {
  const p = i.project
  const issues: QualityIssue[] = []
  const cats: QualityCategory[] = []
  const texts = p.layers.filter((l): l is TextLayer => l.kind === 'text' && !l.hidden && l.text.trim().length > 0 && l.name !== 'Play icon')
  const warnings = designChecks(p, i.measure)

  // Text readability: size and contrast against what is known about the background
  let readability = 100
  const big = texts.length ? Math.max(...texts.map((t) => t.fontSize)) : 0
  if (!texts.length) { readability = 40; issues.push({ category: 'readability', message: 'There is no text, so the thumbnail does not say who it is for.' }) }
  else if (big / p.height < 0.06) { readability -= 25; issues.push({ category: 'readability', message: 'The biggest text is small for a thumbnail. Larger words read at email size.', fix: 'shrink-text' }) }
  for (const w of warnings.filter((w) => w.id === 'low-contrast')) { readability -= 25; issues.push({ category: 'readability', message: w.message, fix: 'add-outline' }) }
  if (i.imageStats && i.imageStats.contrast < 25) { readability -= 10; issues.push({ category: 'readability', message: 'The picture behind the text is flat; text may blend in. Add a dark shade or an outline.', fix: 'add-outline' }) }
  const clipped = warnings.filter((w) => w.id === 'clipped-text')
  for (const w of clipped) { readability -= 30; issues.push({ category: 'overflow', message: w.message, fix: 'shrink-text' }) }
  // any wrapped line that overflows its box width is overflow too
  for (const t of texts) if (textLayout(t, i.measure).widest > t.w + 1 && !clipped.some((w) => w.layerId === t.id)) { readability -= 20; issues.push({ category: 'overflow', message: `"${t.name}" is wider than its box.`, fix: 'shrink-text' }) }
  cats.push({ id: 'readability', label: 'Text readability', score: clamp(readability), note: 'Text size, contrast against known colours, and overflow.' })

  // Layout and spacing
  let layout = 100
  for (const w of warnings.filter((w) => w.id === 'outside-safe-area')) { layout -= 12; issues.push({ category: 'layout', message: w.message, fix: 'move-inside' }) }
  if (warnings.some((w) => w.id === 'crowded')) { layout -= 25; issues.push({ category: 'layout', message: warnings.find((w) => w.id === 'crowded')!.message }) }
  const platform = designChecks(p, i.measure, { platforms: p.width / p.height > 1.4 ? ['youtube'] : p.width / p.height < 0.6 ? ['reels'] : undefined }).filter((w) => w.id === 'covered-by-badge' || w.id === 'cropped-out')
  for (const w of platform) { layout -= 15; issues.push({ category: 'layout', message: w.message, fix: 'move-inside' }) }
  void PLATFORM_ZONES
  cats.push({ id: 'layout', label: 'Layout and spacing', score: clamp(layout), note: 'Safe margins, crowding, and parts a platform covers.' })

  // Play button visible
  const play = p.layers.some((l) => !l.hidden && l.name === 'Play button' && l.w >= p.height * 0.08)
  if (!play) issues.push({ category: 'play', message: 'No clear play button. Viewers may not realise it is a video.', fix: 'add-play-button' })
  cats.push({ id: 'play', label: 'Play button', score: play ? 100 : 55, note: 'A play button at least 8% of the height.' })

  // Branding
  const logoLayer = p.layers.some((l) => l.kind === 'image' && l.role === 'logo' && !l.hidden)
  let brand: number | null = null
  if (i.logoAvailable) { brand = logoLayer ? 100 : 60; if (!logoLayer) issues.push({ category: 'brand', message: 'The prospect’s logo is available but not on the thumbnail.', fix: 'add-logo' }) }
  if (i.brandColor && p.background.mode === 'gradient') { const c = contrastRatio(p.background.from, i.brandColor); if (c !== null && c > 4 && brand !== null) brand = Math.min(brand, 85) }
  cats.push({ id: 'brand', label: 'Brand consistency', score: brand, note: brand === null ? 'Not measured: no logo supplied.' : 'Logo present when the contact has one.' })

  // Image sharpness / exposure (only with pixel stats)
  if (i.imageStats) {
    const s = i.imageStats
    const sharp = clamp((Math.min(1, s.sharpness / 300)) * 100)
    if (sharp < 40) issues.push({ category: 'sharpness', message: 'The picture looks soft or blurry.' })
    if (s.brightness < 50) issues.push({ category: 'sharpness', message: 'The picture is very dark.' })
    cats.push({ id: 'sharpness', label: 'Image sharpness', score: s.brightness < 50 ? Math.min(sharp, 50) : sharp, note: 'Edge detail and exposure of the main picture.' })
  } else cats.push({ id: 'sharpness', label: 'Image sharpness', score: null, note: 'Not measured: render the thumbnail first.' })

  // Face visibility (only with detector output)
  if (i.faces) {
    if (!i.faces.length) cats.push({ id: 'face', label: 'Face visibility', score: null, note: 'No face found in the picture.' })
    else {
      const cut = i.faces.filter((f) => f.x < 0 || f.y < 0 || f.x + f.w > 1 || f.y + f.h > 1)
      const small = i.faces.every((f) => f.w * f.h < 0.015)
      let s = 100
      if (cut.length) { s -= 35; issues.push({ category: 'face', message: 'A face is cropped by the edge.' }) }
      if (small) { s -= 25; issues.push({ category: 'face', message: 'Faces are very small. A closer crop works better.' }) }
      cats.push({ id: 'face', label: 'Face visibility', score: clamp(s), note: 'Faces inside the frame and big enough to see.' })
    }
  } else cats.push({ id: 'face', label: 'Face visibility', score: null, note: 'Not measured: no face detector result.' })

  // Export: size and email weight
  let exp = 100
  if (i.expected && (p.width !== i.expected.width || p.height !== i.expected.height)) { exp -= 40; issues.push({ category: 'export', message: `Size is ${p.width}×${p.height}, expected ${i.expected.width}×${i.expected.height}.`, fix: 'resize' }) }
  if (i.bytes !== undefined && i.maxBytes) { if (i.bytes > i.maxBytes) { exp -= 50; issues.push({ category: 'export', message: `${(i.bytes / 1048576).toFixed(2)} MB is over the ${(i.maxBytes / 1048576).toFixed(1)} MB email limit.`, fix: 'reduce-gif' }) } else if (i.bytes > i.maxBytes * 0.85) exp -= 10 }
  // Nothing to compare the size or file weight against: say so, rather than scoring a free 100.
  const exportMeasured = Boolean(i.expected) || (i.bytes !== undefined && Boolean(i.maxBytes))
  cats.push({ id: 'export', label: 'Export and file size', score: exportMeasured ? clamp(exp) : null, note: exportMeasured ? 'Dimensions and the email file-size limit.' : 'Not measured: no expected size or file-size limit was given.' })

  const measured = cats.filter((c) => c.score !== null) as (QualityCategory & { score: number })[]
  const score = measured.length ? clamp(measured.reduce((s, c) => s + c.score, 0) / measured.length) : 0
  return { score, label: qualityLabel(score), categories: cats, issues, disclaimer: 'This measures design quality with simple rules. It does not predict opens or clicks.' }
}
