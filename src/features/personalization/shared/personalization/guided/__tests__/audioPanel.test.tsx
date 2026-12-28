// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { newAudioTrack, type AudioTrack } from '../../preview/audioMix'

const state: { settings: Record<string, unknown>; exportQa?: unknown } = { settings: {} }
const updatePreviewComposition = vi.fn()
const addAudioTrack = vi.fn()
const removeAudioTrack = vi.fn()
vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({ previewSettings: state.settings, updatePreviewComposition, addAudioTrack, removeAudioTrack, exportQa: state.exportQa }),
}))
vi.mock('../editor/waveform', () => ({ loadWaveform: async () => ({ peaks: [0.2, 0.8, 0.5], durationSec: 4 }) }))

import { AudioPanel } from '../AudioPanel'

afterEach(() => { cleanup(); vi.clearAllMocks() })

const track = (p: Partial<AudioTrack> = {}) => newAudioTrack({ id: 't1', url: 'https://x/a.mp3', name: 'song.mp3', kind: 'music', ...p })
function open(settings: Record<string, unknown> = {}) {
  state.settings = { durationInFrames: 150, fps: 30, ...settings }
  render(<AudioPanel />)
  fireEvent.click(screen.getByTestId('audio-toggle-panel'))
}

describe('AudioPanel', () => {
  it('starts collapsed and shows the track count in its title', () => {
    state.settings = { durationInFrames: 150, fps: 30, audioTracks: [track(), track({ id: 't2' })] }
    render(<AudioPanel />)
    expect(screen.getByTestId('audio-toggle-panel').textContent).toContain('2 tracks')
    expect(screen.queryByTestId('audio-video-volume')).toBeNull()
  })

  it('video sound: volume, mute and solo write to the mix', () => {
    open()
    fireEvent.change(screen.getByTestId('audio-video-volume'), { target: { value: '0.3' } })
    expect(updatePreviewComposition).toHaveBeenLastCalledWith({ videoVolume: 0.3 })
    fireEvent.click(screen.getByTestId('audio-video-mute'))
    expect(updatePreviewComposition).toHaveBeenLastCalledWith({ videoMuted: true })
    fireEvent.click(screen.getByTestId('audio-video-solo'))
    expect(updatePreviewComposition).toHaveBeenLastCalledWith({ audioSolo: 'video' })
  })

  it('edits one track and leaves the others alone', () => {
    open({ audioTracks: [track(), track({ id: 't2', name: 'voice.wav', kind: 'voiceover' })] })
    const first = screen.getAllByTestId('audio-track')[0]
    fireEvent.change(first.querySelector('[data-testid="audio-track-volume"]')!, { target: { value: '0.25' } })
    const patch = updatePreviewComposition.mock.calls.at(-1)![0].audioTracks as AudioTrack[]
    expect(patch[0].volume).toBe(0.25)
    expect(patch[1].volume).toBe(1) // the voiceover default is untouched
  })

  it('ducking controls appear only with both a voiceover and music, and write the shared ducking settings', () => {
    open({ audioTracks: [track()] })
    expect(screen.queryByTestId('audio-ducking')).toBeNull()
    cleanup()
    open({ audioTracks: [track(), track({ id: 't2', kind: 'voiceover' })] })
    expect(screen.queryByTestId('audio-duck-depth')).toBeNull() // off until switched on
    fireEvent.click(screen.getByTestId('audio-ducking-on'))
    expect(updatePreviewComposition).toHaveBeenLastCalledWith({ ducking: { enabled: true } })
    cleanup()
    open({ audioTracks: [track(), track({ id: 't2', kind: 'voiceover' })], ducking: { enabled: true, depth: 0.5 } })
    fireEvent.change(screen.getByTestId('audio-duck-depth'), { target: { value: '80' } })
    expect(updatePreviewComposition).toHaveBeenLastCalledWith({ ducking: { enabled: true, depth: 0.8 } })
    fireEvent.change(screen.getByTestId('audio-duck-release'), { target: { value: '1.2' } })
    expect(updatePreviewComposition).toHaveBeenLastCalledWith({ ducking: { enabled: true, depth: 0.5, releaseSec: 1.2 } })
  })

  it('numeric fields set start, skip and fades, clamped', () => {
    open({ audioTracks: [track()] })
    fireEvent.change(screen.getByTestId('audio-start-t1'), { target: { value: '2.5' } })
    expect((updatePreviewComposition.mock.calls.at(-1)![0].audioTracks as AudioTrack[])[0].start).toBe(2.5)
    fireEvent.change(screen.getByTestId('audio-fadein-t1'), { target: { value: '99' } })
    expect((updatePreviewComposition.mock.calls.at(-1)![0].audioTracks as AudioTrack[])[0].fadeIn).toBe(30)
    fireEvent.change(screen.getByTestId('audio-fadeout-t1'), { target: { value: '' } })
    expect(updatePreviewComposition).toHaveBeenCalledTimes(2) // an emptied field is ignored
  })

  it('mute, solo (toggles off again), type change and delete', () => {
    open({ audioTracks: [track()] })
    fireEvent.click(screen.getByTestId('audio-track-mute'))
    expect((updatePreviewComposition.mock.calls.at(-1)![0].audioTracks as AudioTrack[])[0].muted).toBe(true)
    fireEvent.click(screen.getByTestId('audio-track-solo'))
    expect(updatePreviewComposition).toHaveBeenLastCalledWith({ audioSolo: 't1' })
    cleanup()
    open({ audioTracks: [track()], audioSolo: 't1' })
    fireEvent.click(screen.getByTestId('audio-track-solo'))
    expect(updatePreviewComposition).toHaveBeenLastCalledWith({ audioSolo: undefined })
    fireEvent.change(screen.getByTestId('audio-track-kind'), { target: { value: 'voiceover' } })
    expect((updatePreviewComposition.mock.calls.at(-1)![0].audioTracks as AudioTrack[])[0].kind).toBe('voiceover')
    fireEvent.click(screen.getByTestId('audio-track-delete'))
    expect(removeAudioTrack).toHaveBeenCalledWith('t1')
  })

  it('adds a valid file as the chosen kind and rejects an invalid one with a message', () => {
    open()
    fireEvent.click(screen.getByTestId('audio-add-voiceover'))
    const input = screen.getByTestId('audio-file') as HTMLInputElement
    const good = new File(['x'], 'voice.mp3', { type: 'audio/mpeg' })
    fireEvent.change(input, { target: { files: [good] } })
    expect(addAudioTrack).toHaveBeenCalledWith(good, 'voiceover')
    const bad = new File(['x'], 'notes.txt', { type: 'text/plain' })
    fireEvent.change(input, { target: { files: [bad] } })
    expect(addAudioTrack).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('audio-error').textContent).toMatch(/not an audio format/)
  })

  it('stops offering more tracks at the limit', () => {
    open({ audioTracks: Array.from({ length: 6 }, (_, i) => track({ id: `t${i}` })) })
    expect((screen.getByTestId('audio-add-music') as HTMLButtonElement).disabled).toBe(true)
  })

  it('draws a waveform bar positioned by the track start', async () => {
    open({ audioTracks: [track({ start: 1.5 })] })
    const bar = await screen.findByTestId('audio-wave-bar')
    expect(bar.style.left).toBe('30%') // 1.5 s of a 5 s video
  })
})

