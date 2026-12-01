// @vitest-environment jsdom
/** The result screen's viewers get the video's captions as a transcript, and "Use this frame" saves to the library. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { createElement } from 'react'
import { ResultView } from '../PersonalizationModal'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }) }))

const saveMock = vi.fn()
vi.mock('../../../lib/remixAssetLibrary', () => ({ saveToRemixAssetLibrary: (...args: unknown[]) => saveMock(...args) }))
// Frame capture needs real video decoding, which jsdom does not have.
vi.mock('../../../../../lib/playback/capture.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../../../lib/playback/capture.js')>()
  return { ...real, captureVideoFrame: vi.fn(async () => new Blob(['png'], { type: 'image/png' })) }
})

beforeEach(() => { saveMock.mockReset() })
afterEach(() => { cleanup(); document.body.innerHTML = '' })

const CAPTIONS = {
  enabled: true, style: {},
  cues: [{ id: '1', start: 0, end: 3, text: 'Welcome to Acme' }, { id: '2', start: 4, end: 7, text: 'Book now' }],
}

const props = (over: Record<string, unknown> = {}) => ({
  result: { type: 'video', url: 'https://cdn.example.com/personalized.mp4', metadata: {} },
  resultTab: 'videos', setResultTab: vi.fn(),
  source: { id: 's1', title: 'Demo', mediaType: 'video', sourceMedia: 'https://cdn.example.com/original.mp4', poster: null },
  promptState: {}, generateAgain: vi.fn(), returnToEditing: vi.fn(), retryBranding: vi.fn(), outputType: 'video', setOutputType: vi.fn(),
  download: vi.fn(), editInImageStudio: vi.fn(), editInVideoStudio: vi.fn(), publish: vi.fn(),
  sharedMediaCount: 0, isVideo: true, eligibleModes: [], mode: 'recreate', setMode: vi.fn(),
  ...over,
})

const personalized = (c: HTMLElement) => c.querySelector('[aria-label="Personalized video"]') as HTMLElement
const original = (c: HTMLElement) => c.querySelector('[aria-label="Original video"]') as HTMLElement
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

describe('transcript from the video\'s own captions', () => {
  it('shows a transcript on the personalized video when it has captions, and not on the original', () => {
    const { container } = render(createElement(ResultView, props({ captions: CAPTIONS })))
    const tool = personalized(container).querySelector('[data-panel="contents"]') as HTMLElement
    expect(tool).not.toBeNull()
    tool.click()
    const lines = [...personalized(container).querySelectorAll('.pm-transcript li')].map((li) => li.textContent)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('Welcome to Acme')
    expect(original(container).querySelector('[data-panel="contents"]')).toBeNull()
  })

  it('has no transcript tool without captions, or with captions turned off (nothing invented)', () => {
    const a = render(createElement(ResultView, props()))
    expect(personalized(a.container).querySelector('[data-panel="contents"]')).toBeNull()
    cleanup()
    const b = render(createElement(ResultView, props({ captions: { ...CAPTIONS, enabled: false } })))
    expect(personalized(b.container).querySelector('[data-panel="contents"]')).toBeNull()
  })

  it('a transcript line jumps the video to that moment', () => {
    const { container } = render(createElement(ResultView, props({ captions: CAPTIONS })))
    ;(personalized(container).querySelector('[data-panel="contents"]') as HTMLElement).click()
    const video = personalized(container).querySelector('video') as HTMLVideoElement
    Object.defineProperty(video, 'duration', { value: 20, configurable: true })
    video.dispatchEvent(new Event('loadedmetadata'))
    ;(personalized(container).querySelectorAll('[data-transcript-jump]')[1] as HTMLElement).click()
    expect(video.currentTime).toBe(4)
  })
})

describe('"Use this frame" saves to the user\'s library', () => {
  const useFrame = (container: HTMLElement, which: 'personalized' | 'original' = 'personalized') =>
    fireEvent.click((which === 'personalized' ? personalized(container) : original(container)).querySelector('[data-capture="use"]') as HTMLElement)
  const status = (el: HTMLElement) => (el.querySelector('.pm-status') as HTMLElement).textContent

  it('is offered on both viewers', () => {
    const { container } = render(createElement(ResultView, props()))
    expect(personalized(container).querySelector('[data-capture="use"]')).not.toBeNull()
    expect(original(container).querySelector('[data-capture="use"]')).not.toBeNull()
  })

  it('saves a PNG of the frame to the Asset Library and says so', async () => {
    saveMock.mockResolvedValue({ id: 'a1', url: 'https://cdn.example.com/frame.png' })
    const { container } = render(createElement(ResultView, props()))
    useFrame(container)
    await flush()
    expect(saveMock).toHaveBeenCalledTimes(1)
    const [file, meta] = saveMock.mock.calls[0]
    expect(file).toBeInstanceOf(File)
    expect(file.name).toMatch(/^frame-\d+ms\.png$/)
    expect(file.type).toBe('image/png')
    expect(meta).toEqual({ source: 'personalization' })
    expect(status(personalized(container))).toBe('Saved to your library.')
  })

  it('tells a signed-out user to sign in, and never claims it saved', async () => {
    saveMock.mockRejectedValue(Object.assign(new Error('Sign in to save assets to your permanent Asset Library.'), { code: 'ASSET_SIGN_IN_REQUIRED' }))
    const { container } = render(createElement(ResultView, props()))
    useFrame(container)
    await flush()
    expect(status(personalized(container))).toBe('Sign in to save this frame to your library.')
  })

  it('gives a clear retry message for any other failure', async () => {
    saveMock.mockRejectedValue(new Error('storage exploded: secret internal detail'))
    const { container } = render(createElement(ResultView, props()))
    useFrame(container, 'original')
    await flush()
    const text = status(original(container))
    expect(text).toBe('The frame could not be saved to your library. Please try again.')
    expect(text).not.toContain('secret internal detail') // internal errors are not shown to the viewer
  })
})

describe('what was already there still works', () => {
  it('Download and the two viewers are unchanged', () => {
    const p = props({ captions: CAPTIONS })
    const { container, getByRole } = render(createElement(ResultView, p))
    fireEvent.click(getByRole('button', { name: /^download$/i }))
    expect(p.download).toHaveBeenCalled()
    for (const v of [original(container), personalized(container)]) {
      const video = v.querySelector('video') as HTMLVideoElement
      expect(video.loop).toBe(true)
      expect(video.muted).toBe(true)
    }
  })
})
