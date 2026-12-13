'use client'
/** Quick / Deep / Complete profile choice, shared by the Advanced Client section and Simple Mode step 1. */
import { useEffect, useState } from 'react'
import type { DiscoveryDepth } from './types'
import { CONTENT_CATEGORIES, selectionSummary } from './discoveryContent'

const OPTIONS = [
  ['quick', 'Quick', 'Fast scan of the main pages'],
  ['deep', 'Deep', 'More pages: products, services, team and locations'],
  ['complete_profile', 'Complete profile', 'Deep scan plus brand, offers and business details'],
] as const

/** Upper page limits, mirroring the worker (default 8 pages, x3 deep, x5 complete). Limits, not measured counts. */
export const DEPTH_PAGE_LIMIT: Record<DiscoveryDepth, number | null> = { quick: null, deep: 24, complete_profile: 40 }

/** A typed page limit, kept inside what the worker allows for that depth. Empty or unusable input means "use the default". */
export function clampPageLimit(depth: DiscoveryDepth, raw: number | null | undefined): number | null {
  const cap = DEPTH_PAGE_LIMIT[depth]
  if (cap === null || raw === null || raw === undefined || !Number.isFinite(raw)) return null
  return Math.max(2, Math.min(cap, Math.floor(raw)))
}

/** Photos to keep from a deep or complete read. The worker accepts 1-500; the editor keeps it to a range that stays quick to review. */
export const ASSET_LIMIT_RANGE = { min: 6, max: 200 } as const
export function clampAssetLimit(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) return null
  return Math.max(ASSET_LIMIT_RANGE.min, Math.min(ASSET_LIMIT_RANGE.max, Math.floor(raw)))
}

export function depthScopeHint(depth: DiscoveryDepth): string {
  const n = DEPTH_PAGE_LIMIT[depth]
  return n === null
    ? 'Scans the main pages with the standard engine.'
    : `Reads up to ${n} pages of this website, fewer if it has fewer. No AI credits are used for discovery.`
}

/** The page-limit box keeps what is being typed as plain text, so a half-typed number such as "1" on the way to "15" is not rewritten to the minimum. The limit is applied as soon as it is a valid number, and tidied on blur. */
function PageLimitField({ depth, value, onChange, disabled, colors }: { depth: DiscoveryDepth; value: number | null | undefined; onChange: (n: number | null) => void; disabled?: boolean; colors: { muted: string; border: string } }) {
  const shown = value === null || value === undefined ? '' : String(value)
  const [text, setText] = useState(shown)
  useEffect(() => { setText(shown) }, [shown])
  const commit = (raw: string) => {
    if (raw.trim() === '') return onChange(null)
    const n = Number(raw)
    if (Number.isFinite(n) && n >= 2) onChange(clampPageLimit(depth, n))
  }
  return (
    <label className="mt-2 flex items-center text-[11px]" style={{ gap: 8, color: colors.muted }}>
      Pages to read
      <input
        type="number"
        inputMode="numeric"
        data-testid="discovery-max-pages"
        min={2}
        max={DEPTH_PAGE_LIMIT[depth] ?? undefined}
        placeholder={`up to ${DEPTH_PAGE_LIMIT[depth]}`}
        disabled={disabled}
        value={text}
        onChange={(e) => { setText(e.target.value); commit(e.target.value) }}
        onBlur={() => { const n = Number(text); if (text.trim() === '' || !Number.isFinite(n)) { setText(''); onChange(null); return } const c = clampPageLimit(depth, n); setText(c === null ? '' : String(c)); onChange(c) }}
        className="rounded-[8px] text-[11px]"
        style={{ width: 84, minHeight: 28, padding: '0 8px', border: `1px solid ${colors.border}`, background: 'transparent', color: 'inherit' }}
      />
      <span>Leave empty for the default. A limit, not a promise: a small site has fewer pages.</span>
    </label>
  )
}

