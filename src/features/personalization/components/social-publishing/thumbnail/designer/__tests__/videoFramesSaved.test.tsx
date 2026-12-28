// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import VideoFramesPanel from '../VideoFramesPanel'
import type { VideoFrameRef } from '../model'

const capture = vi.fn(async (t: number) => `data:image/jpeg;base64,T${t}`)
const dispose = vi.fn()
const open = vi.fn()
vi.mock('../personalized', async (orig) => ({ ...(await orig<object>()), openFrameSource: (...a: unknown[]) => open(...a), extractBest: vi.fn() }))

const source = (duration = 48.2) => ({ duration, width: 1920, height: 1080, capture, dispose, seekDraw: vi.fn() })
const saved: VideoFrameRef = { name: 'intro.mp4', url: 'https://cdn.example.com/intro.mp4', time: 12.3, duration: 48.2, as: 'picture' }
const chooseFile = (name: string) => fireEvent.change(screen.getByLabelText('Choose a video'), { target: { files: [new File(['x'], name, { type: 'video/mp4' })] } })

beforeEach(() => { vi.clearAllMocks(); open.mockImplementation(async () => source()) })

describe('video frame: the moment kept with the design', () => {
  it('shows which moment of which video the design uses', () => {
    render(<VideoFramesPanel savedFrame={saved} onUseBackground={vi.fn()} onUsePicture={vi.fn()} onUseForGif={vi.fn()} />)
    expect(screen.getByTestId('saved-frame').textContent).toMatch(/0:12.*intro\.mp4.*picture/)
  })
  it('offers to reopen a saved video that has a web address, at that moment', async () => {
    render(<VideoFramesPanel savedFrame={saved} onUseBackground={vi.fn()} onUsePicture={vi.fn()} onUseForGif={vi.fn()} />)
    fireEvent.click(screen.getByTestId('open-saved-video'))
    await waitFor(() => expect(screen.getByTestId('frame-restored').textContent).toMatch(/Back at 0:12/))
    expect(open).toHaveBeenCalledWith('https://cdn.example.com/intro.mp4')
    expect((screen.getByLabelText(/Or choose a moment/) as HTMLInputElement).value).toBe('12.3')
  })
  it('a saved video with no web address asks the person to choose it again, and says the frame stays', () => {
    render(<VideoFramesPanel savedFrame={{ ...saved, url: undefined }} onUseBackground={vi.fn()} onUsePicture={vi.fn()} onUseForGif={vi.fn()} />)
    expect(screen.queryByTestId('open-saved-video')).toBeNull()
    expect(screen.getByTestId('saved-frame').textContent).toMatch(/Choose that video again/)
  })
  it('choosing the same file again returns to the saved moment', async () => {
    render(<VideoFramesPanel savedFrame={{ ...saved, url: undefined }} onUseBackground={vi.fn()} onUsePicture={vi.fn()} onUseForGif={vi.fn()} />)
    chooseFile('intro.mp4')
    await waitFor(() => expect(screen.getByTestId('frame-restored').textContent).toMatch(/Back at 0:12/))
    expect((screen.getByLabelText(/Or choose a moment/) as HTMLInputElement).value).toBe('12.3')
  })
  it('a different video gets a warning, not a silent jump', async () => {
    open.mockImplementation(async () => source(300))
    render(<VideoFramesPanel savedFrame={{ ...saved, url: undefined }} onUseBackground={vi.fn()} onUsePicture={vi.fn()} onUseForGif={vi.fn()} />)
    chooseFile('other.mp4')
    await waitFor(() => expect(screen.getByTestId('frame-restored').textContent).toMatch(/saved frame came from a 0:48 video/))
    expect((screen.getByLabelText(/Or choose a moment/) as HTMLInputElement).value).toBe('0')
  })
  it('First frame and Last frame move the moment to the two ends', async () => {
    render(<VideoFramesPanel onUseBackground={vi.fn()} onUsePicture={vi.fn()} onUseForGif={vi.fn()} />)
    chooseFile('intro.mp4'); await screen.findByTestId('frame-last')
    const slider = screen.getByLabelText(/Or choose a moment/) as HTMLInputElement
    fireEvent.click(screen.getByTestId('frame-last')); expect(slider.value).toBe('48.2')
    fireEvent.click(screen.getByTestId('frame-first')); expect(slider.value).toBe('0')
  })
  it('using a frame reports the video, the moment and what it was used for', async () => {
    const onUsePicture = vi.fn(); const onUseBackground = vi.fn()
    render(<VideoFramesPanel onUseBackground={onUseBackground} onUsePicture={onUsePicture} onUseForGif={vi.fn()} />)
    chooseFile('intro.mp4'); await screen.findByTestId('frame-last')
    fireEvent.change(screen.getByLabelText(/Or choose a moment/), { target: { value: '7.5' } })
    fireEvent.click(screen.getByText('Add as picture'))
    await waitFor(() => expect(onUsePicture).toHaveBeenCalled())
    expect(onUsePicture.mock.calls[0][0]).toBe('data:image/jpeg;base64,T7.5')
    expect(onUsePicture.mock.calls[0][1]).toEqual({ name: 'intro.mp4', time: 7.5, duration: 48.2, width: 1920, height: 1080, as: 'picture' })
    fireEvent.click(screen.getByText('Use as background'))
    await waitFor(() => expect(onUseBackground).toHaveBeenCalled())
    expect(onUseBackground.mock.calls[0][1]).toMatchObject({ as: 'background', time: 7.5 })
  })
  it('a video opened from a web address keeps that address for next time; a chosen file never keeps a path', async () => {
    const onUsePicture = vi.fn()
    render(<VideoFramesPanel videoUrl="https://cdn.example.com/a.mp4" onUseBackground={vi.fn()} onUsePicture={onUsePicture} onUseForGif={vi.fn()} />)
    fireEvent.click(screen.getByText('Use the current video')); await screen.findByTestId('frame-last')
    fireEvent.click(screen.getByText('Add as picture')); await waitFor(() => expect(onUsePicture).toHaveBeenCalled())
    expect(onUsePicture.mock.calls[0][1].url).toBe('https://cdn.example.com/a.mp4')
  })
  it('a blob address is not kept', async () => {
    const onUsePicture = vi.fn()
    render(<VideoFramesPanel videoUrl="blob:https://app.example/xyz" onUseBackground={vi.fn()} onUsePicture={onUsePicture} onUseForGif={vi.fn()} />)
    fireEvent.click(screen.getByText('Use the current video')); await screen.findByTestId('frame-last')
    fireEvent.click(screen.getByText('Add as picture')); await waitFor(() => expect(onUsePicture).toHaveBeenCalled())
    expect('url' in onUsePicture.mock.calls[0][1]).toBe(false)
  })
})
