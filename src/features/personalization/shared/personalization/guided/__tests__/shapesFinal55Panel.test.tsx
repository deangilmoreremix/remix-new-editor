// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { createDefaultPreviewSettings } from '../../preview/presets'
import { defaultShape, MASK_MAIN_TARGET } from '../../preview/shapes'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { ShapesPanel } from '../ShapesPanel'
import type { PreviewInputProps } from '../../preview/types'

afterEach(() => { cleanup(); vi.restoreAllMocks() })
const inputProps = { posterUrl: null } as unknown as PreviewInputProps
const setup = (extra: Record<string, unknown> = {}) => {
  const update = vi.fn()
  vi.mocked(useDemoPersonalize).mockImplementation(() => ({ previewSettings: { ...createDefaultPreviewSettings(), ...extra }, updatePreviewComposition: update }) as unknown as ReturnType<typeof useDemoPersonalize>)
  return update
}
const last = (u: ReturnType<typeof vi.fn>) => u.mock.calls.at(-1)![0] as Record<string, any>
const open = (id: string) => { fireEvent.click(screen.getByTestId('shapes-toggle-panel')); fireEvent.click(screen.getByTestId(`shape-select-${id}`)) }

describe('ShapesPanel final55 controls', () => {
  it('a shape can mask the main picture or video', () => {
    const update = setup({ shapes: [defaultShape('star', 'shape-star-1')] })
    render(<ShapesPanel inputProps={inputProps} />)
    open('shape-star-1')
    fireEvent.change(screen.getByTestId('shape-mask-target'), { target: { value: MASK_MAIN_TARGET } })
    expect(last(update).shapes[0].maskTarget).toBe(MASK_MAIN_TARGET)
  })
  it('chart numbers above 100 and more than 8 reach the saved shape; a donut stays at 8', () => {
    const update = setup({ shapes: [defaultShape('bar-chart', 'shape-bar-chart-1')] })
    render(<ShapesPanel inputProps={inputProps} />)
    open('shape-bar-chart-1')
    const vals = screen.getByTestId('shape-values')
    fireEvent.change(vals, { target: { value: '120, 2500, 80, 1,2,3,4,5,6,7,8,9,10' } }); fireEvent.blur(vals)
    expect(last(update).shapes[0].values).toEqual([120, 2500, 80, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    fireEvent.click(screen.getByTestId('shape-auto-scale'))
    expect(last(update).shapes[0].autoScale).toBe(true)
    cleanup()
    const u2 = setup({ shapes: [defaultShape('donut-chart', 'shape-donut-chart-1')] })
    render(<ShapesPanel inputProps={inputProps} />)
    open('shape-donut-chart-1')
    const dv = screen.getByTestId('shape-values')
    fireEvent.change(dv, { target: { value: '1,2,3,4,5,6,7,8,9,10' } }); fireEvent.blur(dv)
    expect(last(u2).shapes[0].values).toHaveLength(8)
    expect(screen.queryByTestId('shape-series-add')).toBeNull()
  })
  it('adds, edits and removes series; legend and name reach the saved shape', () => {
    const update = setup({ shapes: [defaultShape('bar-chart', 'shape-bar-chart-1', { values: [10, 20, 30] })] })
    const { rerender } = render(<ShapesPanel inputProps={inputProps} />)
    open('shape-bar-chart-1')
    fireEvent.change(screen.getByTestId('shape-series-name'), { target: { value: 'Store' } })
    expect(last(update).shapes[0].seriesName).toBe('Store')
    fireEvent.click(screen.getByTestId('shape-series-add'))
    const added = last(update).shapes[0]
    expect(added.series).toHaveLength(1)
    expect(added.series[0].values).toHaveLength(3)
    // re-open with the saved series to edit it
    const u3 = setup({ shapes: [added] })
    rerender(<ShapesPanel inputProps={inputProps} />)
    fireEvent.change(screen.getByTestId('shape-series-2-name'), { target: { value: 'Online' } })
    expect(last(u3).shapes[0].series[0].name).toBe('Online')
    const v = screen.getByTestId('shape-series-2-values')
    fireEvent.change(v, { target: { value: '5, 1500' } }); fireEvent.blur(v)
    expect(last(u3).shapes[0].series[0].values).toEqual([5, 1500, 0])
    fireEvent.click(screen.getByTestId('shape-show-legend'))
    expect(last(u3).shapes[0].showLegend).toBe(false)
    fireEvent.click(screen.getByTestId('shape-series-2-remove'))
    expect(last(u3).shapes[0].series).toBeUndefined()
  })
})