function AssetLimitField({ value, onChange, disabled, colors }: { value: number | null | undefined; onChange: (n: number | null) => void; disabled?: boolean; colors: { muted: string; border: string } }) {
  const shown = value === null || value === undefined ? '' : String(value)
  const [text, setText] = useState(shown)
  useEffect(() => { setText(shown) }, [shown])
  return (
    <label className="mt-2 flex items-center text-[11px]" style={{ gap: 8, color: colors.muted }}>
      Photos to keep
      <input
        type="number"
        inputMode="numeric"
        data-testid="discovery-max-assets"
        min={ASSET_LIMIT_RANGE.min}
        max={ASSET_LIMIT_RANGE.max}
        placeholder="default"
        disabled={disabled}
        value={text}
        onChange={(e) => { setText(e.target.value); const n = Number(e.target.value); if (e.target.value.trim() === '') onChange(null); else if (Number.isFinite(n) && n >= ASSET_LIMIT_RANGE.min) onChange(clampAssetLimit(n)) }}
        onBlur={() => { const n = Number(text); if (text.trim() === '' || !Number.isFinite(n)) { setText(''); onChange(null); return } const c = clampAssetLimit(n); setText(String(c)); onChange(c) }}
        className="rounded-[8px] text-[11px]"
        style={{ width: 84, minHeight: 28, padding: '0 8px', border: `1px solid ${colors.border}`, background: 'transparent', color: 'inherit' }}
      />
      <span>Most photos kept ({ASSET_LIMIT_RANGE.min}-{ASSET_LIMIT_RANGE.max}). Leave empty for the default.</span>
    </label>
  )
}

interface Props {
  /** Chosen content types (ids from CONTENT_CATEGORIES); shown for deep / complete depth. Empty = everything. */
  categories?: string[]
  onCategoriesChange?: (c: string[]) => void
  /** Advanced mode only: how many pages to read, up to the depth's limit. Null = the depth's default. */
  maxPages?: number | null
  onMaxPagesChange?: (n: number | null) => void
  /** Advanced mode only: the most photos to keep. Null = the default. */
  maxAssets?: number | null
  onMaxAssetsChange?: (n: number | null) => void
  value: DiscoveryDepth
  onChange: (v: DiscoveryDepth) => void
  disabled?: boolean
  colors: { cyan: string; muted: string; border: string }
}

export function DiscoveryDepthControl({ value, onChange, disabled, colors, categories, onCategoriesChange, maxPages, onMaxPagesChange, maxAssets, onMaxAssetsChange }: Props) {
  return (
    <>
    <div role="radiogroup" aria-label="Discovery depth" data-testid="discovery-depth" className="mt-2 flex flex-wrap" style={{ gap: 6 }}>
      {OPTIONS.map(([v, label, hint]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          title={hint}
          disabled={disabled}
          onClick={() => onChange(v)}
          className="rounded-[10px] text-[11px] font-bold disabled:opacity-50"
          style={{
            minHeight: 32,
            padding: '0 12px',
            border: `1px solid ${value === v ? colors.cyan : colors.border}`,
            background: value === v ? 'rgba(34,211,238,.12)' : 'transparent',
            color: value === v ? colors.cyan : colors.muted,
          }}
        >
          {label}
        </button>
      ))}
    </div>
    <p data-testid="discovery-scope-hint" className="mt-1 text-[11px]" style={{ color: colors.muted }}>{depthScopeHint(value)}</p>
    {onMaxPagesChange && value !== 'quick' && <PageLimitField depth={value} value={maxPages} onChange={onMaxPagesChange} disabled={disabled} colors={colors} />}
    {onMaxAssetsChange && value !== 'quick' && <AssetLimitField value={maxAssets} onChange={onMaxAssetsChange} disabled={disabled} colors={colors} />}
    {onCategoriesChange && value !== 'quick' && (
      <div role="group" aria-label="Content to discover" data-testid="discovery-categories" className="mt-2 flex flex-wrap" style={{ gap: 6 }}>
        {CONTENT_CATEGORIES.map(({ id, label }) => {
          const on = (categories ?? []).includes(id)
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              onClick={() => onCategoriesChange(on ? (categories ?? []).filter((c) => c !== id) : [...(categories ?? []), id])}
              className="rounded-[10px] text-[11px] font-bold disabled:opacity-50"
              style={{ minHeight: 28, padding: '0 10px', border: `1px solid ${on ? colors.cyan : colors.border}`, background: on ? 'rgba(34,211,238,.12)' : 'transparent', color: on ? colors.cyan : colors.muted }}
            >
              {label}
            </button>
          )
        })}
        <button
          type="button"
          disabled={disabled || (categories ?? []).length === 0}
          onClick={() => onCategoriesChange([])}
          className="text-[11px] underline disabled:opacity-40"
          style={{ color: colors.muted, background: 'transparent' }}
        >
          Clear all
        </button>
        <span data-testid="discovery-selection-summary" className="text-[11px]" style={{ color: colors.muted, alignSelf: 'center' }}>{selectionSummary(categories ?? [])}</span>
      </div>
    )}
    </>
  )
}
