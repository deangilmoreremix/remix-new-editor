// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { createDefaultPreviewSettings } from '../../preview/presets'
import { defaultShape } from '../../preview/shapes'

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

describe('ShapesPanel final51 controls', () => {
  it('adds a badge, a line chart and a donut chart', () => {
    const update = setup()
    render(<ShapesPanel inputProps={inputProps} />)
    fireEvent.click(screen.getByTestId('shapes-toggle-panel'))
    for (const k of ['badge', 'line-chart', 'donut-chart']) { fireEvent.click(screen.getByTestId(`shape-add-${k}`)); expect(last(update).shapes[0].kind).toBe(k) }
  })
  it('badge text, form and text colour reach the saved shape', () => {
    const update = setup({ shapes: [defaultShape('badge', 'shape-badge-1')] })
    render(<ShapesPanel inputProps={inputProps} />)
    open('shape-badge-1')
    fireEvent.change(screen.getByTestId('shape-badge-text'), { target: { value: 'SALE 50%' } })
    expect(last(update).shapes[0].badgeText).toBe('SALE 50%')
    fireEvent.change(screen.getByTestId('shape-badge-style'), { target: { value: 'seal' } })
    expect(last(update).shapes[0].badgeStyle).toBe('seal')
  })
  it('chart values, labels, numbers and axis reach the saved shape', () => {
    const update = setup({ shapes: [defaultShape('bar-chart', 'shape-bar-chart-1')] })
    render(<ShapesPanel inputProps={inputProps} />)
    open('shape-bar-chart-1')
    const labels = screen.getByTestId('shape-labels')
    fireEvent.change(labels, { target: { value: 'Mon, Tue, Wed, Thu' } }); fireEvent.blur(labels)
    expect(last(update).shapes[0].labels).toEqual(['Mon', 'Tue', 'Wed', 'Thu'])
    fireEvent.click(screen.getByTestId('shape-show-values'))
    expect(last(update).shapes[0].showValues).toBe(true)
    fireEvent.click(screen.getByTestId('shape-show-axis'))
    expect(last(update).shapes[0].showAxis).toBe(true)
    fireEvent.change(screen.getByTestId('shape-chart-suffix'), { target: { value: '%' } })
    expect(last(update).shapes[0].suffix).toBe('%')
    const vals = screen.getByTestId('shape-values')
    fireEvent.change(vals, { target: { value: '10, 20, 30' } }); fireEvent.blur(vals)
    expect(last(update).shapes[0].values).toEqual([10, 20, 30])
  })
  it('a shape becomes a mask of a video layer or Lottie clip and back', () => {
    const update = setup({ shapes: [defaultShape('star', 'shape-star-1')], videoLayers: [{ id: 'vlayer-1', name: 'Clip one' }], lotties: [{ id: 'lottie-1', name: 'Spark' }] })
    render(<ShapesPanel inputProps={inputProps} />)
    open('shape-star-1')
    const sel = screen.getByTestId('shape-mask-target') as HTMLSelectElement
    expect([...sel.options].map((o) => o.value)).toEqual(['', '__main__', 'vlayer-1', 'lottie-1'])
    fireEvent.change(sel, { target: { value: 'vlayer-1' } })
    expect(last(update).shapes[0].maskTarget).toBe('vlayer-1')
    fireEvent.change(sel, { target: { value: '' } })
    expect(last(update).shapes[0].maskTarget).toBeUndefined()
  })
})
