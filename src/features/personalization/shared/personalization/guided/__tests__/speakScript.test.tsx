// @vitest-environment jsdom
/** "Speak this script": the generated script is handed to the existing Smart Speech voiceover flow (no second voice engine, no new step). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({
  services: null as null | Record<string, (...a: any[]) => any>,
  addAudioTrack: vi.fn(async () => undefined),
  tracks: [] as Array<{ id: string }>,
}))

vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({
    clientForm: { businessName: 'Sunny Dental', industry: 'Dentist', location: 'Austin, TX' },
    previewSettings: { layers: [], width: 1080, height: 1920, fps: 30, durationInFrames: 300, audioTracks: h.tracks },
    previewVideo: null, addAudioTrack: h.addAudioTrack, updatePreviewLayer: vi.fn(), setPreviewLayout: vi.fn(),
  }),
}))
vi.mock('../../../../../../lib/editor/agent/smartSpeechModal.js', () => ({ openSmartSpeechModal: (s: Record<string, (...a: any[]) => any>) => { h.services = s; return { close() {} } } }))
vi.mock('../../../../../../lib/editor/agent/audioGen.js', () => ({ generateAudio: vi.fn(async () => 'blob:gen'), probeDuration: vi.fn(async () => 2.5) }))
vi.mock('../../../../../../lib/apiKeyManager.js', () => ({ apiKeyManager: { getMuapiKey: () => '', getOpenAIKey: () => 'sk-test' } }))
vi.mock('../../localAI/engine', () => ({ isModelCached: vi.fn(async () => true), modelInfo: vi.fn(), cancelLocalAI: vi.fn(), grabFramePixels: vi.fn(), detectObjects: vi.fn(), translateTexts: vi.fn() }))

const { FreeContentPanel } = await import('../SmartTools')

beforeEach(() => { h.services = null; h.addAudioTrack.mockClear(); h.tracks = []; globalThis.fetch = vi.fn(async () => ({ blob: async () => new Blob(['x'], { type: 'audio/wav' }) })) as never })
afterEach(() => cleanup())
const open = () => { render(<FreeContentPanel onPick={vi.fn()} />); act(() => { fireEvent.click(screen.getByTestId('free-content-toggle')) }) }

describe('Speak this script', () => {
  it('opens Smart Speech with the script already in it, starting on the free local voice', () => {
    open()
    const script = (screen.getByTestId('fc-script') as HTMLTextAreaElement).value
    expect(script).toMatch(/Sunny Dental/)
    act(() => { fireEvent.click(screen.getByTestId('fc-speak-script')) })
    expect(h.services).not.toBeNull()
    expect(h.services!.initialText).toBe(script.trim())
    expect(h.services!.initialProvider).toBe('local')   // never starts on, or falls back to, a paid voice
  })

  it('speaks the text as the customer edited it, not the generated one', () => {
    open()
    act(() => { fireEvent.change(screen.getByTestId('fc-script'), { target: { value: '  Hello from my own words.  ' } }) })
    act(() => { fireEvent.click(screen.getByTestId('fc-speak-script')) })
    expect(h.services!.initialText).toBe('Hello from my own words.')
  })

  it('does nothing for an empty script', () => {
    open()
    act(() => { fireEvent.change(screen.getByTestId('fc-script'), { target: { value: '   ' } }) })
    expect((screen.getByTestId('fc-speak-script') as HTMLButtonElement).disabled).toBe(true)
  })

  it('adds the voiced line to the audio mix as a voiceover, after asking, and reports it', async () => {
    globalThis.confirm = vi.fn(() => true)
    open()
    act(() => { fireEvent.click(screen.getByTestId('fc-speak-script')) })
    await act(async () => { await h.services!.add({ url: 'blob:line', tts: {}, name: 'Sunny Dental intro' }) })
    expect(h.addAudioTrack).toHaveBeenCalledTimes(1)
    const [file, kind] = h.addAudioTrack.mock.calls[0] as unknown as [File, string]
    expect(kind).toBe('voiceover'); expect(file.name).toBe("Speech.wav") /* the script text must never reach the upload name */
    expect(screen.getByTestId('fc-speak-status').textContent).toMatch(/Added to the audio mix as a voiceover/)
  })

  it('adds nothing when the customer declines, and says so', async () => {
    globalThis.confirm = vi.fn(() => false)
    open()
    act(() => { fireEvent.click(screen.getByTestId('fc-speak-script')) })
    await act(async () => { await h.services!.add({ url: 'blob:line', tts: {}, name: 'x' }) })
    expect(h.addAudioTrack).not.toHaveBeenCalled()
    expect(screen.getByTestId('fc-speak-status').textContent).toMatch(/Not added/)
  })

  it('refuses to add past the audio mix limit instead of dropping another track', async () => {
    globalThis.confirm = vi.fn(() => true)
    h.tracks = Array.from({ length: 6 }, (_, i) => ({ id: `t${i}` }))
    open()
    act(() => { fireEvent.click(screen.getByTestId('fc-speak-script')) })
    await act(async () => { await h.services!.add({ url: 'blob:line', tts: {}, name: 'x' }) })
    expect(h.addAudioTrack).not.toHaveBeenCalled()
    expect(screen.getByTestId('fc-speak-status').textContent).toMatch(/audio mix is full/)
  })
})
