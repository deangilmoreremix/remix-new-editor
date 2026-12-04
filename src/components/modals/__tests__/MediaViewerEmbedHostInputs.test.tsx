// @vitest-environment jsdom
// The optional inputs a host can give the embedded viewer. With none of them, nothing changes (that is tested too).
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { createElement } from 'react'
import { MediaViewerEmbed } from '../MediaViewerEmbed'

// Capturing a frame needs real video decoding, which jsdom does not have: stand in for it.
vi.mock('../../../lib/playback/capture.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../lib/playback/capture.js')>()
  return { ...real, captureVideoFrame: vi.fn(async () => new Blob(['png'], { type: 'image/png' })) }
})

afterEach(() => { cleanup(); localStorage.clear(); document.body.innerHTML = '' })

const SRC = 'https://example.com/a.mp4'
const TRANSCRIPT = { lang: 'en', lines: [{ startMs: 0, endMs: 4000, text: 'Welcome' }, { startMs: 6000, endMs: 9000, text: 'Pricing' }] }
const CHAPTERS = [{ startMs: 0, title: 'Intro' }, { startMs: 5000, title: 'Pricing' }]
const status = (c: HTMLElement) => (c.querySelector('.pm-status') as HTMLElement).textContent
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

describe('with no host inputs the viewer is exactly as before', () => {
  it('has no Use-this-frame, no Chapters tool, and a disabled link button', () => {
    const { container } = render(createElement(MediaViewerEmbed, { src: SRC }))
    expect(container.querySelector('[data-capture="use"]')).toBeNull()
    expect(container.querySelector('[data-panel="contents"]')).toBeNull()
    expect((container.querySelector('[data-share="link"]') as HTMLButtonElement).disabled).toBe(true)
    expect(container.querySelector('[data-chapter-tick]')).toBeNull()
  })
})

describe('transcript and chapters', () => {
  it('a transcript shows the Chapters/transcript tool and lists its lines', () => {
    const { container } = render(createElement(MediaViewerEmbed, { src: SRC, transcript: TRANSCRIPT }))
    const tool = container.querySelector('[data-panel="contents"]') as HTMLElement
    expect(tool).not.toBeNull()
    tool.click()
    expect(container.querySelectorAll('.pm-transcript li')).toHaveLength(2)
  })

  it('chapters show the tool too', () => {
    const { container } = render(createElement(MediaViewerEmbed, { src: SRC, chapters: CHAPTERS }))
    expect(container.querySelector('[data-panel="contents"]')).not.toBeNull()
  })

  it('an empty transcript is the same as none (nothing invented)', () => {
    const { container } = render(createElement(MediaViewerEmbed, { src: SRC, transcript: { lang: 'en', lines: [] } }))
    expect(container.querySelector('[data-panel="contents"]')).toBeNull()
  })

  it('a re-render with equal content does not restart the viewer; changed content does', () => {
    const { container, rerender } = render(createElement(MediaViewerEmbed, { src: SRC, transcript: { ...TRANSCRIPT } }))
    const first = container.querySelector('video')
    rerender(createElement(MediaViewerEmbed, { src: SRC, transcript: { ...TRANSCRIPT, lines: TRANSCRIPT.lines.map((l) => ({ ...l })) } }))
    expect(container.querySelector('video')).toBe(first)
    rerender(createElement(MediaViewerEmbed, { src: SRC, transcript: { ...TRANSCRIPT, lines: [{ startMs: 0, endMs: 1000, text: 'Different' }] } }))
    expect(container.querySelector('video')).not.toBe(first)
  })
})

describe('share link', () => {
  it('a supporting page enables "Copy link at this time"', () => {
    const { container } = render(createElement(MediaViewerEmbed, { src: SRC, shareUrl: 'https://x.example/watch/abcdefgh12?cr=tok' }))
    expect((container.querySelector('[data-share="link"]') as HTMLButtonElement).disabled).toBe(false)
  })
})

describe('"Use this frame"', () => {
  it('appears only when the host gives a handler, and hands it the frame', async () => {
    const onUseFrame = vi.fn()
    const { container } = render(createElement(MediaViewerEmbed, { src: SRC, onUseFrame }))
    const button = container.querySelector('[data-capture="use"]') as HTMLElement
    expect(button).not.toBeNull()
    fireEvent.click(button)
    await flush()
    expect(onUseFrame).toHaveBeenCalledTimes(1)
    const arg = onUseFrame.mock.calls[0][0]
    expect(arg.blob).toBeInstanceOf(Blob)
    expect(arg.type).toBe('image/png')
    expect(typeof arg.time).toBe('number')
    expect(status(container)).toBe('Frame sent.') // the default message is unchanged
  })

  it('shows a message the host returns', async () => {
    const { container } = render(createElement(MediaViewerEmbed, { src: SRC, onUseFrame: async () => 'Saved to your library.' }))
    fireEvent.click(container.querySelector('[data-capture="use"]') as HTMLElement)
    await flush()
    expect(status(container)).toBe('Saved to your library.')
  })

  it('shows the host\'s own error (e.g. sign in), and the generic text for anything else', async () => {
    const { container, rerender } = render(createElement(MediaViewerEmbed, { src: SRC, onUseFrame: async () => { throw new Error('Sign in to save this frame.') } }))
    fireEvent.click(container.querySelector('[data-capture="use"]') as HTMLElement)
    await flush()
    expect(status(container)).toBe('Sign in to save this frame.')
    rerender(createElement(MediaViewerEmbed, { src: SRC, onUseFrame: async () => { throw new Error('') } }))
    fireEvent.click(container.querySelector('[data-capture="use"]') as HTMLElement)
    await flush()
    expect(status(container)).toBe("The frame couldn't be captured.")
  })

  it('a new handler identity on every render neither restarts playback nor is ignored (the latest one is called)', async () => {
    const first = vi.fn(); const second = vi.fn()
    const { container, rerender } = render(createElement(MediaViewerEmbed, { src: SRC, onUseFrame: first }))
    const video = container.querySelector('video')
    rerender(createElement(MediaViewerEmbed, { src: SRC, onUseFrame: second }))
    expect(container.querySelector('video')).toBe(video)
    fireEvent.click(container.querySelector('[data-capture="use"]') as HTMLElement)
    await flush()
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })
})
