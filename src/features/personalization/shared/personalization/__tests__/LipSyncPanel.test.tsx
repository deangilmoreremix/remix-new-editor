// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LipSyncPanel } from '../guided/LipSyncPanel'

const video = { url: 'https://cdn.test/v.mp4', poster: null, title: 'Promo', kind: 'uploaded' as const }
vi.mock('../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ previewVideo: video, setPreviewVideo: vi.fn() }) }))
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
afterEach(cleanup)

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
