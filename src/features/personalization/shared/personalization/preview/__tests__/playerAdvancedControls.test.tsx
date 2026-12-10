// @vitest-environment jsdom
/** Frame stepping and Loop Section on the personalization viewer, with Remotion's Player stubbed. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { createDefaultPreviewSettings } from '../presets'
import type { PreviewInputProps } from '../types'

let frame = 10
const handle = {
  pause: vi.fn(), play: vi.fn(), seekTo: vi.fn((f: number) => { frame = f }), isPlaying: vi.fn(() => false),
  getCurrentFrame: vi.fn(() => frame), mute: vi.fn(), unmute: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(),
}
let playerProps: Record<string, unknown> = {}
let thumbProps: Record<string, unknown> = {}
vi.mock('@remotion/player', async () => {
  const React = await import('react')
  return {
    Player: React.forwardRef((props: Record<string, unknown>, ref) => {
      playerProps = props
      React.useImperativeHandle(ref, () => handle as never)
      return React.createElement('div', { 'data-testid': 'stub-player' })
    }),
    Thumbnail: (props: Record<string, unknown>) => {
      thumbProps = props
      return React.createElement('div', { 'data-testid': 'stub-thumbnail' })
    },
  }
})
vi.mock('../PersonalizationComposition', () => ({ PersonalizationComposition: () => null }))

import { PersonalizationPlayer } from '../PersonalizationPlayer'

const inputProps = (): PreviewInputProps => ({
  videoUrl: '/v.webm', posterUrl: '/p.png', isImageSource: false, audioUrl: null,
  settings: createDefaultPreviewSettings(), brand: {} as PreviewInputProps['brand'],
})

beforeEach(() => { frame = 10; Object.values(handle).forEach((f) => (f as ReturnType<typeof vi.fn>).mockClear?.()); localStorage.clear() })
afterEach(() => cleanup())

describe('PersonalizationPlayer advanced controls', () => {
  it('defaults to the simple view and reveals frame tools on demand', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
    expect(screen.queryByTestId('preview-advanced-bar')).toBeNull()
    fireEvent.click(screen.getByLabelText('Switch to advanced view'))
    expect(screen.getByTestId('preview-advanced-bar')).toBeTruthy()
    expect(screen.getByTestId('preview-frame-label').textContent).toMatch(/^Frame \d+ of \d+$/)
  })

  it('steps one frame at a time, pausing first, and clamps at the start', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
    fireEvent.click(screen.getByLabelText('Switch to advanced view'))
    fireEvent.click(screen.getByLabelText('Next frame'))
    expect(handle.pause).toHaveBeenCalled()
    expect(handle.seekTo).toHaveBeenLastCalledWith(11)
    fireEvent.click(screen.getByLabelText('Jump to first frame'))
    expect(handle.seekTo).toHaveBeenLastCalledWith(0)
    fireEvent.click(screen.getByLabelText('Previous frame'))
    expect(handle.seekTo).toHaveBeenLastCalledWith(0)
  })

  it('uses Remotion inFrame/outFrame for Loop Section', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps(), loop: false }))
    fireEvent.click(screen.getByLabelText('Switch to advanced view'))
    expect(playerProps.inFrame).toBeUndefined()
    frame = 10; fireEvent.click(screen.getByText('Set start'))
    frame = 40; fireEvent.click(screen.getByText('Set end'))
    expect(playerProps.inFrame).toBe(10)
    expect(playerProps.outFrame).toBe(40)
    expect(playerProps.loop).toBe(true)
    fireEvent.click(screen.getByText('Clear'))
    expect(playerProps.inFrame).toBeUndefined()
    expect(playerProps.loop).toBe(false)
  })

  it('rejects an end before the start', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
    fireEvent.click(screen.getByLabelText('Switch to advanced view'))
    frame = 40; fireEvent.click(screen.getByText('Set start'))
    frame = 10; fireEvent.click(screen.getByText('Set end'))
    expect(screen.getByTestId('preview-section-readout').textContent).toMatch(/after the start/)
    expect((screen.getByText('Loop section') as HTMLButtonElement).disabled).toBe(true)
  })

  it('keyboard: comma/period step frames; typing in a field does not', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
    const region = screen.getByRole('region')
    fireEvent.keyDown(region, { key: '.' })
    expect(handle.seekTo).toHaveBeenLastCalledWith(11)
    const input = document.createElement('input'); region.appendChild(input)
    handle.seekTo.mockClear()
    fireEvent.keyDown(input, { key: '.' })
    expect(handle.seekTo).not.toHaveBeenCalled()
  })

  it('remembers the advanced view locally', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
    act(() => { fireEvent.click(screen.getByLabelText('Switch to advanced view')) })
    cleanup()
    render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
    expect(screen.getByTestId('preview-advanced-bar')).toBeTruthy()
  })

  it('hovering the seek bar shows the time, then that frame of the composition', () => {
    vi.useFakeTimers()
    try {
      render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
      const slider = screen.getByLabelText('Seek preview')
      const wrap = slider.parentElement as HTMLElement
      wrap.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 10, right: 100, bottom: 10, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
      expect(screen.queryByTestId('preview-hover-tip')).toBeNull()
      fireEvent.pointerMove(wrap, { clientX: 50, pointerType: 'mouse' })
      expect(screen.getByTestId('preview-hover-tip')).toBeTruthy()
      expect(screen.queryByTestId('stub-thumbnail')).toBeNull() // not until the pointer settles
      act(() => { vi.advanceTimersByTime(300) })
      expect(screen.getByTestId('stub-thumbnail')).toBeTruthy()
      const frames = Number(playerProps.durationInFrames)
      expect(thumbProps.frameToDisplay).toBe(Math.round(0.5 * (frames - 1)))
      fireEvent.pointerLeave(wrap)
      expect(screen.queryByTestId('preview-hover-tip')).toBeNull()
    } finally { vi.useRealTimers() }
  })

  it('turning Loop Section on restyles its button without React style-shorthand warnings', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
      fireEvent.click(screen.getByLabelText('Switch to advanced view'))
      frame = 10; fireEvent.click(screen.getByText('Set start'))
      frame = 40; fireEvent.click(screen.getByText('Set end'))
      expect((screen.getByText('Loop section', { exact: true }) as HTMLButtonElement).getAttribute('aria-pressed')).toBe('true')
      const styleWarnings = spy.mock.calls.filter((c) => /style property/i.test(String(c[0])))
      expect(styleWarnings).toEqual([])
    } finally { spy.mockRestore() }
  })
})
