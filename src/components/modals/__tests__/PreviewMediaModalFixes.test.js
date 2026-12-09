import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';

const captureMock = vi.hoisted(() => ({ captureVideoFrame: vi.fn() }));
vi.mock('../../../lib/playback/capture.js', async (importOriginal) => ({ ...(await importOriginal()), captureVideoFrame: captureMock.captureVideoFrame }));

import { PreviewMediaModal } from '../PreviewMediaModal.jsx';
import { EmbeddedMediaViewer } from '../EmbeddedMediaViewer.jsx';

const media = (m) => m.overlay.querySelector('.media-el');
const mockSession = () => {
  const handlers = {};
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: { setActionHandler: (a, f) => { handlers[a] = f; }, metadata: null } });
  return handlers;
};

describe('viewer fixes', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { document.body.innerHTML = ''; delete navigator.mediaSession; vi.restoreAllMocks(); });

  test('an embed released while minimized gives its host back', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const v = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4' }).mount(host);
    v.overlay.querySelector('[data-action="mini"]').click();
    expect(host.style.visibility).toBe('hidden');
    v.unmount();
    expect(host.style.visibility).toBe('');
    // A new viewer mounted into the same host after a reload is visible.
    const again = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4' }).mount(host);
    expect(host.style.visibility).toBe('');
    again.unmount();
  });

  test('media keys follow whichever viewer played last, including after alternating', () => {
    const handlers = mockSession();
    const hostA = document.body.appendChild(document.createElement('div'));
    const hostB = document.body.appendChild(document.createElement('div'));
    const a = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4' }).mount(hostA);
    const b = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/b.mp4' }).mount(hostB);
    const playA = vi.spyOn(a.media, 'play').mockResolvedValue();
    const playB = vi.spyOn(b.media, 'play').mockResolvedValue();
    a.media.dispatchEvent(new Event('play'));
    b.media.dispatchEvent(new Event('play'));
    a.media.dispatchEvent(new Event('play')); // back to A: it must take the keys back
    handlers.play();
    expect(playA).toHaveBeenCalledTimes(1);
    expect(playB).not.toHaveBeenCalled();
    b.media.dispatchEvent(new Event('play'));
    handlers.play();
    expect(playB).toHaveBeenCalledTimes(1);
    a.unmount(); b.unmount();
    expect(handlers.play).toBeNull();
  });

  test('closing a viewer cancels its pending error reload', () => {
    vi.useFakeTimers();
    try {
      const m = new PreviewMediaModal({ mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video' });
      m.open();
      const el = media(m);
      const load = vi.spyOn(el, 'load').mockImplementation(() => {});
      Object.defineProperty(el, 'networkState', { value: HTMLMediaElement.NETWORK_NO_SOURCE });
      el.dispatchEvent(new Event('error'));
      m.destroy();
      vi.advanceTimersByTime(2000);
      expect(load).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  test('capture stamps the moment the button was pressed, not when encoding finished', async () => {
    const m = new PreviewMediaModal({ mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video', onUseFrame: vi.fn().mockResolvedValue('ok') });
    m.open();
    const el = media(m);
    el.currentTime = 10;
    captureMock.captureVideoFrame.mockImplementation(async () => { el.currentTime = 12.5; return new Blob(['x'], { type: 'image/png' }); });
    await m.onCapture('use');
    expect(m.onUseFrame).toHaveBeenCalledWith(expect.objectContaining({ time: 10 }));
  });

  test('the transcript label says 200+ when the search was capped', () => {
    const lines = Array.from({ length: 250 }, (_, i) => ({ startMs: i * 1000, endMs: i * 1000 + 900, text: `pricing line ${i}` }));
    const m = new PreviewMediaModal({ mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video', transcript: { lang: 'en', lines, translations: {} } });
    m.open();
    const q = m.overlay.querySelector('[data-transcript-q]');
    q.value = 'pricing'; q.dispatchEvent(new Event('input', { bubbles: true }));
    expect(m.overlay.querySelector('[data-transcript-count]').textContent).toBe('200+ matches');
    expect(m.overlay.querySelectorAll('.pm-transcript li')).toHaveLength(200);
    q.value = 'line 7'; q.dispatchEvent(new Event('input', { bubbles: true }));
    expect(m.overlay.querySelector('[data-transcript-count]').textContent).toMatch(/^\d+ match(es)?$/);
  });

  test('a released viewer stops listening for keys on its host', () => {
    const host = document.body.appendChild(document.createElement('div'));
    const old = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/a.mp4' }).mount(host);
    const onKey = vi.spyOn(old, 'onKeyDown');
    old.unmount();
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
    expect(onKey).not.toHaveBeenCalled();
    const next = new EmbeddedMediaViewer({ mediaUrl: 'https://example.com/b.mp4' }).mount(host);
    const nextKey = vi.spyOn(next, 'onKeyDown');
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
    expect(nextKey).toHaveBeenCalledTimes(1);
    expect(onKey).not.toHaveBeenCalled();
    next.unmount();
  });
});
