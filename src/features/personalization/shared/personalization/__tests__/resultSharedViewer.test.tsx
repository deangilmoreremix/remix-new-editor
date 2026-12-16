// @vitest-environment jsdom
/**
 * The personalized result (Original + Personalized) is shown in the shared media viewer, not a bare <video>.
 * ResultView is the real component the modal renders after a generation.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { ResultView } from '../PersonalizationModal'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }) }))

afterEach(() => { cleanup(); document.body.innerHTML = '' })

const props = (over: Record<string, unknown> = {}) => ({
  result: { type: 'video', url: 'https://cdn.example.com/personalized.mp4', metadata: {} },
  resultTab: 'videos',
  setResultTab: vi.fn(),
  source: { id: 's1', title: 'Demo', mediaType: 'video', sourceMedia: 'https://cdn.example.com/original.mp4', poster: null },
  promptState: {},
  generateAgain: vi.fn(), returnToEditing: vi.fn(), retryBranding: vi.fn(), outputType: 'video', setOutputType: vi.fn(),
  download: vi.fn(), editInImageStudio: vi.fn(), editInVideoStudio: vi.fn(), publish: vi.fn(),
  sharedMediaCount: 0, isVideo: true, eligibleModes: [], mode: 'recreate', setMode: vi.fn(),
  ...over,
})

describe('ResultView video', () => {
  it('shows Original and Personalized in the shared viewer, autoplaying muted on a loop as before', () => {
    const { container } = render(createElement(ResultView, props()))
    const original = container.querySelector('[aria-label="Original video"] video') as HTMLVideoElement
    const personalized = container.querySelector('[aria-label="Personalized video"] video') as HTMLVideoElement
    expect(original.getAttribute('src')).toBe('https://cdn.example.com/original.mp4')
    expect(personalized.getAttribute('src')).toBe('https://cdn.example.com/personalized.mp4')
    for (const v of [original, personalized]) {
      expect(v.loop).toBe(true)
      expect(v.muted).toBe(true)
    }
    // the shared viewer's tools are present on both
    expect(container.querySelectorAll('[data-panel="picture"]')).toHaveLength(2)
    // no bare <video> left over
    expect(container.querySelectorAll('video:not(.media-el)')).toHaveLength(0)
  })

  it('keeps the surrounding actions (Download etc.) working', () => {
    const p = props()
    render(createElement(ResultView, p))
    fireEvent.click(screen.getByRole('button', { name: /^download$/i }))
    expect(p.download).toHaveBeenCalled()
  })

  it('shows only the personalized viewer when there is no original clip', () => {
    const { container } = render(createElement(ResultView, props({ source: { id: 's1', title: 'Demo', mediaType: 'video', sourceMedia: null } })))
    expect(container.querySelector('[aria-label="Original video"]')).toBeNull()
    expect(container.querySelector('[aria-label="Personalized video"] video')).toBeTruthy()
  })

  it('tears both viewers down when the result view goes away (no floating mini player left behind)', () => {
    const { container, unmount } = render(createElement(ResultView, props()))
    ;(container.querySelector('[aria-label="Original video"] [data-action="mini"]') as HTMLElement).click()
    expect(document.querySelector('.pm-mini')).toBeTruthy()
    unmount()
    expect(document.querySelector('.pm-mini')).toBeNull()
  })

  it('the two viewers are independent (opening a panel in one does not open it in the other)', () => {
    const { container } = render(createElement(ResultView, props()))
    ;(container.querySelector('[aria-label="Original video"] [data-panel="picture"]') as HTMLElement).click()
    expect((container.querySelector('[aria-label="Original video"] [data-panel-body="picture"]') as HTMLElement).hidden).toBe(false)
    expect((container.querySelector('[aria-label="Personalized video"] [data-panel-body="picture"]') as HTMLElement).hidden).toBe(true)
  })
})
