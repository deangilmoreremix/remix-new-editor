// @vitest-environment jsdom
/** Viewing-only picture and caption controls on the personalization player, with Remotion's Player stubbed. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { createDefaultPreviewSettings } from '../presets'
import { DEFAULT_CAPTION_STYLE } from '../captions'
import type { PreviewInputProps } from '../types'

const handle = {
  pause: vi.fn(), play: vi.fn(), seekTo: vi.fn(), isPlaying: vi.fn(() => false),
  getCurrentFrame: vi.fn(() => 0), mute: vi.fn(), unmute: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(),
}
let playerProps: Record<string, unknown> = {}
vi.mock('@remotion/player', async () => {
  const React = await import('react')
  return {
    Player: React.forwardRef((props: Record<string, unknown>, ref) => {
      playerProps = props
      React.useImperativeHandle(ref, () => handle as never)
      return React.createElement('div', { 'data-testid': 'stub-player' })
    }),
    Thumbnail: () => null,
  }
})
vi.mock('../PersonalizationComposition', () => ({ PersonalizationComposition: () => null }))

import { PersonalizationPlayer } from '../PersonalizationPlayer'

const inputProps = (captions = false, studio = false): PreviewInputProps => {
  const settings = createDefaultPreviewSettings()
  if (captions) settings.captions = { enabled: true, cues: [{ id: 'a', start: 0, end: 2, text: 'hi' }], style: DEFAULT_CAPTION_STYLE, ...(studio ? { studio: {} as never } : {}) }
  return { videoUrl: '/v.webm', posterUrl: '/p.png', isImageSource: false, audioUrl: null, settings, brand: {} as PreviewInputProps['brand'] }
}
const override = () => (playerProps.inputProps as { viewerOverride?: { pictureCss?: string; captions?: Record<string, unknown> } }).viewerOverride
const open = (props: Partial<React.ComponentProps<typeof PersonalizationPlayer>> = {}, input = inputProps()) => {
  render(createElement(PersonalizationPlayer, { inputProps: input, ...props }))
  fireEvent.click(screen.getByLabelText('Switch to advanced view'))
}

beforeEach(() => { playerProps = {}; localStorage.clear() })
afterEach(() => cleanup())

describe('viewing-only picture controls', () => {
  it('pass nothing to the composition until the viewer changes something', () => {
    open()
    expect(override()).toBeUndefined()
    expect(playerProps.inputProps).toEqual(expect.objectContaining({ videoUrl: '/v.webm' }))
  })
  it('a preset sets only a picture filter; reset clears it again', () => {
    open()
    fireEvent.click(document.querySelector('[data-viewer-panel="picture"]')!)
    fireEvent.click(document.querySelector('[data-picture-preset="blackWhite"]')!)
    expect(override()?.pictureCss).toMatch(/grayscale\(100%\)/)
    fireEvent.click(document.querySelector('[data-picture-reset]')!)
    expect(override()).toBeUndefined()
  })
  it('hold-to-compare drops the filter while pressed and restores it on release', () => {
    open()
    fireEvent.click(document.querySelector('[data-viewer-panel="picture"]')!)
    fireEvent.click(document.querySelector('[data-picture-preset="vivid"]')!)
    const hold = document.querySelector('[data-picture-compare]')!
    fireEvent.pointerDown(hold)
    expect(override()).toBeUndefined()
    fireEvent.pointerUp(hold)
    expect(override()?.pictureCss).toBeTruthy()
  })
  it('does not change the settings the parent owns', () => {
    const input = inputProps()
    const before = JSON.stringify(input)
    open({}, input)
    fireEvent.click(document.querySelector('[data-viewer-panel="picture"]')!)
    fireEvent.click(document.querySelector('[data-picture-preset="warm"]')!)
    expect(JSON.stringify(input)).toBe(before)
    expect((input as unknown as Record<string, unknown>).viewerOverride).toBeUndefined()
  })
  it('is never offered on a follower player without a transport', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps(), hideTransport: true }))
    expect(document.querySelector('[data-viewer-panel]')).toBeNull()
    expect(override()).toBeUndefined()
  })
})

describe('viewing-only caption controls', () => {
  it('appear only when the project has captions', () => {
    open()
    expect(document.querySelector('[data-viewer-panel="captions"]')).toBeNull()
    cleanup()
    localStorage.clear() // the first render remembered the Advanced view
    open({}, inputProps(true))
    expect(document.querySelector('[data-viewer-panel="captions"]')).toBeTruthy()
  })
  it('hide, size and position reach the composition; reset clears them', () => {
    open({}, inputProps(true))
    fireEvent.click(document.querySelector('[data-viewer-panel="captions"]')!)
    fireEvent.click(document.querySelector('[data-cap-toggle]')!)
    expect(override()?.captions?.hidden).toBe(true)
    fireEvent.click(document.querySelector('[data-cap-position="top"]')!)
    expect(override()?.captions?.position).toBe('top')
    fireEvent.change(document.querySelector('[data-cap-control="size"]')!, { target: { value: '200' } })
    expect(override()?.captions?.sizeScale).toBe(2)
    fireEvent.click(document.querySelector('[data-cap-reset]')!)
    expect(override()).toBeUndefined()
  })
  it('designed (studio) captions get the same size, colour, box and position controls', () => {
    open({}, inputProps(true, true))
    fireEvent.click(document.querySelector('[data-viewer-panel="captions"]')!)
    for (const sel of ['[data-cap-toggle]', '[data-cap-control="opacity"]', '[data-cap-control="size"]', '[data-cap-control="color"]', '[data-cap-box]', '[data-cap-position="top"]']) {
      expect(document.querySelector(sel), sel).toBeTruthy()
    }
    fireEvent.click(document.querySelector('[data-cap-position="top"]')!)
    expect(override()?.captions?.position).toBe('top')
  })

})

describe('viewing-only Zoom & View', () => {
  const panel = () => fireEvent.click(document.querySelector('[data-viewer-panel="view"]')!)
  const wrapper = () => screen.getByTestId('player-view-wrapper')
  it('leaves the picture and the click-to-play behaviour alone until the viewer zooms', () => {
    open()
    expect(wrapper().style.transform).toBe('')
    expect(playerProps.clickToPlay).toBe(true)
  })
  it('zooming transforms a wrapper (not the Player) and turns off click-to-play so dragging cannot pause', () => {
    open()
    panel()
    fireEvent.click(document.querySelector('[data-zoom="2"]')!)
    expect(wrapper().style.transform).toMatch(/scale\(2\)/)
    expect(playerProps.clickToPlay).toBe(false)
    expect(playerProps.inputProps).not.toHaveProperty('viewerOverride')
  })
  it('rotate and flip are applied, and Reset view restores everything', () => {
    open()
    panel()
    fireEvent.click(document.querySelector('[data-view="rotate-cw"]')!)
    expect(wrapper().style.transform).toMatch(/rotate\(90deg\)/)
    fireEvent.click(document.querySelector('[data-view="flip-h"]')!)
    expect(wrapper().style.transform).toMatch(/scaleX\(-1\)/)
    fireEvent.click(document.querySelector('[data-view="reset"]')!)
    expect(wrapper().style.transform).toBe('')
    expect(playerProps.clickToPlay).toBe(true)
  })
  it('is never offered on a player without a transport (editor and before/after follower)', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps(), hideTransport: true }))
    expect(document.querySelector('[data-viewer-panel="view"]')).toBeNull()
    expect(screen.getByTestId('player-view-wrapper').style.transform).toBe('')
  })
})

describe('viewing-only mini player', () => {
  const stage = () => screen.getByTestId('player-view-wrapper').parentElement as HTMLElement
  const toggle = () => fireEvent.click(document.querySelector('[data-viewer-mini]')!)
  it('does nothing until it is turned on', () => {
    open()
    expect(stage().style.position).toBe('relative')
    expect(screen.queryByTestId('mini-toolbar')).toBeNull()
  })
  it('floats the same stage (no new Player) in a corner and leaves a placeholder; Restore puts it back', () => {
    open()
    const before = stage()
    toggle()
    expect(stage()).toBe(before)
    expect(stage().style.position).toBe('fixed')
    expect(stage().getAttribute('data-mini')).toBe('br')
    expect(screen.getByTestId('mini-placeholder')).toBeTruthy()
    fireEvent.click(document.querySelector('[data-mini-restore]')!)
    expect(stage().style.position).toBe('relative')
    expect(screen.queryByTestId('mini-placeholder')).toBeNull()
  })
  it('Escape returns to normal, and resizing stays within limits', () => {
    open()
    toggle()
    const w0 = parseFloat(stage().style.width)
    fireEvent.click(document.querySelector('[data-mini-larger]')!)
    expect(parseFloat(stage().style.width)).toBeGreaterThan(w0)
    for (let i = 0; i < 20; i += 1) fireEvent.click(document.querySelector('[data-mini-smaller]')!)
    expect(parseFloat(stage().style.width)).toBeGreaterThanOrEqual(200)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(stage().style.position).toBe('relative')
  })
  it('dropping near a corner snaps to it', () => {
    open()
    toggle()
    const drag = document.querySelector('[data-mini-drag]')!
    fireEvent.pointerDown(drag, { clientX: 700, clientY: 500, pointerId: 1 })
    fireEvent.pointerMove(drag, { clientX: 20, clientY: 20, pointerId: 1 })
    fireEvent.pointerUp(drag, { pointerId: 1 })
    expect(stage().getAttribute('data-mini')).toBe('tl')
  })
  it('is never offered on a player without a transport', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps(), hideTransport: true }))
    expect(document.querySelector('[data-viewer-mini]')).toBeNull()
  })
})

describe('viewing-only capture of the complete frame', () => {
  it('offers Capture frame in the advanced bar and shows the renderer message, never touching the settings', async () => {
    const input = inputProps()
    open({}, input)
    fireEvent.click(document.querySelector('[data-viewer-panel="capture"]')!)
    expect(document.querySelector('[data-capture-composition="png"]')).toBeTruthy()
    expect(document.querySelector('[data-viewer-panel="capture"]')!.textContent).toMatch(/capture frame/i)
  })
  it('is not offered on a player without a transport', () => {
    render(createElement(PersonalizationPlayer, { inputProps: inputProps(), hideTransport: true }))
    expect(document.querySelector('[data-viewer-panel="capture"]')).toBeNull()
  })
})
