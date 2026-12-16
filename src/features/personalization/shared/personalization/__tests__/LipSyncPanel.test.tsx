// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LipSyncPanel } from '../guided/LipSyncPanel'

const video = { url: 'https://cdn.test/v.mp4', poster: null, title: 'Promo', kind: 'uploaded' as const }
const ctx = vi.hoisted(() => ({ settings: undefined as { videoTrimStart?: number; videoRate?: number } | undefined, setPreviewVideo: vi.fn() }))
vi.mock('../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ previewVideo: video, setPreviewVideo: ctx.setPreviewVideo, previewSettings: ctx.settings }) }))
vi.mock('@ohb/lib/authConfig', () => ({ useAuthConfig: () => ({ apiKey: 'test-key' }) }))

// The provider code is loaded only when Start is pressed; hold that load open so the moment before the first stage can be tested.
const gate = vi.hoisted(() => {
  let release: () => void = () => {}
  const open = new Promise<void>((resolve) => { release = resolve })
  return { open, release: () => release(), uploads: vi.fn(), process: vi.fn(), run: vi.fn() }
})
vi.mock('../lipSyncJob', async (orig) => ({ ...(await orig<typeof import('../lipSyncJob')>()), runLipSync: gate.run }))
vi.mock('@ohb/packages/studio/src/muapi', async () => {
  await gate.open
  return { uploadFile: gate.uploads, processLipSync: gate.process }
})

const MODELS = [{ id: 'vid-a', name: 'Video A', category: 'video', hasPrompt: false, inputs: { resolution: { enum: ['720p'], default: '720p' } } }]
afterEach(() => { cleanup(); ctx.settings = undefined; ctx.setPreviewVideo.mockReset() })

describe('LipSyncPanel start button', () => {
  it('refuses a second start while the provider code is still loading, so one confirmation cannot launch two charged jobs', async () => {
    gate.run.mockReset()
    gate.run.mockImplementation(() => new Promise(() => {})) // a job that never reports a stage, like one still being uploaded
    render(<LipSyncPanel audio={new Blob(['wav'], { type: 'audio/wav' })} sampleAudio={false} stale={false} models={MODELS} />)
    fireEvent.click(screen.getByTestId('lipsync-toggle'))
    fireEvent.click(screen.getByTestId('lipsync-agree'))
    const start = screen.getByTestId('lipsync-start') as HTMLButtonElement
    expect(start.disabled).toBe(false)

    fireEvent.click(start) // the load is held open, so no stage has been reported yet
    expect(start.disabled).toBe(true) // set at once, not only after the first stage
    fireEvent.click(start)
    fireEvent.click(start)

    await act(async () => { gate.release() })
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    expect(gate.run).toHaveBeenCalledTimes(1)
  })
})


describe('LipSyncPanel with a trimmed or sped-up video', () => {
  const open = (props: Partial<Parameters<typeof LipSyncPanel>[0]> = {}) => {
    const view = render(<LipSyncPanel audio={new Blob(['wav'], { type: 'audio/wav' })} sampleAudio={false} stale={false} models={MODELS} {...props} />)
    fireEvent.click(screen.getByTestId('lipsync-toggle'))
    fireEvent.click(screen.getByTestId('lipsync-agree'))
    return view
  }

  it('does not allow a start while the preview trims the start, because the speech would not line up with the mouth', () => {
    ctx.settings = { videoTrimStart: 5 }
    open()
    expect(screen.getByTestId('lipsync-blocked').textContent).toMatch(/trimmed or sped up/)
    expect((screen.getByTestId('lipsync-start') as HTMLButtonElement).disabled).toBe(true)
  })

  it('does not allow a start while the preview changes the speed', () => {
    ctx.settings = { videoRate: 2 }
    open()
    expect(screen.getByTestId('lipsync-blocked').textContent).toMatch(/trimmed or sped up/)
    expect((screen.getByTestId('lipsync-start') as HTMLButtonElement).disabled).toBe(true)
  })

  it('starts as before at the whole clip and normal speed', () => {
    ctx.settings = { videoTrimStart: 0, videoRate: 1 }
    open()
    expect(screen.queryByTestId('lipsync-blocked')).toBeNull()
    expect((screen.getByTestId('lipsync-start') as HTMLButtonElement).disabled).toBe(false)
  })

  it('does not put a result on the preview when the trim was set while the lips were being matched', async () => {
    gate.release()
    gate.run.mockReset()
    let finish: (r: { url: string }) => void = () => {}
    gate.run.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    ctx.settings = {}
    const view = open()
    await act(async () => { fireEvent.click(screen.getByTestId('lipsync-start')) })
    await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
    expect(gate.run).toHaveBeenCalledTimes(1)
    ctx.settings = { videoTrimStart: 3 } // the person trims the video while the provider works
    view.rerender(<LipSyncPanel audio={new Blob(['wav'], { type: 'audio/wav' })} sampleAudio={false} stale={false} models={MODELS} />)
    await act(async () => { finish({ url: 'https://cdn.test/synced.mp4' }) })
    await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
    expect(ctx.setPreviewVideo).not.toHaveBeenCalled()
    expect(screen.getByRole('alert').textContent).toMatch(/trimmed or its speed was changed/)
  })
})
