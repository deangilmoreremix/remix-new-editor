/**
 * Filters for the discovered pictures in Advanced Mode: by kind of picture and by whether it suits a video slot (quality, shape, size, see-through
 * background, recommended). Pure and deterministic: it only hides pictures from the list, it never removes, rejects or changes one, and a picture
 * the site did not state a size for is never guessed to be big enough.
 */
import type { DiscoveredAsset, DiscoveredAssetCategory } from './types'

export type AssetOrientationFilter = 'any' | 'landscape' | 'portrait' | 'square'

export interface AssetFilter {
  /** Empty means every kind. */
  categories: DiscoveredAssetCategory[]
  /** 0 to 1, as the worker scores it. 0 means any. */
  minQuality: number
  recommendedOnly: boolean
  /** Keeps pictures that have, or probably have, a see-through background (logos for overlays). */
  transparentOnly: boolean
  orientation: AssetOrientationFilter
  /** Pixels across, as the page declared. 0 means any. */
  minWidth: number
}

export const NO_ASSET_FILTER: AssetFilter = { categories: [], minQuality: 0, recommendedOnly: false, transparentOnly: false, orientation: 'any', minWidth: 0 }

export const QUALITY_STEPS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: 'Any quality' },
  { value: 0.5, label: 'Good or better' },
  { value: 0.75, label: 'Best only' },
]
export const WIDTH_STEPS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0, label: 'Any size' },
  { value: 400, label: '400 px or wider' },
  { value: 800, label: '800 px or wider' },
  { value: 1200, label: '1200 px or wider' },
]

export function isFiltering(f: AssetFilter): boolean {
  return f.categories.length > 0 || f.minQuality > 0 || f.recommendedOnly || f.transparentOnly || f.orientation !== 'any' || f.minWidth > 0
}

/** True when the picture has a see-through background, or the file type and name say it probably does. */
export const isTransparent = (a: DiscoveredAsset): boolean => a.hasTransparency === true || a.transparencyHint === 'likely'

export function matchesFilter(a: DiscoveredAsset, f: AssetFilter): boolean {
  if (f.categories.length > 0 && !f.categories.includes(a.category)) return false
  if (f.minQuality > 0 && !((a.qualityScore ?? 0) >= f.minQuality)) return false
  if (f.recommendedOnly && !a.recommended) return false
  if (f.transparentOnly && !isTransparent(a)) return false
  if (f.orientation !== 'any' && a.orientation !== f.orientation) return false
  if (f.minWidth > 0 && !((a.width ?? 0) >= f.minWidth)) return false
  return true
}

export const filterAssets = (assets: readonly DiscoveredAsset[], f: AssetFilter): DiscoveredAsset[] => (isFiltering(f) ? assets.filter((a) => matchesFilter(a, f)) : [...assets])

/** How many pictures a size filter hides only because the page never stated a size, so the customer can see why they are not listed. */
export const unknownSizeCount = (assets: readonly DiscoveredAsset[], f: AssetFilter): number => (f.minWidth > 0 ? assets.filter((a) => !a.width && !a.rejected).length : 0)

/** The kinds of picture present, in the given order, with how many of each (rejected pictures are not counted). */
export function categoryCounts(assets: readonly DiscoveredAsset[], order: readonly DiscoveredAssetCategory[]): Array<{ category: DiscoveredAssetCategory; count: number }> {
  return order.map((category) => ({ category, count: assets.filter((a) => a.category === category && !a.rejected).length })).filter((x) => x.count > 0)
}
