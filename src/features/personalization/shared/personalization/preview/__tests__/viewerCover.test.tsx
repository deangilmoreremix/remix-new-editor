// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { coverRect, DEFAULT_COVER, stripViewerOverride } from '../viewerOverride'
import { createDefaultPreviewSettings } from '../presets'
import type { PreviewInputProps } from '../types'

const handle = { pause: vi.fn(), play: vi.fn(), seekTo: vi.fn(), isPlaying: vi.fn(() => false), getCurrentFrame: vi.fn(() => 0), mute: vi.fn(), unmute: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }
let playerProps: Record<string, unknown> = {}
vi.mock('@remotion/player', async () => {
  const React = await import('react')
  return {
    Player: React.forwardRef((props: Record<string, unknown>, ref) => { playerProps = props; React.useImperativeHandle(ref, () => handle as never); return React.createElement('div') }),
    Thumbnail: () => null,
  }
})
vi.mock('../PersonalizationComposition', () => ({ PersonalizationComposition: () => null }))
import { PersonalizationPlayer } from '../PersonalizationPlayer'

describe('coverRect', () => {
  it('is null unless switched on', () => {
    expect(coverRect(undefined)).toBeNull()
    expect(coverRect({ on: false })).toBeNull()
  })
  it('defaults to a blurred strip near the bottom', () => {
    expect(coverRect({ on: true })).toEqual({ ...DEFAULT_COVER })
  })
  it('keeps the strip inside the frame and a sensible height', () => {
    expect(coverRect({ on: true, top: 0.99, height: 0.5 })).toMatchObject({ height: 0.5, top: 0.5 })
    expect(coverRect({ on: true, top: -3, height: 0.001 })).toMatchObject({ top: 0, height: 0.04 })
    expect(coverRect({ on: true, height: 9 })?.height).toBe(0.6)
    expect(coverRect({ on: true, mode: 'solid' })?.mode).toBe('solid')
  })
})

describe('the cover is viewing-only', () => {
  it('is dropped with the rest of the override at the export entry', () => {
    expect(stripViewerOverride({ a: 1, viewerOverride: { cover: { on: true } } })).toEqual({ a: 1 })
  })
})

const inputProps = (): PreviewInputProps => ({ videoUrl: '/v.webm', posterUrl: '/p.png', isImageSource: false, audioUrl: null, settings: createDefaultPreviewSettings(), brand: {} as PreviewInputProps['brand'] })
const override = () => (playerProps.inputProps as { viewerOverride?: { cover?: Record<string, unknown> } }).viewerOverride

describe('Cover old captions panel', () => {
  beforeEach(() => { playerProps = {}; localStorage.clear() })
  afterEach(() => cleanup())
  const open = () => { render(createElement(PersonalizationPlayer, { inputProps: inputProps() })); fireEvent.click(screen.getByLabelText('Switch to advanced view')); fireEvent.click(document.querySelector('[data-viewer-panel="cover"]')!) }

  it('is offered even when the project has no captions of its own (the case it exists for)', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
    fireEvent.click(screen.getByLabelText('Switch to advanced view'))
    expect(document.querySelector('[data-viewer-panel="cover"]')).toBeTruthy()
    expect(document.querySelector('[data-viewer-panel="captions"]')).toBeNull()
  })
  it('turns on a strip, moves and resizes it, switches mode and turns it off again', () => {
    open()
    expect(override()).toBeUndefined()
    fireEvent.click(document.querySelector('[data-cover-toggle]')!)
    expect(override()?.cover).toMatchObject({ on: true })
    fireEvent.click(document.querySelector('[data-cover-move="up"]')!)
    expect((override()?.cover as { top: number }).top).toBeCloseTo(0.74, 2)
    fireEvent.click(document.querySelector('[data-cover-size="taller"]')!)
    expect((override()?.cover as { height: number }).height).toBeCloseTo(0.21, 2)
    fireEvent.click(document.querySelector('[data-cover-mode="solid"]')!)
    expect(override()?.cover).toMatchObject({ mode: 'solid' })
    fireEvent.click(document.querySelector('[data-cover-toggle]')!)
    expect(override()).toBeUndefined()
  })
  it('says plainly that it covers and cannot erase', () => {
    open()
    expect(screen.getByTestId('viewer-cover-panel').textContent).toMatch(/cannot erase/i)
  })
  it('is not offered on a player without a transport', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps(), hideTransport: true }))
    expect(document.querySelector('[data-viewer-panel="cover"]')).toBeNull()
  })
})
