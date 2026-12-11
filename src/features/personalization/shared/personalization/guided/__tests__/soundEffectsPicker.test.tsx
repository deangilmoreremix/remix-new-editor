// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const addAudioTrack = vi.fn()
const state: { tracks: unknown[]; epoch: number } = { tracks: [], epoch: 0 }
vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({ previewSettings: { audioTracks: state.tracks }, addAudioTrack, getSessionEpoch: () => state.epoch }),
}))

import { SoundEffectsPicker } from '../SoundEffectsPicker'
import { availableSounds } from '../../../../../../cinegen/lib/occ/sound-library'

afterEach(() => { cleanup(); vi.clearAllMocks(); state.tracks = []; state.epoch = 0; vi.unstubAllGlobals() })

describe('SoundEffectsPicker', () => {
  it('lists every shipped sound effect (39)', () => {
    render(<SoundEffectsPicker />)
    expect(availableSounds()).toHaveLength(39)
    expect(screen.getAllByTestId(/^sound-add-/)).toHaveLength(39)
  })

  it('search narrows the list', () => {
    render(<SoundEffectsPicker />)
    fireEvent.change(screen.getByLabelText('Search sound effects'), { target: { value: 'zzzz-no-match' } })
    expect(screen.queryAllByTestId(/^sound-add-/)).toHaveLength(0)
  })

  it('drops a sound whose project was closed or replaced while it downloaded', async () => {
    let release: (v: unknown) => void = () => {}
    const fetchMock = vi.fn().mockReturnValue(new Promise((resolve) => { release = resolve }))
    vi.stubGlobal('fetch', fetchMock)
    render(<SoundEffectsPicker />)
    fireEvent.click(screen.getByTestId(`sound-add-${availableSounds()[0].id}`))
    state.epoch += 1 // the project ended before the download finished
    release({ ok: true, blob: async () => new Blob(['x'], { type: 'audio/mpeg' }) })
    await waitFor(() => expect((screen.getByTestId(`sound-add-${availableSounds()[0].id}`) as HTMLButtonElement).disabled).toBe(false))
    expect(addAudioTrack).not.toHaveBeenCalled()
  })

  it('adding fetches the file from the app and adds it as a music track', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['x'], { type: 'audio/mpeg' }) })
    vi.stubGlobal('fetch', fetchMock)
    render(<SoundEffectsPicker />)
    const first = availableSounds()[0]
    fireEvent.click(screen.getByTestId(`sound-add-${first.id}`))
    await waitFor(() => expect(addAudioTrack).toHaveBeenCalledTimes(1))
    expect(fetchMock).toHaveBeenCalledWith(`/sound-effects/${first.id}.mp3`)
    const [file, kind] = addAudioTrack.mock.calls[0]
    expect(file.name).toBe(`${first.name}.mp3`)
    expect(kind).toBe('music')
  })

  it('shows an error when the file cannot be fetched', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    render(<SoundEffectsPicker />)
    fireEvent.click(screen.getByTestId(`sound-add-${availableSounds()[0].id}`))
    await waitFor(() => expect(screen.getByTestId('sound-error')).toBeTruthy())
    expect(addAudioTrack).not.toHaveBeenCalled()
  })

  it('says so when the provider refuses the track because another add took the last slot', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, blob: async () => new Blob(['x'], { type: 'audio/mpeg' }) }))
    addAudioTrack.mockResolvedValueOnce(false)
    render(<SoundEffectsPicker />)
    fireEvent.click(screen.getByTestId(`sound-add-${availableSounds()[0].id}`))
    await waitFor(() => expect(screen.getByTestId('sound-error').textContent).toMatch(/up to/))
  })
})
