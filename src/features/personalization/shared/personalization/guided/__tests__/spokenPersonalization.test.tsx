// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  services: null as null | Record<string, (...a: any[]) => any>,
  addAudioTrack: vi.fn(async () => undefined),
  updatePreviewComposition: vi.fn(),
  transcribe: vi.fn(),
  consent: false,
  form: { name: 'Ada Lovelace', businessName: 'Analytical Engines', location: 'London' } as Record<string, unknown>,
  tracks: [] as Array<{ id: string; name: string }>,
  removeAudioTrack: vi.fn(),
  source: { id: 's1', sourceMedia: { url: 'https://cdn.test/v.mp4' } } as Record<string, unknown>,
  prepare: vi.fn(async () => { h.consent = true }),
}))

vi.mock('../../DemoPersonalizeProvider', () => ({
  useDemoPersonalize: () => ({
    clientForm: h.form,
    previewSettings: { audioTracks: h.tracks },
    removeAudioTrack: h.removeAudioTrack,
    source: h.source,
    previewVideo: null,
    addAudioTrack: h.addAudioTrack,
    updatePreviewComposition: h.updatePreviewComposition,
  }),
}))
vi.mock('../../../../../../lib/editor/agent/smartSpeechModal.js', () => ({ openSmartSpeechModal: (s: Record<string, (...a: any[]) => any>) => { h.services = s; return { close: vi.fn() } } }))
vi.mock('../../../../../../lib/editor/agent/audioGen.js', () => ({ generateAudio: vi.fn(async () => 'blob:gen'), probeDuration: vi.fn(async () => 2.5) }))
vi.mock('../../../../../../lib/apiKeyManager.js', () => ({ apiKeyManager: { getMuapiKey: () => '', getOpenAIKey: () => 'sk-test' } }))
vi.mock('../../localAI/engine', () => ({
  transcribeVideo: (...a: unknown[]) => h.transcribe(...a),
  WHISPER_CHOICES: [{ id: 'onnx-community/whisper-base_timestamped', label: 'Accurate timing (80 MB)' }, { id: 'onnx-community/whisper-tiny_timestamped', label: 'Fast (40 MB)' }],
}))
vi.mock('../../localAI/audio/decodeToMono', () => ({ decodeToMono: async () => ({ samples: new Float32Array(16000), sampleRate: 16000, durationSec: 1 }) }))
vi.mock('../../localAI/audio/personalizeSoundtrack', async () => {
  const real = await vi.importActual<typeof import('../../localAI/audio/personalizeSoundtrack')>('../../localAI/audio/personalizeSoundtrack')
  return { ...real, buildPersonalizedSoundtrack: async () => ({ samples: new Float32Array(16000), sampleRate: 16000, warnings: [], windows: [], driftSec: 0 }) }
})
vi.mock('../../localAI/voice/useLocalVoice', () => ({
  useLocalVoice: () => ({
    engine: { cancelAll: vi.fn() },
    state: { consent: h.consent, status: h.consent ? 'ready' : 'absent', cached: false, progress: 0, message: '' },
    ensure: async () => ({ modelState: () => ({ consent: h.consent }), prepare: h.prepare, synthesize: vi.fn(), cancelAll: vi.fn() }),
  }),
}))

import { SpokenPersonalizationPanel, CURRENT_BUSINESS_ID } from '../SpokenPersonalizationPanel'
import { staleSoundtrackIds } from '../TranscriptVariableEditor'

const words = [['Hi', 0, 0.3], ['John,', 0.35, 0.8], ['welcome', 1, 1.5], ['to', 1.5, 1.6], ['ABC', 1.7, 2.1], ['Roofing.', 2.1, 2.6]]
  .map(([text, s, e]) => ({ text: text as string, startMs: (s as number) * 1000, endMs: (e as number) * 1000 }))

beforeEach(() => { h.form = { name: 'Ada Lovelace', businessName: 'Analytical Engines', location: 'London' }; h.tracks = []; vi.stubGlobal('confirm', vi.fn(() => true)); globalThis.URL.createObjectURL = vi.fn(() => 'blob:built'); globalThis.URL.revokeObjectURL = vi.fn(); h.source = { id: 's1', sourceMedia: { url: 'https://cdn.test/v.mp4' } }; h.services = null; h.consent = false; h.transcribe.mockResolvedValue({ text: 'x', captions: words }); vi.clearAllMocks(); h.transcribe.mockResolvedValue({ text: 'x', captions: words }) })
afterEach(cleanup)

