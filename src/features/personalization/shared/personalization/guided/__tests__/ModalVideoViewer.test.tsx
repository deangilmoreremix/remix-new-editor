// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { createElement } from 'react'
import { ModalVideoViewer } from '../ModalVideoViewer'

afterEach(() => { cleanup(); localStorage.clear(); document.body.innerHTML = ''; document.body.className = ''; document.body.style.overflow = '' })

describe('ModalVideoViewer', () => {
  it('shows the shared viewer (with its picture tools) instead of a plain <video>', () => {
    const { container } = render(createElement(ModalVideoViewer, { src: 'https://example.com/a.mp4', ariaLabel: 'Demo video' }))
    expect(container.querySelector('video.media-el')).toBeTruthy()
    expect(container.querySelector('[data-panel="picture"]')).toBeTruthy()
  })

  it('plays muted and looping by default, like the clip it replaces', () => {
    const { container } = render(createElement(ModalVideoViewer, { src: 'https://example.com/a.mp4', poster: 'https://example.com/p.jpg', ariaLabel: 'Demo video' }))
    const video = container.querySelector('video') as HTMLVideoElement
    expect(video.loop).toBe(true)
    expect(video.muted).toBe(true)
    expect(video.getAttribute('poster')).toBe('https://example.com/p.jpg')
  })

  it('puts the host test id and attributes on the viewer\'s own <video>', () => {
    const { container } = render(createElement(ModalVideoViewer, {
      src: 'https://example.com/a.mp4', ariaLabel: 'Demo video', videoTestId: 'demo-player', videoAttributes: { 'data-template-id': 't1' },
    }))
    const video = container.querySelector('video[data-testid="demo-player"]')
    expect(video).toBeTruthy()
    expect(video?.getAttribute('data-template-id')).toBe('t1')
  })

  it('reports a failed clip and a clip that is ready', () => {
    const onError = vi.fn()
    const onReady = vi.fn()
    const { container } = render(createElement(ModalVideoViewer, { src: 'https://example.com/a.mp4', ariaLabel: 'Demo video', onError, onReady }))
    const video = container.querySelector('video') as HTMLVideoElement
    fireEvent.loadedMetadata(video)
    expect(onReady).toHaveBeenCalled()
    fireEvent.error(video)
    expect(onError).toHaveBeenCalled()
  })

  it('reports a clip that loaded before it started listening', () => {
    const readyState = vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(HTMLMediaElement.HAVE_METADATA)
    const onReady = vi.fn()
    render(createElement(ModalVideoViewer, { src: 'https://example.com/a.mp4', ariaLabel: 'Demo video', onReady }))
    expect(onReady).toHaveBeenCalled()
    readyState.mockRestore()
  })

  it('keeps clicks inside the viewer from reaching a selectable card around it', () => {
    const onCardClick = vi.fn()
    const { container } = render(createElement('div', { onClick: onCardClick }, createElement(ModalVideoViewer, { src: 'https://example.com/a.mp4', ariaLabel: 'Demo video' })))
    fireEvent.click(container.querySelector('[data-testid="pz-shared-viewer"]') as HTMLElement)
    expect(onCardClick).not.toHaveBeenCalled()
  })
})
