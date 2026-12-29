// @vitest-environment jsdom
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

const applySpy = vi.fn(() => 0)
vi.mock('../designs/webExportCompat/localSnap', async (orig) => ({ ...(await orig<typeof import('../designs/webExportCompat/localSnap')>()), applyExportLocalSnap: () => applySpy() }))

import { forceWebExportCompat } from '../designs/webExportCompat/compat'
import { setStageTextSnapMode, stageTextSnapApplies, STAGE_TEXT_SNAP_DESIGNS, useExportStageSnap } from '../designs/webExportCompat/useExportLocalSnap'

const Stage: React.FC<{ id?: string }> = ({ id = 'rve-title-split' }) => {
  const ref = React.useRef<HTMLDivElement>(null)
  useExportStageSnap(ref)
  return <div ref={ref} data-remotion-design={id}>text</div>
}

afterEach(() => { forceWebExportCompat(null); setStageTextSnapMode('listed'); applySpy.mockClear() })

// Slice final35: a listed stage also rounds its text blocks in the export (rve-title-split 16:9 0.81 -> 0.22 %), never in the preview, and an unlisted stage
// keeps the final31 behaviour (brito-promo got 0.5 -> 3.9 % with the rule).
describe('useExportStageSnap text rounding', () => {
  it('rounds the text blocks of a listed stage when exporting', () => {
    forceWebExportCompat(true)
    render(<Stage />)
    expect(applySpy).toHaveBeenCalled()
  })
  it('does nothing in the preview', () => {
    forceWebExportCompat(false)
    render(<Stage />)
    expect(applySpy).not.toHaveBeenCalled()
  })
  it('leaves an unlisted stage alone', () => {
    forceWebExportCompat(true)
    render(<Stage id="brito-promo" />)
    expect(applySpy).not.toHaveBeenCalled()
  })
  it('modes: off disables the list, all applies to every stage', () => {
    expect(stageTextSnapApplies('rve-title-split')).toBe(true)
    expect(stageTextSnapApplies('camera-shake')).toBe(false)
    expect(stageTextSnapApplies(null)).toBe(false)
    setStageTextSnapMode('off')
    expect(stageTextSnapApplies('rve-title-split')).toBe(false)
    setStageTextSnapMode('all')
    expect(stageTextSnapApplies('camera-shake')).toBe(true)
  })
  it('the list holds none of the designs the rule made worse', () => {
    for (const id of ['brito-promo', 'brito-lower-thirds', 'camera-shake', 'rve-countdown-timer', 'rve-area-chart', 'rve-line-chart', 'rve-pie-chart', 'rve-donut-chart', 'rve-gallery-grid', 'rve-progress-bars', 'rve-animated-list']) expect(STAGE_TEXT_SNAP_DESIGNS.has(id)).toBe(false)
  })
})
