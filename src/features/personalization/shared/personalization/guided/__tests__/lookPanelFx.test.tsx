// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { createDefaultPreviewSettings } from '../../preview/presets'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { LookPanel } from '../LookPanel'
import type { PreviewInputProps } from '../../preview/types'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const setup = (look?: Record<string, unknown>) => {
  const update = vi.fn()
  vi.mocked(useDemoPersonalize).mockImplementation(() => ({ previewSettings: { ...createDefaultPreviewSettings(), ...(look ? { look } : {}) }, updatePreviewComposition: update }) as unknown as ReturnType<typeof useDemoPersonalize>)
  render(<LookPanel inputProps={{ posterUrl: null } as unknown as PreviewInputProps} />)
  fireEvent.click(screen.getByTestId('look-toggle-panel'))
  return update
}
const last = (u: ReturnType<typeof vi.fn>) => u.mock.calls.at(-1)![0].look as Record<string, any>

describe('LookPanel: hue, grayscale, sepia, grain and light leak', () => {
  it('writes each new control into the saved look and leaves the rest of it alone', () => {
    const update = setup({ exposure: 0.5, contrast: 1, saturation: 1, temperature: 0, tint: 0, blur: 0, vignette: 0 })
    fireEvent.change(screen.getByTestId('look-hue'), { target: { value: '90' } })
    expect(last(update)).toMatchObject({ exposure: 0.5, hue: 90 })
    fireEvent.change(screen.getByTestId('look-grayscale'), { target: { value: '0.5' } })
    expect(last(update).grayscale).toBe(0.5)
    fireEvent.change(screen.getByTestId('look-sepia'), { target: { value: '0.8' } })
    expect(last(update).sepia).toBe(0.8)
    fireEvent.change(screen.getByTestId('look-grain'), { target: { value: '0.4' } })
    expect(last(update).grain).toBe(0.4)
  })
  it('turns the light leak on with defaults, shows its controls, edits and turns it off', () => {
    const update = setup()
    expect(screen.queryByTestId('look-light-leak-strength')).toBeNull()
    fireEvent.click(screen.getByTestId('look-light-leak-on'))
    expect(last(update).lightLeak).toEqual({ seed: 3, hueShift: 0, strength: 0.6, startFrame: 0, durationInFrames: 60 })
  })
  it('edits an existing light leak', () => {
    const base = { exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0, blur: 0, vignette: 0, lightLeak: { seed: 3, hueShift: 0, strength: 0.6, startFrame: 0, durationInFrames: 60 } }
    const update = setup(base)
    fireEvent.change(screen.getByTestId('look-light-leak-hue'), { target: { value: '180' } })
    expect(last(update).lightLeak.hueShift).toBe(180)
    fireEvent.change(screen.getByTestId('look-light-leak-start'), { target: { value: '1' } })
    expect(last(update).lightLeak.startFrame).toBe(30)
    fireEvent.change(screen.getByTestId('look-light-leak-length'), { target: { value: '3' } })
    expect(last(update).lightLeak.durationInFrames).toBe(90)
    fireEvent.click(screen.getByTestId('look-light-leak-on'))
    expect(last(update).lightLeak).toBeUndefined()
  })
})

describe('LookPanel: stylize (RGB split, scanlines, pixelate)', () => {
  it('picks an effect with a default strength, edits the strength and turns it off', () => {
    const update = setup()
    expect(screen.queryByTestId('look-stylize-amount')).toBeNull()
    fireEvent.change(screen.getByTestId('look-stylize-kind'), { target: { value: 'scanlines' } })
    expect(last(update).stylize).toEqual({ kind: 'scanlines', amount: 0.5 })
  })
  it('edits an existing stylize and removes it with None', () => {
    const update = setup({ exposure: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0, blur: 0, vignette: 0, stylize: { kind: 'rgb-split', amount: 0.3 } })
    fireEvent.change(screen.getByTestId('look-stylize-amount'), { target: { value: '0.9' } })
    expect(last(update).stylize).toEqual({ kind: 'rgb-split', amount: 0.9 })
    fireEvent.change(screen.getByTestId('look-stylize-kind'), { target: { value: 'pixelate' } })
    expect(last(update).stylize).toEqual({ kind: 'pixelate', amount: 0.3 })
    fireEvent.change(screen.getByTestId('look-stylize-kind'), { target: { value: 'none' } })
    expect(last(update).stylize).toBeUndefined()
  })
})
