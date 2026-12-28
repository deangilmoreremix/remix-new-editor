// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ video: { url: 'blob:http://x/video', poster: null, title: 'Promo', kind: 'uploaded' } as { url: string; poster: null; title: string; kind: string } | null, addAudioTrack: vi.fn(async () => true), removeAudioTrack: vi.fn(), updatePreviewComposition: vi.fn(), tracks: [] as Array<{ id: string; name: string }> }))
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ previewVideo: h.video, source: null, addAudioTrack: h.addAudioTrack, removeAudioTrack: h.removeAudioTrack, previewSettings: { audioTracks: h.tracks }, updatePreviewComposition: h.updatePreviewComposition }) }))

import { DubLocalPanel, staleDubTrackIds } from '../DubLocalPanel'
import type { DubDeps } from '../../localAI/dubbing/pipeline'

const SR = 16000
const audio = (() => { const s = new Float32Array(SR * 6); for (let i = 0; i < s.length; i++) { const t = i / SR; s[i] = 0.04 * Math.sin(2 * Math.PI * 220 * t) + (t > 1 && t < 3.2 ? 0.4 * Math.sin(2 * Math.PI * 180 * t) : 0) } return s })()
const fake = (over: Partial<DubDeps> = {}): DubDeps => ({
  decode: async () => ({ channels: [audio], sampleRate: SR }),
  transcribe: async () => ({ text: 'Hello there, welcome to our shop and thank you for visiting', captions: [{ text: 'Hello', startMs: 1100, endMs: 1500 }, { text: ' there,', startMs: 1550, endMs: 2000 }, { text: ' welcome', startMs: 2100, endMs: 2500 }, { text: ' to', startMs: 2550, endMs: 2700 }, { text: ' our', startMs: 2750, endMs: 2900 }, { text: ' shop', startMs: 2950, endMs: 3150 }] }),
  translate: async () => ({ text: 'Hola, bienvenido a nuestra tienda', engine: 'opus-mt' }),
  speak: async () => { const x = new Float32Array(22050); for (let i = 0; i < x.length; i++) x[i] = 0.3 * Math.sin(i / 20); return { samples: x, sampleRate: 22050 } },
  ...over,
})
const mount = (deps: DubDeps = fake()) => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['v'], { type: 'video/mp4' }) })))
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:http://x/obj'), revokeObjectURL: vi.fn() })
  render(<DubLocalPanel deps={() => deps} />)
  fireEvent.click(screen.getByTestId('dub-local-toggle'))
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); h.video = { url: 'blob:http://x/video', poster: null, title: 'Promo', kind: 'uploaded' }; h.addAudioTrack.mockClear(); h.removeAudioTrack.mockClear(); h.updatePreviewComposition.mockClear(); h.tracks = [] })

