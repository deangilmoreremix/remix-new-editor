// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ video: { url: 'https://cdn.test/v.mp4', poster: null, title: 'Source', kind: 'uploaded' } as { url: string; poster: null; title: string; kind: string } | null, setPreviewVideo: vi.fn() }))
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ previewVideo: h.video, setPreviewVideo: h.setPreviewVideo }) }))
vi.mock('@ohb/lib/authConfig', () => ({ useAuthConfig: () => ({ apiKey: 'key-1' }) }))

import { DubPanel } from '../DubPanel'
import { DUB_MODEL_ID, DubCancelled, dubPersonalizedDisclosure, dubPersonalizedReadiness, runDubPersonalized } from '../../dubJob'

const LANGS = ['English', 'Spanish', 'French']
/** Reads a Blob's text in any jsdom version (older ones have no Blob.text()). */
const readText = (b: Blob) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsText(b) })
const speech = () => new Blob(['RIFF-speech-for-Bella-Pizza'], { type: 'audio/wav' })
const video = () => new Blob(['source-video-bytes'], { type: 'video/mp4' })

const makeDeps = (over: Record<string, unknown> = {}) => ({
  fetchVideo: vi.fn(async () => video()),
  muxAudio: vi.fn(async (_v: Blob, _a: Blob) => ({ blob: new Blob(['video-with-speech'], { type: 'video/mp4' }) })),
  uploadFile: vi.fn(async (_k: string, f: File) => `https://cdn.test/up/${encodeURIComponent(f.name)}`),
  processV2V: vi.fn(async () => ({ url: 'https://cdn.test/dubbed.mp4' })),
  ...over,
})

afterEach(() => { cleanup(); h.setPreviewVideo.mockReset(); h.video = { url: 'https://cdn.test/v.mp4', poster: null, title: 'Source', kind: 'uploaded' } })

describe('dubbing a video that carries the personalized speech', () => {
  it('puts the speech on the video, uploads THAT video and dubs the uploaded address (not the original)', async () => {
    const d = makeDeps(); const stages: string[] = []
    const audio = speech()
    const r = await runDubPersonalized(d as never, { apiKey: 'k', videoUrl: 'https://cdn.test/v.mp4', language: 'Spanish', languages: LANGS, audio, onStage: (s) => stages.push(s) })
    expect(d.fetchVideo).toHaveBeenCalledWith('https://cdn.test/v.mp4', undefined)
    // the exact speech blob the person approved is the one that reaches the mux step
    expect(d.muxAudio.mock.calls[0]?.[1]).toBe(audio)
    const uploaded = d.uploadFile.mock.calls[0]?.[1] as File
    expect(uploaded.type).toBe('video/mp4'); expect(await readText(uploaded)).toBe('video-with-speech')
    expect(d.processV2V).toHaveBeenCalledWith('k', { model: DUB_MODEL_ID, video_url: 'https://cdn.test/up/Personalized%20video.mp4', options: { language: 'Spanish' } })
    expect(stages).toEqual(['preparing', 'uploading', 'dubbing'])
    expect(r).toEqual({ url: 'https://cdn.test/dubbed.mp4', preparedUrl: 'https://cdn.test/up/Personalized%20video.mp4' })
  })

  it('never reaches the provider when the speech cannot be put on the video, or the upload gives no address', async () => {
    const bad = makeDeps({ muxAudio: vi.fn(async () => { throw new Error('This video could not be read in the browser.') }) })
    await expect(runDubPersonalized(bad as never, { apiKey: 'k', videoUrl: 'https://cdn.test/v.mp4', language: 'Spanish', languages: LANGS, audio: speech() })).rejects.toThrow(/could not be read/)
    expect(bad.uploadFile).not.toHaveBeenCalled(); expect(bad.processV2V).not.toHaveBeenCalled()
    const noUrl = makeDeps({ uploadFile: vi.fn(async () => '') })
    await expect(runDubPersonalized(noUrl as never, { apiKey: 'k', videoUrl: 'https://cdn.test/v.mp4', language: 'Spanish', languages: LANGS, audio: speech() })).rejects.toThrow(/upload did not return/)
    expect(noUrl.processV2V).not.toHaveBeenCalled()
  })

  it('stops waiting at once when cancelled, before the provider is called if it was still preparing', async () => {
    const ctl = new AbortController()
    const d = makeDeps({ muxAudio: vi.fn(() => new Promise(() => undefined)) })
    const run = runDubPersonalized(d as never, { apiKey: 'k', videoUrl: 'https://cdn.test/v.mp4', language: 'Spanish', languages: LANGS, audio: speech(), signal: ctl.signal })
    await Promise.resolve(); ctl.abort()
    await expect(run).rejects.toBeInstanceOf(DubCancelled)
    expect(d.processV2V).not.toHaveBeenCalled()
  })

  it('is ready only with real, current speech; a browser-only video is allowed because it is read locally', () => {
    const base = { videoUrl: 'blob:http://x/1', hasKey: true, language: 'Spanish', languages: LANGS, hasAudio: true, sampleAudio: false, stale: false }
    expect(dubPersonalizedReadiness(base).ok).toBe(true)
    expect(dubPersonalizedReadiness({ ...base, hasAudio: false })).toMatchObject({ ok: false, reason: expect.stringMatching(/Preview the speech first/) })
    expect(dubPersonalizedReadiness({ ...base, sampleAudio: true })).toMatchObject({ ok: false, reason: expect.stringMatching(/sample data/) })
    expect(dubPersonalizedReadiness({ ...base, stale: true })).toMatchObject({ ok: false, reason: expect.stringMatching(/changed/) })
    expect(dubPersonalizedReadiness({ ...base, hasKey: false })).toMatchObject({ ok: false, reason: expect.stringMatching(/MuAPI key/) })
    expect(dubPersonalizedReadiness({ ...base, videoSec: 10, speechSec: 12 })).toMatchObject({ ok: false, reason: expect.stringMatching(/ends with the picture/) })
    expect(dubPersonalizedReadiness({ ...base, videoSec: 10, speechSec: 9 }).ok).toBe(true)
    expect(dubPersonalizedReadiness({ ...base, videoSec: 130 })).toMatchObject({ ok: false, reason: expect.stringMatching(/120 seconds/) })
  })

  it('says plainly that this dubs what the provider hears, not a script, and that nothing is charged until Start', () => {
    const note = dubPersonalizedDisclosure('Spanish')
    expect(note).toMatch(/does not take your script/); expect(note).toMatch(/names, product names and numbers can come out wrong/i)
    expect(note).toMatch(/Nothing is uploaded or charged until you press Start/); expect(note).not.toMatch(/\d+ (USD|EUR)/)
  })
})

