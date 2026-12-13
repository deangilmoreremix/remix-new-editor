// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'

type T = { id: string; url: string; name: string; kind: string; start?: number; trimStart?: number; length?: number }
const h = vi.hoisted(() => ({ tracks: [] as T[], fps: 30, frames: 150 }))
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ previewSettings: { audioTracks: h.tracks, fps: h.fps, durationInFrames: h.frames } }) }))
vi.mock('../LipSyncPanel', () => ({ LipSyncPanel: ({ audio }: { audio: Blob | null }) => <div data-testid="audio-size">{audio ? String(audio.size) : 'none'}</div> }))

import { LipSyncFromMix } from '../LipSyncFromMix'

const SR = 8000
const decoded = vi.fn()
class FakeContext {
  constructor() { decoded.mockClear() }
  decodeAudioData() { decoded(); return Promise.resolve({ duration: 1, length: SR, numberOfChannels: 1, sampleRate: SR, getChannelData: () => new Float32Array(SR).fill(0.5) }) }
  close() { return Promise.resolve() }
}
const wavSize = (samples: number) => String(44 + samples * 2)
const track = (over: Partial<T> = {}): T => ({ id: 'v', url: 'https://cdn.test/v.wav', name: 'Spoken hello', kind: 'voiceover', ...over })

afterEach(() => { cleanup(); h.tracks = []; h.fps = 30; h.frames = 150; vi.unstubAllGlobals() })

describe('LipSyncFromMix hands over the speech as the video plays it', () => {
  it('a track that plays its whole file from the start is sent as it is, with no decoding', async () => {
    vi.stubGlobal('AudioContext', FakeContext)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('wav', { headers: { 'content-type': 'audio/wav' } })))
    h.tracks = [track()]
    render(<LipSyncFromMix />)
    await waitFor(() => expect(screen.getByTestId('audio-size').textContent).toBe('3'))
  })
  it('a track that starts later is laid out with silence in front, so the lips follow the speech people hear', async () => {
    vi.stubGlobal('AudioContext', FakeContext)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x')))
    h.tracks = [track({ start: 2 })] // 2 s delay + the 1 s file = 3 s of audio at 8 kHz
    render(<LipSyncFromMix />)
    await waitFor(() => expect(screen.getByTestId('audio-size').textContent).toBe(wavSize(3 * SR)))
  })
  it('skips the trimmed front and stops at the length', async () => {
    vi.stubGlobal('AudioContext', FakeContext)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x')))
    h.tracks = [track({ trimStart: 0.25, length: 0.5 })] // 0.5 s of speech from the middle of the file
    render(<LipSyncFromMix />)
    await waitFor(() => expect(screen.getByTestId('audio-size').textContent).toBe(wavSize(0.5 * SR)))
  })
  it('prepares the audio again when a timing changes', async () => {
    vi.stubGlobal('AudioContext', FakeContext)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x')))
    h.tracks = [track({ start: 1 })]
    const view = render(<LipSyncFromMix />)
    await waitFor(() => expect(screen.getByTestId('audio-size').textContent).toBe(wavSize(2 * SR)))
    h.tracks = [track({ start: 3 })]
    view.rerender(<LipSyncFromMix />)
    await waitFor(() => expect(screen.getByTestId('audio-size').textContent).toBe(wavSize(4 * SR)))
  })
  it('a track that starts in the last frame of the video is still prepared, and does not run past the video', async () => {
    vi.stubGlobal('AudioContext', FakeContext)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x')))
    h.tracks = [track({ start: 99 })] // past the end: the mix clamps it to the last frame (4.9667 s of a 5 s video)
    render(<LipSyncFromMix />)
    // The speech is cut at the end of the video: 5 s of audio at 8 kHz, not 4.97 s of silence plus the whole 1 s file.
    await waitFor(() => expect(screen.getByTestId('audio-size').textContent).toBe(wavSize(5 * SR)))
  })
})
