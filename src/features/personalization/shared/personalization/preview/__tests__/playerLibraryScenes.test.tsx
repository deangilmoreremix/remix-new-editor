// @vitest-environment jsdom
/** The player with library intros and outros: a longer timeline, the video shifted after the intro, and captures of the video's own frames. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { createDefaultPreviewSettings } from '../presets'
import type { PreviewInputProps } from '../types'

const playerProps: Array<Record<string, unknown>> = []
const handle = {
  pause: vi.fn(), play: vi.fn(), seekTo: vi.fn(), isPlaying: vi.fn(() => false),
  getCurrentFrame: vi.fn(() => 0), mute: vi.fn(), unmute: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(),
}
vi.mock('@remotion/player', async () => {
  const React = await import('react')
  return {
    Player: React.forwardRef((p: Record<string, unknown>, ref) => {
      playerProps.push(p)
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
import { totalDurationInFrames } from '../presets'

const lib = (id: string, placement: 'intro' | 'outro', durationInFrames: number) => ({ id, blockId: 'lt-clean-bar', placement, title: id, startFrame: 0, durationInFrames, props: {} })
const inputWith = (animations: unknown[]): PreviewInputProps => ({
  videoUrl: '/v.webm', posterUrl: '/p.png', isImageSource: false, audioUrl: null,
  settings: { ...createDefaultPreviewSettings(), libraryAnimations: animations as never },
  brand: {} as PreviewInputProps['brand'],
})
const lastProps = () => playerProps[playerProps.length - 1]

beforeEach(() => { localStorage.clear(); playerProps.length = 0; captureMock.mockReset(); handle.getCurrentFrame.mockReturnValue(0) })
afterEach(() => cleanup())

describe('player with library intros and outros', () => {
  it('keeps the base length when there are none', () => {
    const props = inputWith([])
    render(createElement(PersonalizationPlayer, { inputProps: props }))
    expect(lastProps().durationInFrames).toBe(totalDurationInFrames(props.settings))
  })

  it('lengthens the timeline by the intro and outro, so they can be previewed and seeked', () => {
    const props = inputWith([lib('i', 'intro', 90), lib('o', 'outro', 45)])
    render(createElement(PersonalizationPlayer, { inputProps: props }))
    expect(lastProps().durationInFrames).toBe(totalDurationInFrames(props.settings) + 135)
  })

  it('captures a frame of the video itself: the position minus the intro, kept inside the video', async () => {
    captureMock.mockResolvedValue({ ok: true, blob: new Blob(['x'], { type: 'image/png' }), width: 8, height: 8, frame: 0 })
    const props = inputWith([lib('i', 'intro', 90)])
    render(createElement(PersonalizationPlayer, { inputProps: props }))
    fireEvent.click(screen.getByLabelText('Switch to advanced view'))
    fireEvent.click(document.querySelector('[data-viewer-panel="capture"]')!)
    URL.createObjectURL = vi.fn(() => 'blob:x') as never
    URL.revokeObjectURL = vi.fn()
    HTMLAnchorElement.prototype.click = function click() { /* no download in jsdom */ }
    handle.getCurrentFrame.mockReturnValue(130)
    fireEvent.click(document.querySelector('[data-capture-composition="png"]')!)
    await waitFor(() => expect(captureMock).toHaveBeenCalled())
    expect((captureMock.mock.calls[0][0] as { frame: number }).frame).toBe(40)
  })
})
