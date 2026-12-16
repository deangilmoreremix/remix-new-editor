// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

type Track = { id: string; name: string; muted: boolean; length: number }
const h = vi.hoisted(() => ({ tracks: [] as Track[], update: vi.fn(), setPreviewVideo: vi.fn() }))
vi.mock('../useMixSpeech', () => ({ useMixSpeech: () => ({ voiceovers: h.tracks, track: h.tracks[0], setId: () => undefined, audio: new Blob(['wav'], { type: 'audio/wav' }), problem: null }) }))
vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({ previewVideo: { url: 'https://cdn.test/v.mp4', poster: null, title: 'Source', kind: 'uploaded' }, setPreviewVideo: h.setPreviewVideo, previewSettings: { audioTracks: h.tracks }, updatePreviewComposition: h.update }),
}))
vi.mock('@ohb/lib/authConfig', () => ({ useAuthConfig: () => ({ apiKey: 'key-1' }) }))

import { DubPanel } from '../DubPanel'
import { silenceTrack, silenceTracks } from '../mixMute'

const deps = {
  fetchVideo: vi.fn(async () => new Blob(['v'], { type: 'video/mp4' })),
  muxAudio: vi.fn(async () => ({ blob: new Blob(['vs'], { type: 'video/mp4' }) })),
  uploadFile: vi.fn(async () => 'https://cdn.test/up/p.mp4'),
}
const base = { deps: { processV2V: vi.fn(async () => ({ url: 'https://cdn.test/dubbed.mp4' })), estimateV2VCost: vi.fn(async () => ({ cost: 1, currency: 'USD' })) } as never, languages: ['English', 'Spanish'], apiKeyOverride: 'k', audio: new Blob(['wav'], { type: 'audio/wav' }), personalizedDeps: deps }

afterEach(() => { cleanup(); h.update.mockReset(); h.setPreviewVideo.mockReset(); h.tracks = [] })

async function runPersonalizedDub() {
  fireEvent.click(screen.getByTestId('dub-toggle'))
  fireEvent.click(screen.getByTestId('dub-mode-personalized'))
  fireEvent.click(screen.getByTestId('dub-agree'))
  fireEvent.click(screen.getByTestId('dub-start'))
  await waitFor(() => expect(screen.getByTestId('dub-done')).toBeTruthy())
}

describe('a personalized dub and the speech that is also in the audio mix', () => {
  it('mutes the mix copy once the dub is applied and un-mutes it when the original video comes back', async () => {
    h.tracks = [{ id: 't1', name: 'Hello Bella', muted: false, length: 6 }]
    render(<DubPanel {...base} onPersonalizedApplied={() => { h.update('muted'); return () => h.update('restored') }} />)
    await runPersonalizedDub()
    expect(h.update).toHaveBeenCalledWith('muted')
    fireEvent.click(screen.getByTestId('dub-undo'))
    expect(h.update).toHaveBeenLastCalledWith('restored')
  })

  it('silenceTrack mutes only the speech track and restores it, leaves a track the person already muted alone, and skips one that is gone', () => {
    let tracks = [{ id: 't1', muted: false }, { id: 't2', muted: false }]
    const update = vi.fn((p: { audioTracks: typeof tracks }) => { tracks = p.audioTracks })
    const restore = silenceTrack(() => tracks, update, 't1')!
    expect(tracks).toEqual([{ id: 't1', muted: true }, { id: 't2', muted: false }])
    restore()
    expect(tracks).toEqual([{ id: 't1', muted: false }, { id: 't2', muted: false }])

    tracks = [{ id: 't1', muted: true }]; update.mockClear()
    expect(silenceTrack(() => tracks, update, 't1')).toBeUndefined()
    expect(update).not.toHaveBeenCalled() // it was already muted by the person: neither muted nor un-muted by the dub

    tracks = [{ id: 't1', muted: false }]
    const gone = silenceTrack(() => tracks, update, 't1')!
    tracks = []; update.mockClear(); gone()
    expect(update).not.toHaveBeenCalled()
    expect(silenceTrack(() => tracks, update, undefined)).toBeUndefined()
  })

  it('silenceTracks mutes several tracks in one update and restores exactly those', () => {
    let tracks = [{ id: 'a', muted: false }, { id: 'b', muted: true }, { id: 'c', muted: false }]
    const update = vi.fn((p: { audioTracks: typeof tracks }) => { tracks = p.audioTracks })
    const restore = silenceTracks(() => tracks, update, ['a', 'b', 'c'])!
    expect(update).toHaveBeenCalledTimes(1)
    expect(tracks).toEqual([{ id: 'a', muted: true }, { id: 'b', muted: true }, { id: 'c', muted: true }])
    restore()
    expect(tracks).toEqual([{ id: 'a', muted: false }, { id: 'b', muted: true }, { id: 'c', muted: false }]) // b stays muted: the person muted it
    expect(silenceTracks(() => tracks, update, [])).toBeUndefined()
  })
})
