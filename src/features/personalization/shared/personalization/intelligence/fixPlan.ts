/** Pure planning for the one-click fixes: which issues belong to which fix, and what each safe fix would change. */
import type { QualityIssue } from '../preview/placement/types'
import type { PersonalizationPreviewSettings, PreviewLayer } from '../preview/types'
import type { AssetReport } from './imageIntel'
import { recommendGain, type AudioReport } from './audioIntel'
import { isAddedImageLayer } from '../preview/presets'

export const PLACEMENT_CODES: ReadonlySet<string> = new Set(['off-frame', 'overlay-collision', 'text-over-subject', 'media-over-subject', 'overlay-crowded', 'split-covers-footage'])
export const READABILITY_CODES: ReadonlySet<string> = new Set(['low-contrast', 'text-contrast-bright', 'reading-speed', 'text-overflow'])

export function groupIssues(issues: QualityIssue[]): { placement: QualityIssue[]; readability: QualityIssue[]; other: QualityIssue[] } {
  return {
    placement: issues.filter((i) => PLACEMENT_CODES.has(i.code)),
    readability: issues.filter((i) => READABILITY_CODES.has(i.code)),
    other: issues.filter((i) => !PLACEMENT_CODES.has(i.code) && !READABILITY_CODES.has(i.code)),
  }
}

/** Near-duplicate pictures the report says are covered by a better copy. They are only hidden from the review, never deleted. */
export const duplicateIdsToHide = (r: AssetReport | null): string[] => (r ? r.items.filter((i) => i.duplicateOf).map((i) => i.id) : [])

/** The best product picture, only when the product layer is empty and free to change. */
export function emptyProductAssignment(r: AssetReport | null, s: Pick<PersonalizationPreviewSettings, 'layers'>): { layerId: string; url: string } | null {
  if (!r) return null
  const layer = s.layers.find((l) => l.kind === 'productImage' && !isAddedImageLayer(l))
  if (!layer || layer.imageUrl || layer.locked || layer.placementSource === 'manual') return null
  const best = r.items.find((i) => i.id === r.bestByRole.product)
  return best ? { layerId: layer.id, url: best.url } : null
}

/** A volume change that avoids distortion. Only ever lowers (the mix cannot boost the video's own sound). */
export function audioFix(a: Pick<AudioReport, 'lufs' | 'peakDb' | 'silent' | 'clipped'> | null | undefined, currentVolume: number): { volume: number; why: string } | null {
  if (!a || a.silent || !a.clipped) return null
  const g = recommendGain(a)
  const gain = g.gain < 0.99 ? g.gain : Math.pow(10, -3 / 20) // clipping but loudness looks fine: take 3 dB off for headroom
  return { volume: Math.round(currentVolume * gain * 100) / 100, why: `Lowered by ${Math.round(Math.abs(20 * Math.log10(gain)) * 10) / 10} dB so the loudest parts stop distorting.` }
}

/** A patch that puts `layer` back exactly as `before` was, including fields that did not exist then (set to undefined). */
export function restorePatch(before: PreviewLayer, current: PreviewLayer): Partial<PreviewLayer> {
  const patch: Record<string, unknown> = {}
  for (const k of new Set([...Object.keys(before), ...Object.keys(current)])) {
    const b = (before as unknown as Record<string, unknown>)[k], c = (current as unknown as Record<string, unknown>)[k]
    if (JSON.stringify(b) !== JSON.stringify(c)) patch[k] = b
  }
  return patch as Partial<PreviewLayer>
}
