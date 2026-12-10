// @vitest-environment jsdom
/** "Make GIF" on the personalization player, with Remotion's Player, the still renderer and image decoding stubbed. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { createDefaultPreviewSettings } from '../presets'
import type { PreviewInputProps } from '../types'

const handle = {
  pause: vi.fn(), play: vi.fn(), seekTo: vi.fn(), isPlaying: vi.fn(() => false),
  getCurrentFrame: vi.fn(() => 0), mute: vi.fn(), unmute: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(),
}
vi.mock('@remotion/player', async () => {
  const React = await import('react')
  return {
    Player: React.forwardRef((_p: Record<string, unknown>, ref) => {
      React.useImperativeHandle(ref, () => handle as never)
      return React.createElement('div')
    }),
    Thumbnail: () => null,
  }
})
vi.mock('../PersonalizationComposition', () => ({ PersonalizationComposition: () => null }))
const captureMock = vi.fn()
vi.mock('../webStill', () => ({ captureCompositionFrame: (o: unknown) => captureMock(o) }))
vi.mock('../../../../../../lib/playback/gifPreview.js', async (orig) => ({
  ...(await orig<object>()),
  blobToRgba: async () => ({ rgba: new Uint8ClampedArray(8 * 8 * 4).fill(200), width: 8, height: 8 }),
}))

import { PersonalizationPlayer } from '../PersonalizationPlayer'

const inputProps = (): PreviewInputProps => ({
  videoUrl: '/v.webm', posterUrl: '/p.png', isImageSource: false, audioUrl: null,
  settings: createDefaultPreviewSettings(), brand: {} as PreviewInputProps['brand'],
})
const ok = () => ({ ok: true, blob: new Blob(['x'], { type: 'image/png' }), width: 8, height: 8, frame: 0 })
const open = () => {
  render(createElement(PersonalizationPlayer, { inputProps: inputProps() }))
  fireEvent.click(screen.getByLabelText('Switch to advanced view'))
  fireEvent.click(document.querySelector('[data-viewer-panel="capture"]')!)
}

let clicked: string[] = []
beforeEach(() => {
  localStorage.clear(); captureMock.mockReset(); clicked = []
  URL.createObjectURL = vi.fn(() => 'blob:gif') as never
  URL.revokeObjectURL = vi.fn()
  HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) { clicked.push(this.download) }
})
afterEach(() => cleanup())

describe('player GIF preview', () => {
  it('renders the planned frames from the project (no viewing adjustments) and downloads a .gif', async () => {
    captureMock.mockImplementation(async () => ok())
    open()
    fireEvent.click(document.querySelector('[data-gif-make]')!)
    await waitFor(() => expect(document.querySelector('[data-gif-status]')!.textContent).toMatch(/GIF saved/))
    expect(captureMock.mock.calls.length).toBeGreaterThanOrEqual(10)
    for (const [arg] of captureMock.mock.calls as unknown as Array<[{ inputProps: object }]>) expect(arg.inputProps).not.toHaveProperty('viewerOverride')
    expect(clicked.some((n) => n.endsWith('.gif'))).toBe(true)
  })
  it('explains a failed frame in plain words and downloads nothing', async () => {
    captureMock.mockResolvedValue({ ok: false, reason: 'busy', error: 'A video render is still running. Try again when it finishes.' })
    open()
    fireEvent.click(document.querySelector('[data-gif-make]')!)
    await waitFor(() => expect(document.querySelector('[data-gif-status]')!.textContent).toMatch(/still running/))
    expect(clicked).toEqual([])
  })
  it('Cancel stops after the current frame', async () => {
    let release: (v: unknown) => void = () => {}
    captureMock.mockImplementation(() => new Promise((r) => { release = r }))
    open()
    fireEvent.click(document.querySelector('[data-gif-make]')!)
    await waitFor(() => expect(captureMock).toHaveBeenCalledTimes(1))
    fireEvent.click(document.querySelector('[data-gif-cancel]')!)
    release(ok())
    await waitFor(() => expect(document.querySelector('[data-gif-status]')!.textContent).toMatch(/cancelled/i))
    expect(captureMock).toHaveBeenCalledTimes(1)
    expect(clicked).toEqual([])
  })
})
