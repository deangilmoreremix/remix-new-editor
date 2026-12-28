// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ speech: { track: { id: 't1', name: 'Hello Bella', length: 6 } as { id: string; name: string; length: number } | undefined, audio: null as Blob | null } }))
vi.mock('../useMixSpeech', () => ({ useMixSpeech: () => ({ voiceovers: h.speech.track ? [h.speech.track] : [], track: h.speech.track, setId: () => undefined, audio: h.speech.audio, problem: null }) }))
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ previewVideo: { url: 'https://cdn.test/v.mp4', poster: null, title: 'Source', kind: 'uploaded' }, setPreviewVideo: vi.fn() }) }))
vi.mock('@ohb/lib/authConfig', () => ({ useAuthConfig: () => ({ apiKey: 'key-1' }) }))

import { DubFromMix } from '../DubFromMix'

afterEach(() => { cleanup(); h.speech.track = { id: 't1', name: 'Hello Bella', length: 6 }; h.speech.audio = null })

describe('DubFromMix', () => {
  it('offers "with my personalized speech on it" only when the audio mix has speech that is ready', () => {
    h.speech.audio = null
    render(<DubFromMix />); fireEvent.click(screen.getByTestId('dub-toggle'))
    expect(screen.queryByTestId('dub-mode-personalized')).toBeNull() // plain dubbing panel, unchanged
    cleanup()
    h.speech.audio = new Blob(['wav'], { type: 'audio/wav' })
    render(<DubFromMix />); fireEvent.click(screen.getByTestId('dub-toggle'))
    expect(screen.getByTestId('dub-mode-personalized')).toBeTruthy()
    fireEvent.click(screen.getByTestId('dub-mode-personalized'))
    expect(screen.getByTestId('dub-cost').textContent).toMatch(/does not take your script/)
  })
})
