// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ tracks: [] as Array<{ id: string; url: string; name: string; kind: string; length?: number }>, video: { url: 'https://cdn.test/v.mp4', poster: null, title: 'Source', kind: 'uploaded' } }))
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ previewSettings: { audioTracks: h.tracks }, previewVideo: h.video, setPreviewVideo: vi.fn() }) }))
vi.mock('@ohb/lib/authConfig', () => ({ useAuthConfig: () => ({ apiKey: 'k' }) }))

import { LipSyncFromMix } from '../LipSyncFromMix'

afterEach(() => { cleanup(); h.tracks = []; vi.unstubAllGlobals() })

describe('LipSyncFromMix', () => {
  it('renders nothing until a spoken line is in the audio mix', () => {
    h.tracks = [{ id: 'm', url: 'https://cdn.test/m.mp3', name: 'Music', kind: 'music' }]
    const { container } = render(<LipSyncFromMix />)
    expect(container.innerHTML).toBe('')
  })
  it('offers lip sync for a voiceover track, reads it, and starts nothing by itself', async () => {
    h.tracks = [{ id: 'v1', url: 'https://cdn.test/v1.wav', name: 'Spoken hello', kind: 'voiceover', length: 4 }]
    const fetchMock = vi.fn(async () => new Response(new Blob(['wav'], { type: 'audio/wav' })))
    vi.stubGlobal('fetch', fetchMock)
    render(<LipSyncFromMix />)
    expect(screen.getByTestId('lipsync-from-mix')).toBeTruthy()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('https://cdn.test/v1.wav'))
    fireEvent.click(screen.getByTestId('lipsync-toggle'))
    expect(screen.getByTestId('lipsync-cost').textContent).toMatch(/uses credits/)
    expect((screen.getByTestId('lipsync-start') as HTMLButtonElement).disabled).toBe(true)
  })
  it('lets the person choose between several voiceovers', () => {
    h.tracks = [{ id: 'a', url: 'https://cdn.test/a.wav', name: 'Line A', kind: 'voiceover' }, { id: 'b', url: 'https://cdn.test/b.wav', name: 'Line B', kind: 'voiceover' }]
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Blob(['x']))))
    render(<LipSyncFromMix />)
    expect(screen.getByTestId('lipsync-track')).toBeTruthy()
  })
})
