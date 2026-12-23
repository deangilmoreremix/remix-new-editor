// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DemoPersonalizeProvider, useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { VideoLayersPanel } from '../VideoLayersPanel'

let latest: ReturnType<typeof useDemoPersonalize> | null = null
function Spy(): null { latest = useDemoPersonalize(); return null }
function mount() {
  render(<DemoPersonalizeProvider testMode><Spy /><VideoLayersPanel /></DemoPersonalizeProvider>)
  fireEvent.click(screen.getByTestId('video-layers-toggle'))
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); latest = null })

describe('VideoLayersPanel: add from a file', () => {
  it('adds a muted layer named after the file with a blob address', () => {
    const url = vi.fn(() => 'blob:http://x/abc')
    Object.assign(URL, { createObjectURL: url })
    mount()
    const file = new File([new Uint8Array(4)], 'presenter.mp4', { type: 'video/mp4' })
    fireEvent.change(screen.getByTestId('video-layer-file'), { target: { files: [file] } })
    const layers = latest!.previewSettings.videoLayers!
    expect(layers).toHaveLength(1)
    expect(layers[0]).toMatchObject({ name: 'presenter.mp4', src: 'blob:http://x/abc', muted: true })
    expect(url).toHaveBeenCalledWith(file)
    expect(screen.getByTestId('video-layer-message').textContent).toMatch(/stays in this browser tab/)
  })

  it('refuses a file that is not a video', () => {
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x') })
    mount()
    fireEvent.change(screen.getByTestId('video-layer-file'), { target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] } })
    expect(latest!.previewSettings.videoLayers).toBeUndefined()
    expect(screen.getByTestId('video-layer-message').textContent).toMatch(/Choose a video file/)
  })
})
