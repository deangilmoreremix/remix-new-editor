// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { createElement } from 'react'
import { EmbeddedMediaViewer } from '../EmbeddedMediaViewer.jsx'
import { MediaViewerEmbed } from '../MediaViewerEmbed'

afterEach(() => { cleanup(); localStorage.clear(); document.body.innerHTML = ''; document.body.className = ''; document.body.style.overflow = '' })

const host = () => { const el = document.createElement('div'); document.body.appendChild(el); return el }

describe('EmbeddedMediaViewer', () => {
  it('mounts the same viewer into any element, without modal chrome or page-scroll lock', () => {
    const el = host()
    const v = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4' }).mount(el)
    expect(el.querySelector('video.media-el')).toBeTruthy()
    expect(el.querySelector('[data-panel="picture"]')).toBeTruthy()
    expect(el.querySelector('.previewmedia-footer')).toBeNull()
    expect(el.querySelector('[data-action="use-media"]')).toBeNull()
    expect(document.body.classList.contains('modal-open')).toBe(false)
    expect(document.body.style.overflow).toBe('')
    v.unmount()
  })

  it('keeps the host element on unmount and empties it', () => {
    const el = host()
    const v = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4' }).mount(el)
    v.unmount()
    expect(document.body.contains(el)).toBe(true)
    expect(el.innerHTML).toBe('')
    v.destroy() // safe to call again
  })

  it('applies loop and poster like the plain <video> it replaces, and autoplays muted', () => {
    const el = host()
    new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4', loop: true, poster: 'https://example.com/p.jpg', autoplay: true }).mount(el)
    const video = el.querySelector('video') as HTMLVideoElement
    expect(video.loop).toBe(true)
    expect(video.getAttribute('poster')).toBe('https://example.com/p.jpg')
    expect(video.muted).toBe(true)
    expect(el.querySelector('[data-action="loop"]')?.getAttribute('aria-pressed')).toBe('true')
  })

  it('compact mode drops the file name and info row', () => {
    const el = host()
    new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4', compact: true }).mount(el)
    expect(el.querySelector('.pm-root')?.classList.contains('pm-compact')).toBe(true)
  })

  it('the mini player works from a host: it hides the host (keeping its size) and the page keeps scrolling', () => {
    const el = host()
    const v = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4' }).mount(el)
    const video = el.querySelector('video')
    ;(el.querySelector('[data-action="mini"]') as HTMLElement).click()
    expect(el.style.visibility).toBe('hidden')
    expect(document.body.style.overflow).toBe('')
    expect(document.querySelector('.pm-mini')?.contains(video as Node)).toBe(true)
    ;(document.querySelector('.pm-mini [data-mini="restore"]') as HTMLElement).click()
    expect(el.style.visibility).toBe('')
    expect(el.contains(video as Node)).toBe(true)
    expect(document.body.style.overflow).toBe('') // never locked
    v.unmount()
  })

  it('closing a mini player in an embed only stops playback and removes the floating box', () => {
    const el = host()
    const v = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4' }).mount(el)
    ;(el.querySelector('[data-action="mini"]') as HTMLElement).click()
    ;(document.querySelector('.pm-mini [data-mini="close"]') as HTMLElement).click()
    expect(document.querySelector('.pm-mini')).toBeNull()
    expect(document.body.contains(el)).toBe(true)
    v.unmount()
  })

  it('unmounting while minimized removes the floating player', () => {
    const el = host()
    const v = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4' }).mount(el)
    ;(el.querySelector('[data-action="mini"]') as HTMLElement).click()
    v.unmount()
    expect(document.querySelector('.pm-mini')).toBeNull()
  })

  it('two viewers side by side do not interfere', () => {
    const a = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4', userId: 'u' }).mount(host())
    const b = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/b.mp4', userId: 'u' }).mount(host())
    ;(document.querySelectorAll('[data-panel="picture"]')[0] as HTMLElement).click()
    expect((document.querySelectorAll('[data-panel-body="picture"]')[0] as HTMLElement).hidden).toBe(false)
    expect((document.querySelectorAll('[data-panel-body="picture"]')[1] as HTMLElement).hidden).toBe(true)
    a.unmount(); b.unmount()
  })
})

describe('MediaViewerEmbed (React)', () => {
  it('renders the viewer once per source and tears it down on unmount', () => {
    const { container, unmount, rerender } = render(createElement(MediaViewerEmbed, { src: 'https://example.com/a.mp4', autoplay: true, loop: true }))
    expect(container.querySelectorAll('video.media-el')).toHaveLength(1)
    const first = container.querySelector('video')
    rerender(createElement(MediaViewerEmbed, { src: 'https://example.com/a.mp4', autoplay: true, loop: true }))
    expect(container.querySelector('video')).toBe(first) // same props: not rebuilt
    rerender(createElement(MediaViewerEmbed, { src: 'https://example.com/b.mp4', autoplay: true, loop: true }))
    expect(container.querySelector('video')).not.toBe(first)
    expect(container.querySelector('video')?.getAttribute('src')).toBe('https://example.com/b.mp4')
    unmount()
    expect(document.querySelector('.pm-mini')).toBeNull()
  })

  it('renders nothing playable without a source', () => {
    const { container } = render(createElement(MediaViewerEmbed, { src: '' }))
    expect(container.querySelector('video')).toBeNull()
  })

  it('caps the picture height with a CSS variable (default 50vh)', () => {
    const { container } = render(createElement(MediaViewerEmbed, { src: 'https://example.com/a.mp4' }))
    expect((container.firstChild as HTMLElement).style.getPropertyValue('--pm-max-h')).toBe('50vh')
  })

  it('remembers nothing by default (short previews and results), and only when the host opts in', () => {
    const { container, rerender } = render(createElement(MediaViewerEmbed, { src: 'https://example.com/a.mp4' }))
    const video = container.querySelector('video') as HTMLVideoElement
    Object.defineProperty(video, 'duration', { value: 100, configurable: true })
    video.dispatchEvent(new Event('loadedmetadata'))
    video.currentTime = 50
    video.dispatchEvent(new Event('timeupdate'))
    cleanup()
    expect(localStorage.getItem('sv.playback.marks.v1:anon')).toBeNull()
    const r = render(createElement(MediaViewerEmbed, { src: 'https://example.com/a.mp4', remember: true }))
    const v2 = r.container.querySelector('video') as HTMLVideoElement
    Object.defineProperty(v2, 'duration', { value: 100, configurable: true })
    v2.dispatchEvent(new Event('loadedmetadata'))
    v2.currentTime = 50
    v2.dispatchEvent(new Event('timeupdate'))
    r.unmount()
    expect(localStorage.getItem('sv.playback.marks.v1:anon')).not.toBeNull() // positive control: the same flow DOES store when the host opts in
    void rerender
  })
})