describe('DubPanel: the personalized route', () => {
  const mount = (props: Partial<React.ComponentProps<typeof DubPanel>> = {}) => {
    const d = makeDeps()
    render(<DubPanel deps={{ processV2V: d.processV2V } as never} personalizedDeps={d} languages={LANGS} audio={speech()} {...props} />)
    fireEvent.click(screen.getByTestId('dub-toggle'))
    return d
  }

  it('offers the choice only when there is real speech to put on the video', () => {
    mount({ audio: null })
    expect(screen.queryByTestId('dub-mode-personalized')).toBeNull()
  })

  it('goes through the whole customer path: choose, read the note, tick, Start, then the dubbed video returns to the preview with the original one press away', async () => {
    const d = mount()
    expect((screen.getByTestId('dub-mode-as-is') as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByTestId('dub-mode-personalized'))
    expect(screen.getByTestId('dub-cost').textContent).toMatch(/does not take your script/)
    expect((screen.getByTestId('dub-start') as HTMLButtonElement).disabled).toBe(true) // not ticked yet
    expect(d.uploadFile).not.toHaveBeenCalled(); expect(d.processV2V).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('dub-agree'))
    fireEvent.click(screen.getByTestId('dub-start'))
    await waitFor(() => expect(screen.getByTestId('dub-done').textContent).toMatch(/made from your video with the personalized speech/))
    expect(h.setPreviewVideo).toHaveBeenCalledWith({ url: 'https://cdn.test/dubbed.mp4', poster: null, title: 'Spanish dub (personalized): Source', kind: 'uploaded' })
    expect(d.processV2V).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('dub-undo'))
    expect(h.setPreviewVideo).toHaveBeenLastCalledWith(expect.objectContaining({ url: 'https://cdn.test/v.mp4' }))
  })

  it('does not run the personalized route (and uploads nothing) while the speech is out of date', () => {
    const d = mount({ stale: true })
    fireEvent.click(screen.getByTestId('dub-mode-personalized'))
    expect(screen.getByTestId('dub-blocked').textContent).toMatch(/changed/)
    expect((screen.getByTestId('dub-start') as HTMLButtonElement).disabled).toBe(true)
    expect(d.fetchVideo).not.toHaveBeenCalled()
  })

  it('keeps the plain route unchanged: "the video as it is" sends the original address with no upload', async () => {
    const d = mount()
    fireEvent.click(screen.getByTestId('dub-agree')); fireEvent.click(screen.getByTestId('dub-start'))
    await waitFor(() => expect(screen.getByTestId('dub-done')).toBeTruthy())
    expect(d.processV2V).toHaveBeenCalledWith('key-1', { model: DUB_MODEL_ID, video_url: 'https://cdn.test/v.mp4', options: { language: 'Spanish' } })
    expect(d.uploadFile).not.toHaveBeenCalled(); expect(d.muxAudio).not.toHaveBeenCalled()
  })
})