describe('DubLocalPanel', () => {
  it('says plainly what it is and is not before anything runs', () => {
    mount()
    const t = screen.getByTestId('dub-local-honesty').textContent ?? ''
    expect(t).toMatch(/not lip sync/); expect(t).toMatch(/cannot be separated from the music/); expect(t).toMatch(/stock voice/)
    expect(screen.getByTestId('dub-local-panel').textContent).not.toMatch(/clone|isolat/i)
  })
  it('shows the download sizes and will not start until they are agreed', () => {
    mount()
    expect(screen.getByTestId('dub-local-plan').textContent).toMatch(/Whisper\): about 80 MB/)
    expect((screen.getByTestId('dub-local-analyze') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('dub-local-agree'))
    expect((screen.getByTestId('dub-local-analyze') as HTMLButtonElement).disabled).toBe(false)
  })
  it('has nothing to run without a video, and says why', () => {
    h.video = null
    mount()
    expect(screen.getByTestId('dub-local-blocked').textContent).toMatch(/Choose a video first/)
    fireEvent.click(screen.getByTestId('dub-local-agree'))
    expect((screen.getByTestId('dub-local-analyze') as HTMLButtonElement).disabled).toBe(true)
  })
  it('analyzes, offers only supported languages, shows why the others are off, and dubs several in one run', async () => {
    mount()
    fireEvent.click(screen.getByTestId('dub-local-agree'))
    fireEvent.click(screen.getByTestId('dub-local-analyze'))
    await waitFor(() => expect(screen.getByTestId('dub-local-segments')).toBeTruthy())
    expect((screen.getByTestId('dub-local-from') as HTMLSelectElement).value).toBe('en')
    expect((screen.getByTestId('dub-local-segment-text') as HTMLInputElement).value).toMatch(/Hello there/)
    // Arabic, Chinese and Japanese are offered from English (large translator), flagged as not read by a person
    for (const c of ['ar', 'zh', 'ja']) { expect((screen.getByTestId(`dub-local-pick-${c}`) as HTMLInputElement).disabled).toBe(false); expect(screen.getByTestId(`dub-local-target-${c}`).textContent).toMatch(/not yet checked by a person/i) }
    expect((screen.getByTestId('dub-local-pick-es') as HTMLInputElement).disabled).toBe(false)
    expect((screen.getByTestId('dub-local-start') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('dub-local-pick-es'))
    fireEvent.click(screen.getByTestId('dub-local-pick-fr'))
    expect(screen.getByTestId('dub-local-plan').textContent).toMatch(/Translation English to French/)
    fireEvent.click(screen.getByTestId('dub-local-start'))
    await waitFor(() => expect(screen.getByTestId('dub-local-result-fr')).toBeTruthy(), { timeout: 5000 })
    expect(screen.getByTestId('dub-local-result-es')).toBeTruthy()
    expect(screen.getByTestId('dub-local-summary').textContent).toMatch(/Music and effects outside those windows are the original/)
    expect(screen.getByTestId('dub-local-timing').textContent).toMatch(/lines dubbed/)
    expect(screen.getByTestId('dub-ab-original')).toBeTruthy(); expect(screen.getByTestId('dub-ab-dubbed')).toBeTruthy()
    expect(screen.getByTestId('dub-local-export')).toBeTruthy(); expect(screen.getByTestId('dub-local-srt')).toBeTruthy(); expect(screen.getByTestId('dub-local-vtt')).toBeTruthy()
  })
  it('asks again, with the size, before the 480 MB translator and the 398 MB voice download, and blocks Make until yes', async () => {
    mount()
    fireEvent.click(screen.getByTestId('dub-local-agree')); fireEvent.click(screen.getByTestId('dub-local-analyze'))
    await waitFor(() => expect(screen.getByTestId('dub-local-segments')).toBeTruthy())
    expect(screen.queryByTestId('dub-local-agree-large')).toBeNull()
    fireEvent.click(screen.getByTestId('dub-local-pick-ja'))
    expect(screen.getByTestId('dub-local-plan').textContent).toMatch(/M2M100.*about 480 MB/)
    expect(screen.getByTestId('dub-local-agree-large').textContent).toMatch(/M2M100.*about 480 MB.*398 MB/)
    expect((screen.getByTestId('dub-local-start') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('dub-local-agree-large-box'))
    expect((screen.getByTestId('dub-local-start') as HTMLButtonElement).disabled).toBe(false)
    // an ordinary pair never asks the large-download question
    fireEvent.click(screen.getByTestId('dub-local-pick-ja')); fireEvent.click(screen.getByTestId('dub-local-pick-es'))
    expect(screen.queryByTestId('dub-local-agree-large')).toBeNull()
  })
  it('one failing language does not stop the others', async () => {
    let n = 0
    mount(fake({ translate: async (_t, _f, to) => { n++; if (to === 'fr') throw new Error('The translation was rejected so nothing is spoken wrongly: test'); return { text: 'Hola, bienvenido', engine: 'opus-mt' } } }))
    fireEvent.click(screen.getByTestId('dub-local-agree')); fireEvent.click(screen.getByTestId('dub-local-analyze'))
    await waitFor(() => expect(screen.getByTestId('dub-local-segments')).toBeTruthy())
    fireEvent.click(screen.getByTestId('dub-local-pick-fr')); fireEvent.click(screen.getByTestId('dub-local-pick-es'))
    fireEvent.click(screen.getByTestId('dub-local-start'))
    await waitFor(() => expect(screen.getByTestId('dub-local-result-es')).toBeTruthy(), { timeout: 5000 })
    expect(n).toBeGreaterThan(1)
    await waitFor(() => expect(screen.getByTestId('dub-local-summary').textContent).toMatch(/Spanish dub/))
    // French kept the original (its line was rejected) so it ends as "no line could be dubbed"
    await waitFor(() => expect(screen.getByTestId('dub-local-failed-fr').textContent).toMatch(/No line could be dubbed/))
  })
  it('puts a dub in the project only after a yes, replacing an earlier dub and muting the video sound', async () => {
    h.tracks = [{ id: 'old', name: 'Dubbed soundtrack (es).wav' }, { id: 'keep', name: 'Music.mp3' }]
    expect(staleDubTrackIds(h.tracks)).toEqual(['old'])
    mount()
    fireEvent.click(screen.getByTestId('dub-local-agree')); fireEvent.click(screen.getByTestId('dub-local-analyze'))
    await waitFor(() => expect(screen.getByTestId('dub-local-segments')).toBeTruthy())
    fireEvent.click(screen.getByTestId('dub-local-pick-es')); fireEvent.click(screen.getByTestId('dub-local-start'))
    await waitFor(() => expect(screen.getByTestId('dub-local-use')).toBeTruthy(), { timeout: 5000 })
    vi.stubGlobal('confirm', vi.fn(() => false))
    fireEvent.click(screen.getByTestId('dub-local-use'))
    await waitFor(() => expect(screen.getByTestId('dub-local-error').textContent).toMatch(/Not applied/))
    expect(h.addAudioTrack).not.toHaveBeenCalled()
    vi.stubGlobal('confirm', vi.fn(() => true))
    fireEvent.click(screen.getByTestId('dub-local-use'))
    await waitFor(() => expect(h.addAudioTrack).toHaveBeenCalled())
    expect(h.removeAudioTrack).toHaveBeenCalledWith('old')
    expect(h.updatePreviewComposition).toHaveBeenCalledWith({ videoMuted: true })
  })
})
