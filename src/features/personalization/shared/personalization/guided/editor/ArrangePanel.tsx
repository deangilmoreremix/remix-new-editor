'use client'

import type React from 'react'
import { useMemo, useState } from 'react'
import { useLayoutQuality } from '../useLayoutQuality'
import { C, hintStyle, labelStyle, secondaryButtonStyle } from '../tokens'
import {
  alignToComposition, alignToEachOther, distribute, fitSelectedText, matchLayerWidths, matchTextSizes, resetAlignment,
  type AlignEdge, type ArrangeContext, type ArrangeItem, type LayerPatch,
} from './arrange'
import type { BrandFonts } from '../../templates/brandFont'
import type { PreviewInputProps, PreviewLayer } from '../../preview/types'

const EDGES: { edge: AlignEdge; label: string; glyph: string }[] = [
  { edge: 'left', label: 'Left', glyph: '⇤' },
  { edge: 'hcenter', label: 'Center horizontally', glyph: '↔' },
  { edge: 'right', label: 'Right', glyph: '⇥' },
  { edge: 'top', label: 'Top', glyph: '⤒' },
  { edge: 'vcenter', label: 'Middle vertically', glyph: '↕' },
  { edge: 'bottom', label: 'Bottom', glyph: '⤓' },
]

/**
 * Advanced mode: align / distribute / match / fit tools for the selected layers (shift-click layers to select several), and one-click
 * "Improve layout" that runs the existing placement and collision reflow. Everything is computed from the same measured boxes the stage and
 * the export use, and written through `onApply` as ordinary layer edits (so undo restores them in one step).
 */
export function ArrangePanel({
  layers, selectedIds, primaryId, items = [], width, height, brandFonts, textOf, onApply, inputProps,
}: {
  layers: PreviewLayer[]
  selectedIds: string[]
  primaryId: string
  /** Selected shapes and Lottie clips: aligned and distributed together with the layers (patches come back with the item's id). */
  items?: ArrangeItem[]
  width: number
  height: number
  brandFonts?: BrandFonts
  textOf: (layer: PreviewLayer) => string | undefined
  onApply: (patches: LayerPatch[]) => void
  /** Enables "Improve layout automatically" (the existing placement + collision reflow). */
  inputProps?: PreviewInputProps
}): React.JSX.Element {
  const selection = useMemo(() => layers.filter((l) => selectedIds.includes(l.id) && l.kind !== 'endCard'), [layers, selectedIds])
  const ctx: ArrangeContext = { width, height, brandFonts, textOf }
  const primary = selection.find((l) => l.id === primaryId) ?? selection[0]
  const n = selection.length + items.length
  const btn = (label: string, disabled: boolean, onClick: () => void, testId: string, glyph?: string) => (
    <button
      key={testId} type="button" data-testid={testId} aria-label={label} title={label} disabled={disabled} onClick={onClick}
      style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: glyph ? '0 9px' : '0 10px', opacity: disabled ? 0.45 : 1 }}
    >
      {glyph ?? label}
    </button>
  )
  return (
    <div data-testid="arrange-panel" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={labelStyle}>Arrange ({n} selected)</div>
      <p style={{ ...hintStyle, margin: 0 }}>Shift-click layers in the list or on the video to select several.</p>
      <div style={{ fontSize: 11, color: C.muted }}>Align to the video</div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {EDGES.map((e) => btn(`Align ${e.label.toLowerCase()} to the video`, n < 1, () => onApply(alignToComposition(selection, e.edge, ctx, items)), `align-frame-${e.edge}`, e.glyph))}
      </div>
      <div style={{ fontSize: 11, color: C.muted }}>Align to each other</div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {EDGES.map((e) => btn(`Align ${e.label.toLowerCase()} to each other`, n < 2, () => onApply(alignToEachOther(selection, e.edge, ctx, items)), `align-each-${e.edge}`, e.glyph))}
      </div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
        {btn('Distribute horizontally', n < 3, () => onApply(distribute(selection, 'horizontal', ctx, items)), 'distribute-h')}
        {btn('Distribute vertically', n < 3, () => onApply(distribute(selection, 'vertical', ctx, items)), 'distribute-v')}
        {btn('Match text sizes', selection.length < 2 || !primary, () => primary && onApply(matchTextSizes(selection, primary)), 'match-sizes')}
        {btn('Match widths', selection.length < 2 || !primary, () => primary && onApply(matchLayerWidths(selection, primary, ctx)), 'match-widths')}
        {btn('Fit text', n < 1, () => onApply(fitSelectedText(selection, ctx)), 'fit-text')}
        {btn('Reset alignment', n < 1, () => onApply(resetAlignment(selection)), 'reset-alignment')}
        {inputProps ? <ImproveLayoutButton inputProps={inputProps} /> : null}
      </div>
    </div>
  )
}

/** Runs the placement engine's recommendation (which ends with the text/caption/picture collision reflow). Hand-placed and locked layers are never moved. */
function ImproveLayoutButton({ inputProps }: { inputProps: PreviewInputProps }): React.JSX.Element {
  const quality = useLayoutQuality(inputProps)
  const [moved, setMoved] = useState<number | null>(null)
  return (
    <>
      <button type="button" data-testid="improve-layout" onClick={() => setMoved(quality.applyRecommended())} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px' }}>
        Improve layout automatically
      </button>
      {moved !== null ? <span role="status" data-testid="improve-layout-result" style={{ fontSize: 11, color: C.muted, alignSelf: 'center' }}>{moved === 0 ? 'Nothing needed moving (hand-placed and locked layers are left alone).' : `Moved ${moved} layer${moved === 1 ? '' : 's'}.`}</span> : null}
    </>
  )
}