describe('Speech quality check in the audio panel', () => {
  const speech = (p: Record<string, unknown> = {}) => ({ language: 'en', script: 'Hi Sarah', source: 'transcribed', verified: true, confidence: 0.8, words: [{ word: 'Hi', startSec: 0.1, endSec: 0.4 }, { word: 'Sarah', startSec: 0.5, endSec: 1 }], ...p })
  it('always shows the project check, and never counts an unchecked item as passed', () => {
    open({ audioTracks: [track()] })
    expect(screen.getByTestId('project-qa')).toBeTruthy()
    expect(screen.getByTestId('project-qa-summary').textContent).not.toMatch(/^0 passed/i)
  })
  it('lists real findings for the project and recalculates when it changes', async () => {
    open({ audioTracks: [track({ id: 'v', kind: 'voiceover', start: 4.5, speech: speech({ source: 'estimated', verified: false, confidence: 0.4 }) })] })
    expect((await screen.findByTestId('qa-timing')).getAttribute('data-status')).toBe('review')
    expect((await screen.findByTestId('qa-overflow')).getAttribute('data-status')).toBe('fail')
    cleanup()
    open({ audioTracks: [track({ id: 'v', kind: 'voiceover', start: 0, speech: speech() })] })
    await screen.findByTestId('project-qa-summary')
    expect(screen.queryByTestId('qa-timing')).toBeNull()
    expect(screen.getByTestId('project-qa-summary').textContent).toMatch(/passed/)
  })
})
describe('AudioPanel: loop, volume points and ducking', () => {
  it('loop and volume points write to the track', () => {
    open({ audioTracks: [track()] })
    fireEvent.click(screen.getByTestId('audio-loop-t1'))
    expect((updatePreviewComposition.mock.calls.at(-1)![0].audioTracks as AudioTrack[])[0].loop).toBe(true)
    const keys = screen.getByTestId('audio-keys-t1')
    fireEvent.change(keys, { target: { value: '4:1, 0:1; 2:0.2, junk' } })
    fireEvent.blur(keys)
    expect((updatePreviewComposition.mock.calls.at(-1)![0].audioTracks as AudioTrack[])[0].volumeKeys).toEqual([{ t: 0, v: 1 }, { t: 2, v: 0.2 }, { t: 4, v: 1 }])
  })
  it('there is ONE ducking control (the old simple one is gone), offered only with both a voiceover and music', () => {
    open({ audioTracks: [track()] })
    expect(screen.queryByTestId('audio-ducking')).toBeNull()
    cleanup(); vi.clearAllMocks()
    open({ audioTracks: [track(), track({ id: 't2', kind: 'voiceover', name: 'voice.wav' })] })
    expect(screen.getAllByTestId('audio-ducking')).toHaveLength(1)
    expect(screen.queryByTestId('audio-duck')).toBeNull()
    expect(screen.queryByTestId('audio-duck-level')).toBeNull()
    expect(screen.getAllByText(/Lower (the )?music/i)).toHaveLength(1)
  })
  it('a project saved with the old simple setting shows it as the same values and the first edit moves it to the one setting', () => {
    open({ audioTracks: [track(), track({ id: 't2', kind: 'voiceover', name: 'voice.wav' })], audioDuck: { enabled: true, level: 0.4, attack: 0.5, release: 1 } })
    expect((screen.getByTestId('audio-ducking-on') as HTMLInputElement).checked).toBe(true)
    expect(Number((screen.getByTestId('audio-duck-depth') as HTMLInputElement).value)).toBe(60) // 1 - 0.4 level
    expect(Number((screen.getByTestId('audio-duck-attack') as HTMLInputElement).value)).toBe(0.5)
    expect(Number((screen.getByTestId('audio-duck-release') as HTMLInputElement).value)).toBe(1)
    expect(updatePreviewComposition).not.toHaveBeenCalled() // reading it does not rewrite the saved project
    fireEvent.change(screen.getByTestId('audio-duck-depth'), { target: { value: '80' } })
    const patch = updatePreviewComposition.mock.calls.at(-1)![0]
    expect(patch.ducking).toEqual({ enabled: true, depth: 0.8, attackSec: 0.5, releaseSec: 1 })
    expect('audioDuck' in patch && patch.audioDuck === undefined).toBe(true)
  })
  it('records the file length once the waveform is read, so ducking can end with the voiceover', async () => {
    open({ audioTracks: [track()] })
    await screen.findByTestId('audio-wave-strip')
    await vi.waitFor(() => expect(updatePreviewComposition.mock.calls.some((c) => (c[0].audioTracks as AudioTrack[])?.[0]?.fileDuration === 4)).toBe(true))
  })
})

