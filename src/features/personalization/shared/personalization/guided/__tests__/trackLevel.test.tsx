// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { newAudioTrack, type AudioTrack, type TrackLoudness } from '../../preview/audioMix'

const denoise = vi.fn<(url: string) => Promise<{ blob: Blob; durationSec: number }>>()
vi.mock('../../../../../../lib/audio/noiseReduce.js', () => ({ denoiseAudio: (u: string) => denoise(u) }))
const measure = vi.fn<(url: string) => Promise<TrackLoudness | null>>()
vi.mock('../../localAI/audio/mixPlan', () => ({ measureTrackLoudness: (u: string) => measure(u) }))

import { TrackLevel } from '../TrackLevel'

afterEach(() => { cleanup(); vi.clearAllMocks() })
let n = 0
const voice = (p: Partial<AudioTrack> = {}) => newAudioTrack({ id: 'v', url: `https://x/v${n++}.wav`, name: 'Narration', kind: 'voiceover', ...p })
const loud = (p: Partial<TrackLoudness> = {}): TrackLoudness => ({ lufs: -28, truePeakDb: -14, samplePeakDb: -14.1, clippedSamples: 0, silenceRatio: 0.2, activity: [], ...p })

describe('TrackLevel (narration level, normalize, readouts)', () => {
  it('shows measured loudness, peak, clipping and silence, with the gain applied', async () => {
    measure.mockResolvedValue(loud())
    render(<TrackLevel track={voice({ gainDb: 6 })} onChange={() => undefined} />)
    await waitFor(() => expect(screen.getByTestId('meter-lufs').textContent).toBe('Loudness -22.0 LUFS'))
    expect(screen.getByTestId('meter-peak').textContent).toBe('Peak -8.0 dBTP')
    expect(screen.getByTestId('meter-clip').textContent).toBe('No clipping')
    expect(screen.getByTestId('meter-silence').textContent).toBe('Silence 20%')
  })

  it('warns about clipped files and peaks over the limit', async () => {
    measure.mockResolvedValue(loud({ clippedSamples: 12, truePeakDb: 0.2 }))
    render(<TrackLevel track={voice()} onChange={() => undefined} />)
    await waitFor(() => expect(screen.getByTestId('meter-clip').textContent).toContain('12 clipped samples'))
  })

  it('the level slider writes gainDb in dB, and Reset puts it back to 0', async () => {
    measure.mockResolvedValue(loud())
    const onChange = vi.fn()
    render(<TrackLevel track={voice({ gainDb: 3 })} onChange={onChange} />)
    fireEvent.change(screen.getByTestId('audio-track-gain'), { target: { value: '12' } })
    expect(onChange).toHaveBeenLastCalledWith({ gainDb: 12 })
    fireEvent.click(screen.getByTestId('audio-track-gain-reset'))
    expect(onChange).toHaveBeenLastCalledWith({ gainDb: 0 })
  })

  it('Normalize to -16 LUFS sets the gain from the measurement', async () => {
    measure.mockResolvedValue(loud({ lufs: -28, truePeakDb: -16 }))
    const onChange = vi.fn()
    render(<TrackLevel track={voice()} onChange={onChange} />)
    fireEvent.click(screen.getByTestId('audio-track-normalize'))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ gainDb: 12 }))
    expect(screen.getByTestId('audio-track-normalize-note').textContent).toContain('about -16.0 LUFS')
  })

  it('stops at the peak ceiling and says the target was not reached', async () => {
    measure.mockResolvedValue(loud({ lufs: -24, truePeakDb: -4 }))
    const onChange = vi.fn()
    render(<TrackLevel track={voice()} onChange={onChange} />)
    fireEvent.click(screen.getByTestId('audio-track-normalize'))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ gainDb: 4.5 })) // peak may pass -1.5 dBTP by 2 dB (the mix limiter trims it)
    expect(screen.getByTestId('audio-track-normalize-note').textContent).toContain('would clip')
  })

  it('peaky speech reaches the target by letting the mix limiter trim the peaks, and the note says by how much', async () => {
    measure.mockResolvedValue(loud({ lufs: -25.2, truePeakDb: -9.5 }))
    const onChange = vi.fn()
    render(<TrackLevel track={voice()} onChange={onChange} />)
    fireEvent.click(screen.getByTestId('audio-track-normalize'))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ gainDb: 9.2 }))
    expect(screen.getByTestId('audio-track-normalize-note').textContent).toContain('trims its peaks by up to 1.2 dB')
  })

  it('offers Normalize for narration only, and reports a clip it cannot measure', async () => {
    measure.mockResolvedValue(null)
    render(<TrackLevel track={newAudioTrack({ id: 'm', url: 'https://x/m.mp3', name: 'song', kind: 'music' })} onChange={() => undefined} />)
    expect(screen.queryByTestId('audio-track-normalize')).toBeNull()
    await waitFor(() => expect(screen.getByTestId('audio-track-meter').textContent).toContain('could not be measured'))
  })

  it('Reduce background noise swaps the track file for the cleaned copy (kept for Undo), only on narration', async () => {
    measure.mockResolvedValue(loud())
    denoise.mockResolvedValue({ blob: new Blob([new Uint8Array(4)], { type: 'audio/wav' }), durationSec: 1 })
    URL.createObjectURL = vi.fn(() => 'blob:cleaned')
    const onChange = vi.fn()
    const t = voice()
    render(<TrackLevel track={t} onChange={onChange} />)
    fireEvent.click(screen.getByTestId('audio-track-denoise'))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ url: 'blob:cleaned', originalUrl: t.url, denoised: true, loudness: undefined }))
    expect(denoise).toHaveBeenCalledWith(t.url)
    cleanup()
    const onChange2 = vi.fn()
    render(<TrackLevel track={voice({ url: 'blob:cleaned', originalUrl: 'https://x/orig.wav', denoised: true })} onChange={onChange2} />)
    expect((screen.getByTestId('audio-track-denoise') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('audio-track-denoise-undo'))
    expect(onChange2).toHaveBeenCalledWith({ url: 'https://x/orig.wav', originalUrl: undefined, denoised: false, loudness: undefined })
    cleanup()
    render(<TrackLevel track={voice({ kind: 'music' })} onChange={() => undefined} />)
    expect(screen.queryByTestId('audio-track-denoise')).toBeNull()
  })
})
