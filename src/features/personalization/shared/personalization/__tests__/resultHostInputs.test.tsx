// @vitest-environment jsdom
/** The result screen's viewers get the video's captions as a transcript, and "Use this frame" saves to the library. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { createElement } from 'react'
import { ResultView } from '../PersonalizationModal'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }) }))

const saveMock = vi.fn()
const linkMock = vi.hoisted(() => vi.fn())
vi.mock('../../../../../lib/resultActions/getLink.js', () => ({ getLink: (...a: unknown[]) => linkMock(...a) }))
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

describe('chapters and the share link on the result screen', () => {
  const settings = { fps: 30, durationInFrames: 300, layers: [{ id: 'end', kind: 'endCard', visible: true }], captions: undefined }
  const renderedResult = (extra: Record<string, unknown> = {}) => ({ type: 'video', url: 'https://cdn.example.com/personalized.mp4', metadata: { exportStatus: { render: 'ok' }, ...extra } })
  const chapterTitles = (c: HTMLElement) => {
    ;(personalized(c).querySelector('[data-panel="contents"]') as HTMLElement | null)?.click()
    return [...personalized(c).querySelectorAll('[data-chapter-jump]')].map((b) => b.textContent)
  }

  it('lists the real parts of a rendered video as chapters', () => {
    const { container } = render(createElement(ResultView, props({ result: renderedResult(), previewSettings: settings })))
    const titles = chapterTitles(container).join(' | ')
    expect(titles).toContain('Video')
    expect(titles).toContain('End card')
  })
  it('has none for a plain AI clip that was never rendered with layers', () => {
    const { container } = render(createElement(ResultView, props({ previewSettings: settings })))
    expect(personalized(container).querySelector('[data-panel="contents"]')).toBeNull()
  })

  describe('Get share link', () => {
    beforeEach(() => linkMock.mockReset())
    const click = (c: HTMLElement) => fireEvent.click(c.querySelector('[data-testid="get-share-link"]') as HTMLElement)
    const note = (c: HTMLElement) => c.querySelector('[data-testid="share-link-status"]')?.textContent || ''

    it('publishes nothing until it is clicked', () => {
      render(createElement(ResultView, props()))
      expect(linkMock).not.toHaveBeenCalled()
    })
    it('creates the page with the real chapters, shows the link and turns on Copy link at this time', async () => {
      linkMock.mockResolvedValue({ fileUrl: 'https://f/x.mp4', watchUrl: 'https://app.test/watch/v123', canonicalUrl: null, pageError: null })
      const { container } = render(createElement(ResultView, props({ result: renderedResult(), previewSettings: settings })))
      const btn = () => personalized(container).querySelector('[data-share="link"]') as HTMLButtonElement
      expect(btn().disabled).toBe(true)
      click(container)
      await flush()
      expect(linkMock).toHaveBeenCalledTimes(1)
      const arg = linkMock.mock.calls[0][0]
      expect(arg).toMatchObject({ url: 'https://cdn.example.com/personalized.mp4', kind: 'video' })
      expect(arg.chapters.map((c: { title: string }) => c.title)).toEqual(['Video', 'End card'])
      expect(note(container)).toContain('https://app.test/watch/v123')
      expect(btn().disabled).toBe(false)
    })
    it('explains plainly when the video only exists in this browser', async () => {
      const { container } = render(createElement(ResultView, props({ result: { type: 'video', url: 'blob:http://x/1', metadata: {} } })))
      click(container)
      await flush()
      expect(linkMock).not.toHaveBeenCalled()
      expect(note(container)).toMatch(/only exists in this browser/i)
    })
    it('respects an explicitly empty publishUrl: layers or sound were not saved, so nothing is shared even though the result has a web address', async () => {
      const { container } = render(createElement(ResultView, props({ result: { type: 'video', url: 'https://cdn.example.com/personalized.mp4', metadata: { publishUrl: '' } } })))
      click(container)
      await flush()
      expect(linkMock).not.toHaveBeenCalled()
      expect(note(container)).toMatch(/no saved copy to share/i)
    })
    it('shares the publishUrl the provider names, not the raw result address', async () => {
      linkMock.mockResolvedValue({ fileUrl: 'https://f/x.mp4', watchUrl: 'https://app.test/watch/v9', canonicalUrl: null, pageError: null })
      const { container } = render(createElement(ResultView, props({ result: { type: 'video', url: 'https://cdn.example.com/raw.mp4', metadata: { publishUrl: 'https://cdn.example.com/with-layers.mp4' } } })))
      click(container)
      await flush()
      expect(linkMock.mock.calls[0][0].url).toBe('https://cdn.example.com/with-layers.mp4')
    })
    it('shows the plain-language reason when the page could not be made', async () => {
      linkMock.mockResolvedValue({ fileUrl: 'https://f/x.mp4', watchUrl: null, canonicalUrl: null, pageError: 'Sign in to create a page link. Your file link still works.' })
      const { container } = render(createElement(ResultView, props()))
      click(container)
      await flush()
      expect(note(container)).toMatch(/sign in to create a page link/i)
      expect((personalized(container).querySelector('[data-share="link"]') as HTMLButtonElement).disabled).toBe(true)
    })
  })
})
