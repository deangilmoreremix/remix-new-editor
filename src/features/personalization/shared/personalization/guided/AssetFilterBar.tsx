import React from 'react'
import { C } from './tokens'
import type { DiscoveredAsset, DiscoveredAssetCategory } from '../types'
import { NO_ASSET_FILTER, QUALITY_STEPS, WIDTH_STEPS, categoryCounts, isFiltering, unknownSizeCount, type AssetFilter, type AssetOrientationFilter } from '../assetFilters'

const label = (c: string) => c.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())
const chip = (on: boolean): React.CSSProperties => ({ fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 999, cursor: 'pointer', border: `1px solid ${on ? C.cyan : C.border}`, background: on ? 'rgba(34,211,238,0.12)' : 'transparent', color: on ? C.cyan : C.muted })
const select: React.CSSProperties = { fontSize: 10, background: 'transparent', color: C.text, border: `1px solid ${C.border}`, borderRadius: 6, padding: '3px 6px' }

/** Advanced Mode only: narrows the list of discovered pictures. It hides, it never removes or changes a picture. */
export function AssetFilterBar({ assets, order, value, onChange, shown }: {
  assets: readonly DiscoveredAsset[]
  order: readonly DiscoveredAssetCategory[]
  value: AssetFilter
  onChange: (next: AssetFilter) => void
  /** How many pictures the filter leaves visible. */
  shown: number
}): React.JSX.Element | null {
  const counts = categoryCounts(assets, order)
  if (counts.length === 0) return null
  const total = assets.filter((a) => !a.rejected).length
  const toggleCategory = (c: DiscoveredAssetCategory) => onChange({ ...value, categories: value.categories.includes(c) ? value.categories.filter((x) => x !== c) : [...value.categories, c] })
  const unknown = unknownSizeCount(assets, value)
  return (
    <div data-testid="asset-filter" style={{ marginBottom: 12, padding: 8, border: `1px solid ${C.border}`, borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }} role="group" aria-label="Kinds of picture">
        {counts.map(({ category, count }) => (
          <button key={category} type="button" data-testid={`asset-filter-kind-${category}`} aria-pressed={value.categories.includes(category)} onClick={() => toggleCategory(category)} style={chip(value.categories.includes(category))}>
            {label(category)} {count}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <select aria-label="Quality" data-testid="asset-filter-quality" value={value.minQuality} onChange={(e) => onChange({ ...value, minQuality: Number(e.target.value) })} style={select}>
          {QUALITY_STEPS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <select aria-label="Shape" data-testid="asset-filter-orientation" value={value.orientation} onChange={(e) => onChange({ ...value, orientation: e.target.value as AssetOrientationFilter })} style={select}>
          <option value="any">Any shape</option><option value="landscape">Wide</option><option value="portrait">Tall</option><option value="square">Square</option>
        </select>
        <select aria-label="Size" data-testid="asset-filter-width" value={value.minWidth} onChange={(e) => onChange({ ...value, minWidth: Number(e.target.value) })} style={select}>
          {WIDTH_STEPS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
        <label style={{ fontSize: 10, color: C.muted, display: 'flex', gap: 4, alignItems: 'center' }}>
          <input type="checkbox" data-testid="asset-filter-recommended" checked={value.recommendedOnly} onChange={(e) => onChange({ ...value, recommendedOnly: e.target.checked })} /> Recommended only
        </label>
        <label style={{ fontSize: 10, color: C.muted, display: 'flex', gap: 4, alignItems: 'center' }}>
          <input type="checkbox" data-testid="asset-filter-transparent" checked={value.transparentOnly} onChange={(e) => onChange({ ...value, transparentOnly: e.target.checked })} /> See-through background
        </label>
        {isFiltering(value) && (
          <button type="button" data-testid="asset-filter-clear" onClick={() => onChange(NO_ASSET_FILTER)} style={{ ...chip(false), color: C.cyan }}>Clear filters</button>
        )}
        <span data-testid="asset-filter-count" style={{ fontSize: 10, color: C.muted2, marginLeft: 'auto' }}>Showing {shown} of {total}</span>
      </div>
      {unknown > 0 && <div data-testid="asset-filter-unknown" style={{ fontSize: 10, color: C.muted2 }}>{unknown} picture{unknown === 1 ? '' : 's'} hidden only because the website did not say how big {unknown === 1 ? 'it is' : 'they are'}.</div>}
    </div>
  )
}
