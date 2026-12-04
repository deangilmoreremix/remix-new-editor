// @vitest-environment jsdom
/** Pop out (Document Picture-in-Picture) on the personalization player, with the browser API stubbed. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { createDefaultPreviewSettings } from '../presets'
import type { PreviewInputProps } from '../types'

const handle = { pause: vi.fn(), play: vi.fn(), seekTo: vi.fn(), isPlaying: vi.fn(() => false), getCurrentFrame: vi.fn(() => 0), mute: vi.fn(), unmute: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }
let mounts = 0
vi.mock('@remotion/player', async () => {
  const React = await import('react')
  return {
    Player: React.forwardRef((_p: Record<string, unknown>, ref) => {
      React.useEffect(() => { mounts += 1 }, [])
      React.useImperativeHandle(ref, () => handle as never)
      return React.createElement('div', { 'data-testid': 'stub-player' })
    }),
    Thumbnail: () => null,
  }
})
vi.mock('../PersonalizationComposition', () => ({ PersonalizationComposition: () => null }))
import { PersonalizationPlayer } from '../PersonalizationPlayer'

const inputProps = (): PreviewInputProps => ({ videoUrl: '/v.webm', posterUrl: '/p.png', isImageSource: false, audioUrl: null, settings: createDefaultPreviewSettings(), brand: {} as PreviewInputProps['brand'] })

type FakeWin = { document: Document; closed: boolean; close: () => void; addEventListener: (t: string, f: () => void) => void; fire: (t: string) => void }
const makeWindow = (): FakeWin => {
  const listeners: Record<string, Array<() => void>> = {}
  const win: FakeWin = {
    document: document.implementation.createHTMLDocument('pip'), closed: false,
    close() { this.closed = true; listeners.pagehide?.forEach((f) => f()) },
    addEventListener(t, f) { (listeners[t] ||= []).push(f) },
    fire(t) { listeners[t]?.forEach((f) => f()) },
  }
  return win
}
let pipWindow: FakeWin
const openAdvanced = () => { render(createElement(PersonalizationPlayer, { inputProps: inputProps() })); fireEvent.click(screen.getByLabelText('Switch to advanced view')) }

beforeEach(() => { localStorage.clear(); mounts = 0; pipWindow = makeWindow() })
afterEach(() => { cleanup(); delete (window as unknown as { documentPictureInPicture?: unknown }).documentPictureInPicture })

describe('Pop out (Document Picture-in-Picture)', () => {
  it('is not offered where the browser has no such window', () => {
    openAdvanced()
    expect(document.querySelector('[data-viewer-pip]')).toBeNull()
  })
  describe('where it exists', () => {
    beforeEach(() => { (window as unknown as { documentPictureInPicture: unknown }).documentPictureInPicture = { requestWindow: vi.fn(async () => pipWindow) } })

    it('moves the same stage (no second player) into the floating window and leaves a way back', async () => {
      openAdvanced()
      const stage = screen.getByTestId('player-view-wrapper').parentElement!
      expect(mounts).toBe(1)
      fireEvent.click(document.querySelector('[data-viewer-pip]')!)
      await waitFor(() => expect(pipWindow.document.body.contains(stage)).toBe(true))
      expect(screen.getByTestId('pip-placeholder')).toBeTruthy()
      expect(mounts).toBe(1) // moved, not rebuilt: playback and state survive
      expect(document.contains(stage)).toBe(false)
    })
    it('Bring back (and closing the window) puts the stage home and closes the window', async () => {
      openAdvanced()
      const stage = screen.getByTestId('player-view-wrapper').parentElement!
      fireEvent.click(document.querySelector('[data-viewer-pip]')!)
      await waitFor(() => expect(screen.getByTestId('pip-placeholder')).toBeTruthy())
      fireEvent.click(document.querySelector('[data-pip-restore]')!)
      expect(document.contains(stage)).toBe(true)
      expect(pipWindow.closed).toBe(true)
      expect(screen.queryByTestId('pip-placeholder')).toBeNull()
      // closing the window itself does the same
      fireEvent.click(document.querySelector('[data-viewer-pip]')!)
      await waitFor(() => expect(screen.getByTestId('pip-placeholder')).toBeTruthy())
      await act(async () => { pipWindow.fire('pagehide') })
      expect(document.contains(stage)).toBe(true)
      expect(screen.queryByTestId('pip-placeholder')).toBeNull()
    })
    it('brings the stage home when the player is removed while popped out', async () => {
      openAdvanced()
      fireEvent.click(document.querySelector('[data-viewer-pip]')!)
      await waitFor(() => expect(screen.getByTestId('pip-placeholder')).toBeTruthy())
      expect(() => cleanup()).not.toThrow()
      expect(pipWindow.closed).toBe(true)
    })
    it('says so plainly when the browser refuses the window', async () => {
      ;(window as unknown as { documentPictureInPicture: { requestWindow: () => Promise<never> } }).documentPictureInPicture = { requestWindow: vi.fn(async () => { throw new Error('no gesture') }) }
      openAdvanced()
      fireEvent.click(document.querySelector('[data-viewer-pip]')!)
      await waitFor(() => expect(document.querySelector('[data-pip-note]')!.textContent).toMatch(/mini player/i))
      expect(screen.queryByTestId('pip-placeholder')).toBeNull()
    })
    it('is not offered on a player without a transport', () => {
      render(createElement(PersonalizationPlayer, { inputProps: inputProps(), hideTransport: true }))
      expect(document.querySelector('[data-viewer-pip]')).toBeNull()
    })
  })
})
