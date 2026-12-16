// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ transcribed: [] as string[], previewVideo: null as null | { url?: string; audioUrl?: string | null }, sourceMedia: 'https://example.test/opened-demo.mp4' }))

vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({ source: { id: 'demo-1', sourceMedia: h.sourceMedia }, previewVideo: h.previewVideo, previewSettings: { audioTracks: [] }, addAudioTrack: vi.fn(), removeAudioTrack: vi.fn(), updatePreviewComposition: vi.fn() }),
}))
vi.mock('../../localAI/voice/useLocalVoice', () => ({ useLocalVoice: () => ({ engine: null, state: null, ensure: vi.fn() }) }))
vi.mock('../../preview/remoteMedia', () => ({ toPlayablePreviewMediaUrl: (u: string) => u }))
vi.mock('../../localAI/engine', () => ({
  WHISPER_CHOICES: [{ id: 'base', label: 'Accurate timing (80 MB)' }],
  transcribeVideo: vi.fn(async (url: string) => { h.transcribed.push(url); return { words: [], text: '' } }),
}))

import { TranscriptVariableEditor } from '../TranscriptVariableEditor'

afterEach(() => { cleanup(); h.transcribed = []; h.previewVideo = null })

describe('TranscriptVariableEditor source video', () => {
  it('transcribes the video picked in step 2, not the demo that was opened', async () => {
    h.previewVideo = { url: 'blob:uploaded-speech.mp4' }
    render(<TranscriptVariableEditor profile={{}} />)
    fireEvent.click(screen.getByTestId('transcript-start'))
    await waitFor(() => expect(h.transcribed.length).toBe(1))
    expect(h.transcribed[0]).toBe('blob:uploaded-speech.mp4')
  })

  it('falls back to the opened demo when no other video was picked', async () => {
    render(<TranscriptVariableEditor profile={{}} />)
    fireEvent.click(screen.getByTestId('transcript-start'))
    await waitFor(() => expect(h.transcribed).toEqual(['https://example.test/opened-demo.mp4']))
  })
})
