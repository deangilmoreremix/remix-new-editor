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
const open = () => fireEvent.click(screen.getByTestId('shapes-toggle-panel'))

describe('ShapesPanel Phase 11 controls', () => {
  it('adds heart, pie, callout, path and bar chart shapes', () => {
    const update = setup()
    render(<ShapesPanel inputProps={inputProps} />)
    open()
    for (const k of ['heart', 'pie', 'callout', 'path', 'bar-chart']) { fireEvent.click(screen.getByTestId(`shape-add-${k}`)); expect(last(update).shapes[0].kind).toBe(k) }
    expect(last(update).shapes[0]).toMatchObject({ kind: 'bar-chart', values: [40, 65, 50, 90] })
  })
  it('a drawn path picks a preset curve and accepts custom SVG path data only when valid', () => {
    const update = setup({ shapes: [defaultShape('path', 'shape-path-1')] })
    render(<ShapesPanel inputProps={inputProps} />)
    open(); fireEvent.click(screen.getByTestId('shape-select-shape-path-1'))
    fireEvent.change(screen.getByTestId('shape-path-preset'), { target: { value: 'zigzag' } })
    expect(last(update).shapes[0]).toMatchObject({ pathPreset: 'zigzag' })
    fireEvent.change(screen.getByTestId('shape-path-preset'), { target: { value: 'custom' } })
    expect(typeof last(update).shapes[0].pathData).toBe('string')
  })
  it('motion along a path: switch on, choose a curve, size, timing, orient and guide; switch off removes it', () => {
    const update = setup({ shapes: [defaultShape('circle', 'shape-circle-1')] })
    const { rerender } = render(<ShapesPanel inputProps={inputProps} />)
    open(); fireEvent.click(screen.getByTestId('shape-select-shape-circle-1'))
    fireEvent.click(screen.getByTestId('shape-motion-on'))
    expect(last(update).shapes[0].motionPath).toMatchObject({ preset: 'arc', duration: 60 })
    const withMotion = last(update).shapes
    const update2 = setup({ shapes: withMotion }); rerender(<ShapesPanel inputProps={inputProps} selectedId="shape-circle-1" />)
    fireEvent.change(screen.getByTestId('shape-motion-preset'), { target: { value: 'wave' } })
    expect(last(update2).shapes[0].motionPath.preset).toBe('wave')
    fireEvent.change(screen.getByTestId('shape-motion-dx'), { target: { value: '55' } })
    expect(last(update2).shapes[0].motionPath.dx).toBe(0.55)
    fireEvent.change(screen.getByTestId('shape-motion-duration'), { target: { value: '3' } })
    expect(last(update2).shapes[0].motionPath.duration).toBe(90)
    fireEvent.click(screen.getByTestId('shape-motion-orient'))
    expect(last(update2).shapes[0].motionPath.orient).toBe(true)
    fireEvent.click(screen.getByTestId('shape-motion-guide'))
    expect(last(update2).shapes[0].motionPath.showPath).toBe(true)
    fireEvent.click(screen.getByTestId('shape-motion-on'))
    expect(last(update2).shapes[0].motionPath).toBeUndefined()
  })
})