describe('SpokenPersonalizationPanel', () => {
  it('is collapsed until opened, and opens Smart Speech with this business as the contact', () => {
    render(<SpokenPersonalizationPanel />)
    expect(screen.queryByTestId('spoken-open')).toBeNull()
    fireEvent.click(screen.getByTestId('spoken-toggle'))
    fireEvent.click(screen.getByTestId('spoken-open'))
    const s = h.services!
    expect(s).toBeTruthy()
    const [contact] = s.listContacts()
    expect(contact).toMatchObject({ id: CURRENT_BUSINESS_ID, name: 'Analytical Engines' })
    expect(contact.variables).toMatchObject({ businessName: 'Analytical Engines', firstName: 'Ada', location: 'London' })
    expect(s.resolveTokens('Hi {{first_name}} at {{business_name}}')).toBe('Hi Ada at Analytical Engines')
    expect(s.tokens.some(([k]: [string]) => k === 'businessName')).toBe(true)
    expect(s.tokens.some(([k]: [string]) => k === 'logoUrl')).toBe(false) // image tokens are not speakable
  })

  it('checks each provider key itself (BYOK unchanged); the window decides for the local voice', () => {
    render(<SpokenPersonalizationPanel />)
    fireEvent.click(screen.getByTestId('spoken-toggle')); fireEvent.click(screen.getByTestId('spoken-open'))
    expect(h.services!.hasKey('openai')).toBe(true)
    expect(h.services!.hasKey('minimax')).toBe(false)
  })

  it('adds the variant voiced for this business (not the generic fallback) as a voiceover', async () => {
    const blob = new Blob(['a'], { type: 'audio/wav' })
    globalThis.fetch = vi.fn(async (u: string) => ({ blob: async () => blob, url: u })) as unknown as typeof fetch
    render(<SpokenPersonalizationPanel />)
    fireEvent.click(screen.getByTestId('spoken-toggle')); fireEvent.click(screen.getByTestId('spoken-open'))
    await h.services!.add({ url: 'blob:fallback', name: 'Speech: Hi there', tts: { variants: { [CURRENT_BUSINESS_ID]: { url: 'blob:for-ada' } } } })
    expect(globalThis.fetch).toHaveBeenCalledWith('blob:for-ada')
    const [file, kind, opts] = h.addAudioTrack.mock.calls[0] as unknown as [File, string, { name?: string }]
    expect(kind).toBe('voiceover')
    // the stored file's name never carries the script; the track keeps its readable name
    expect(file.name).toBe('Speech.wav')
    expect(opts.name).toBe('Speech: Hi there')
    await waitFor(() => expect(screen.getByTestId('spoken-status').textContent).toMatch(/Added/))
  })

  it('never asks the model manager anything just by being opened (no download without a click)', () => {
    render(<SpokenPersonalizationPanel />)
    fireEvent.click(screen.getByTestId('spoken-toggle'))
    expect(h.prepare).not.toHaveBeenCalled()
    expect(h.transcribe).not.toHaveBeenCalled()
  })
})

