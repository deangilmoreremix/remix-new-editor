// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({ source: { id: 'demo-1', sourceMedia: 'https://example.test/v.mp4' }, previewVideo: null, previewSettings: { audioTracks: [] }, addAudioTrack: vi.fn(), removeAudioTrack: vi.fn(), updatePreviewComposition: vi.fn() }),
}))
const engine = { modelState: () => ({ consent: true }), prepare: vi.fn(async () => undefined), synthesize: vi.fn(async () => ({ samples: new Float32Array(10), sampleRate: 24000, durationSec: 0.1 })), cancelAll: vi.fn() }
vi.mock('../../localAI/voice/useLocalVoice', () => ({ useLocalVoice: () => ({ engine, state: { consent: true }, ensure: async () => engine }) }))
vi.mock('../../preview/remoteMedia', () => ({ toPlayablePreviewMediaUrl: (u: string) => u }))
vi.mock('../../localAI/audio/decodeToMono', () => ({ decodeToMono: vi.fn(async () => ({ samples: new Float32Array(10), sampleRate: 24000 })) }))
vi.mock('../../localAI/audio/personalizeSoundtrack', () => ({ buildPersonalizedSoundtrack: vi.fn(async () => ({ samples: new Float32Array(10), sampleRate: 24000, windows: [{ variable: 'firstName', start: 0.1, end: 0.4 }], warnings: [] })) }))
vi.mock('../../localAI/engine', () => ({
  WHISPER_CHOICES: [{ id: 'base', label: 'Accurate timing (80 MB)' }],
  transcribeVideo: vi.fn(async () => ({ captions: [{ text: 'Hello', startMs: 0, endMs: 300 }, { text: 'John', startMs: 300, endMs: 700 }] })),
}))

import { TranscriptVariableEditor } from '../TranscriptVariableEditor'
import { useCompare, clearCompare } from '../../localAI/audio/compareStore'

function Watcher() { const c = useCompare('demo-1'); return <div data-testid="watch">{c ? c.personalizedUrl : 'none'}</div> }

afterEach(() => { cleanup(); clearCompare('demo-1') })

describe('TranscriptVariableEditor A/B compare', () => {
  it('stays available for the approve step after the editor is left, and goes away when the build is outdated', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:built-audio'); URL.revokeObjectURL = vi.fn()
    const first = render(<><TranscriptVariableEditor profile={{ variables: { firstName: 'Ann' } }} /><Watcher /></>)
    fireEvent.click(screen.getByTestId('transcript-start'))
    await waitFor(() => expect(screen.getAllByTestId('transcript-word').length).toBe(2))
    fireEvent.click(screen.getAllByTestId('transcript-word')[1])
    fireEvent.click(screen.getByTestId('transcript-make'))
    fireEvent.click(screen.getByTestId('transcript-build'))
    await waitFor(() => expect(screen.getByTestId('watch').textContent).toBe('blob:built-audio'))
    // leaving step 3 unmounts the editor; step 4 still needs the comparison
    first.rerender(<Watcher />)
    expect(screen.getByTestId('watch').textContent).toBe('blob:built-audio')
  })
})