describe('TranscriptVariableEditor (inside the panel)', () => {
  const start = async () => {
    render(<SpokenPersonalizationPanel />)
    fireEvent.click(screen.getByTestId('spoken-toggle'))
    fireEvent.click(screen.getByTestId('transcript-start'))
    await waitFor(() => expect(screen.getByTestId('transcript-words')).toBeTruthy())
  }

  it('transcribes on a click, lets words become variables and shows the template and the replacement plan', async () => {
    await start()
    expect(h.transcribe).toHaveBeenCalledWith('https://cdn.test/v.mp4', expect.any(Object))
    const wordBtn = (t: string) => screen.getAllByTestId('transcript-word').find((b) => b.textContent === t)!
    fireEvent.click(wordBtn('John,'))
    fireEvent.change(screen.getByTestId('transcript-variable-pick'), { target: { value: 'firstName' } })
    fireEvent.click(screen.getByTestId('transcript-make'))
    fireEvent.click(wordBtn('ABC'))
    fireEvent.click(wordBtn('Roofing.'), { shiftKey: true })
    fireEvent.change(screen.getByTestId('transcript-variable-pick'), { target: { value: 'businessName' } })
    fireEvent.click(screen.getByTestId('transcript-make'))
    expect(screen.getByTestId('transcript-template').textContent).toBe('Hi {{firstName}}, welcome to {{businessName}}.')
    const plan = screen.getByTestId('transcript-plan').textContent!
    expect(plan).toContain('“John”')
    expect(plan).toContain('“Ada”')
    expect(plan).toContain('“Analytical Engines”')
  })

  it('transcribes with the accurate timing model by default and lets the person choose another', async () => {
    render(<SpokenPersonalizationPanel />)
    fireEvent.click(screen.getByTestId('spoken-toggle'))
    expect((screen.getByTestId('transcript-model') as HTMLSelectElement).value).toBe('onnx-community/whisper-base_timestamped')
    fireEvent.change(screen.getByTestId('transcript-model'), { target: { value: 'onnx-community/whisper-tiny_timestamped' } })
    fireEvent.click(screen.getByTestId('transcript-start'))
    await waitFor(() => expect(h.transcribe).toHaveBeenCalledWith('https://cdn.test/v.mp4', expect.objectContaining({ model: 'onnx-community/whisper-tiny_timestamped' })))
  })

  it('lets each cut be nudged and played, because word times are approximate', async () => {
    const play = vi.fn(async () => undefined)
    const created: Array<{ src: string; currentTime: number }> = []
    globalThis.Audio = class { src: string; currentTime = 0; constructor(src: string) { this.src = src; created.push(this) } play = play; pause = vi.fn() } as unknown as typeof Audio
    await start()
    fireEvent.click(screen.getAllByTestId('transcript-word').find((b) => b.textContent === 'John,')!)
    fireEvent.click(screen.getByTestId('transcript-make'))
    const row = screen.getByTestId('transcript-plan-row')
    expect(row.textContent).toContain('Start 0.35s')
    fireEvent.click(screen.getByTestId('transcript-start-minus'))
    expect(screen.getByTestId('transcript-plan-row').textContent).toContain('Start 0.30s')
    expect(screen.getByTestId('transcript-plan-row').textContent).toContain('adjusted')
    fireEvent.click(screen.getByTestId('transcript-end-plus'))
    expect(screen.getByTestId('transcript-plan-row').textContent).toContain('End 0.85s')
    fireEvent.click(screen.getByTestId('transcript-play'))
    expect(created[0].src).toBe('https://cdn.test/v.mp4')
    expect(created[0].currentTime).toBeCloseTo(0.05, 5) // starts a little before the cut so it is heard in context
    expect(play).toHaveBeenCalled()
  })

  it('will not build audio before the voice model is downloaded, and says so', async () => {
    await start()
    fireEvent.click(screen.getAllByTestId('transcript-word').find((b) => b.textContent === 'John,')!)
    fireEvent.click(screen.getByTestId('transcript-make'))
    expect((screen.getByTestId('transcript-build') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('transcript-download'))
    await waitFor(() => expect(h.prepare).toHaveBeenCalledTimes(1))
  })

  it('blocks building when a variable has no value, naming it', async () => {
    h.consent = true
    await start()
    fireEvent.click(screen.getAllByTestId('transcript-word').find((b) => b.textContent === 'welcome')!)
    fireEvent.change(screen.getByTestId('transcript-variable-pick'), { target: { value: 'discount' } })
    fireEvent.click(screen.getByTestId('transcript-make'))
    expect((screen.getByTestId('transcript-build') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Fill in discount/)).toBeTruthy()
  })

  it('turns a variable back into its words and reports transcription failures', async () => {
    await start()
    fireEvent.click(screen.getAllByTestId('transcript-word').find((b) => b.textContent === 'welcome')!)
    fireEvent.click(screen.getByTestId('transcript-make'))
    fireEvent.click(screen.getByTestId('transcript-variable'))
    expect(screen.queryByTestId('transcript-variable')).toBeNull()
    cleanup()
    h.transcribe.mockResolvedValueOnce({ text: '', captions: [] })
    render(<SpokenPersonalizationPanel />)
    fireEvent.click(screen.getByTestId('spoken-toggle')); fireEvent.click(screen.getByTestId('transcript-start'))
    await waitFor(() => expect(screen.getByTestId('transcript-error').textContent).toMatch(/No speech/))
  })

  it('transcribes a studio video whose sourceMedia is a plain URL string (the real modal shape)', async () => {
    h.source = { id: 's2', sourceMedia: '/media/demo.mp4' }
    render(<SpokenPersonalizationPanel />)
    fireEvent.click(screen.getByTestId('spoken-toggle'))
    const start = screen.getByTestId('transcript-start') as HTMLButtonElement
    expect(start.disabled).toBe(false)
    fireEvent.click(start)
    await waitFor(() => expect(h.transcribe).toHaveBeenCalled())
    expect(h.transcribe.mock.calls[0][0]).toBe('/media/demo.mp4')
  })

  it('asks before saving speech to the project, and keeps it in the browser when declined', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))
    globalThis.fetch = vi.fn(async () => ({ blob: async () => new Blob(['a'], { type: 'audio/wav' }) })) as unknown as typeof fetch
    render(<SpokenPersonalizationPanel />)
    fireEvent.click(screen.getByTestId('spoken-toggle')); fireEvent.click(screen.getByTestId('spoken-open'))
    await h.services!.add({ url: 'blob:x', name: 'Speech', tts: {} })
    expect(h.addAudioTrack).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getByTestId('spoken-status').textContent).toMatch(/kept in this browser/))
    expect((globalThis.confirm as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]).toMatch(/saves a copy/)
  })

  it('finds the soundtrack added earlier so applying again replaces it', () => {
    expect(staleSoundtrackIds([{ id: 'a', name: 'Personalized soundtrack.wav' }, { id: 'b', name: 'Music.mp3' }, { id: 'c', name: 'Personalized soundtrack.wav' }])).toEqual(['a', 'c'])
    expect(staleSoundtrackIds(undefined)).toEqual([])
  })

  const buildOnce = async () => {
    h.consent = true
    const view = render(<SpokenPersonalizationPanel />)
    fireEvent.click(screen.getByTestId('spoken-toggle'))
    fireEvent.click(screen.getByTestId('transcript-start'))
    await waitFor(() => expect(screen.getAllByTestId('transcript-word').length).toBeGreaterThan(0))
    fireEvent.click(screen.getAllByTestId('transcript-word').find((b) => b.textContent === 'John,')!)
    fireEvent.click(screen.getByTestId('transcript-make'))
    fireEvent.click(screen.getByTestId('transcript-build'))
    await waitFor(() => expect(screen.getByTestId('transcript-built')).toBeTruthy())
    return view
  }

  it('drops the built audio when the business details change, so old names are never applied', async () => {
    const view = await buildOnce()
    expect((screen.getByTestId('transcript-add') as HTMLButtonElement).disabled).toBe(false)
    h.form = { ...h.form, name: 'Grace Hopper' }
    view.rerender(<SpokenPersonalizationPanel />)
    expect(screen.getByTestId('transcript-stale').textContent).toMatch(/Build it again/)
    expect(screen.queryByTestId('transcript-add')).toBeNull()
  })

  it('does not mute the video when the audio mix is full', async () => {
    h.tracks = Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, name: `Music ${i}.mp3` }))
    await buildOnce()
    fireEvent.click(screen.getByTestId('transcript-add'))
    await waitFor(() => expect(screen.getByTestId('transcript-error').textContent).toMatch(/audio mix is full/))
    expect(h.addAudioTrack).not.toHaveBeenCalled()
    expect(h.updatePreviewComposition).not.toHaveBeenCalled()
  })

  it('transcribes remote demo videos through the same-origin proxy', async () => {
    h.source = { id: 's1', sourceMedia: 'https://cdn.seedance2prompt.com/demo.mp4' }
    h.consent = true
    render(<SpokenPersonalizationPanel />)
    fireEvent.click(screen.getByTestId('spoken-toggle'))
    fireEvent.click(screen.getByTestId('transcript-start'))
    await waitFor(() => expect(h.transcribe).toHaveBeenCalled())
    expect(String(h.transcribe.mock.calls[0][0])).toMatch(/^\/api\/media\/remote\?url=/)
  })
})
