import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import { PreviewMediaModal } from '../PreviewMediaModal.jsx';

const open = (opts = {}) => {
  const modal = new PreviewMediaModal({ mediaUrl: 'https://example.com/clip.mp4', mediaType: 'video', ...opts });
  modal.open();
  return modal;
};
const media = (m) => m.overlay.querySelector('.media-el');

describe('PreviewMediaModal playback surface', () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { document.body.innerHTML = ''; });

  test('video element is created once and survives every control change', () => {
    const m = open();
    const el = media(m);
    expect(el).toBeTruthy();

    m.handleControlAction('toggle-mute');
    m.setVolume(40);
    m.setSpeed(1.5);
    m.setAspect('9:16');
    m.handleControlAction('loop');
    m.handleControlAction('toggle-waveform');
    el.dispatchEvent(new Event('play'));
    el.dispatchEvent(new Event('pause'));
    el.dispatchEvent(new Event('loadedmetadata'));

    expect(media(m)).toBe(el); // same node: no reload, no lost state
    expect(el.playbackRate).toBe(1.5);
    expect(el.loop).toBe(true);
    expect(el.volume).toBeCloseTo(0.4);
  });

  test('listeners attach once even if setupEventListeners is called repeatedly', () => {
    const m = open();
    const el = media(m);
    const spy = vi.spyOn(el, 'addEventListener');
    m.setupEventListeners();
    m.setupEventListeners();
    expect(spy).not.toHaveBeenCalled();

    const toggle = vi.spyOn(m, 'togglePlay').mockImplementation(() => {});
    m.overlay.querySelector('[data-action="play-pause"]').click();
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  test('shows real metadata or Not Available, never hardcoded 1920x1080 / 30fps', () => {
    const m = open();
    const info = (k) => m.overlay.querySelector(`[data-info="${k}"]`).textContent;
    expect(info('resolution')).toBe('Not Available');
    expect(info('frameRate')).toBe('Not Available');
    expect(m.overlay.innerHTML).not.toContain('1920 × 1080');

    const el = media(m);
    Object.defineProperty(el, 'videoWidth', { value: 1280, configurable: true });
    Object.defineProperty(el, 'videoHeight', { value: 720, configurable: true });
    Object.defineProperty(el, 'duration', { value: 90, configurable: true });
    el.dispatchEvent(new Event('loadedmetadata'));
    expect(info('resolution')).toBe('1280 × 720');
    expect(info('duration')).toBe('1:30');
  });

  test('aspect ratio selection is wired to the viewport', () => {
    const m = open();
    m.setAspect('1:1');
    expect(m.overlay.querySelector('.viewport-wrapper').style.aspectRatio).toBe('1 / 1');
  });

  test('loop toggle uses native looping', () => {
    const m = open();
    m.handleControlAction('loop');
    expect(media(m).loop).toBe(true);
    m.handleControlAction('loop');
    expect(media(m).loop).toBe(false);
  });

  test('scrubber is a keyboard-accessible slider', () => {
    const m = open();
    const el = media(m);
    Object.defineProperty(el, 'duration', { value: 100, configurable: true });
    el.dispatchEvent(new Event('loadedmetadata'));
    const track = m.overlay.querySelector('.scrubber-track');
    expect(track.getAttribute('role')).toBe('slider');
    track.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(el.currentTime).toBe(5);
    track.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    expect(el.currentTime).toBe(100);
  });

  test('Loop Section needs a valid start and end', () => {
    const m = open();
    const el = media(m);
    Object.defineProperty(el, 'duration', { value: 60, configurable: true });
    el.dispatchEvent(new Event('loadedmetadata'));
    el.currentTime = 10; m.handleControlAction('section-start');
    expect(m.overlay.querySelector('[data-action="section-toggle"]').disabled).toBe(true);
    el.currentTime = 20; m.handleControlAction('section-end');
    expect(m.section).toMatchObject({ start: 10, end: 20, enabled: true });
    expect(m.overlay.querySelector('.pm-section').hidden).toBe(false);
    el.currentTime = 5; m.handleControlAction('section-end'); // end before start
    expect(m.section.enabled).toBe(false);
    m.handleControlAction('section-clear');
    expect(m.section).toEqual({ start: null, end: null, enabled: false });
  });

  test('typing in a field does not trigger shortcuts; Escape closes menus first', () => {
    const m = open();
    const toggle = vi.spyOn(m, 'togglePlay').mockImplementation(() => {});
    const input = document.createElement('input'); input.type = 'text';
    m.overlay.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(toggle).not.toHaveBeenCalled();
    m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'k', bubbles: true }));
    expect(toggle).toHaveBeenCalledTimes(1);

    m.toggleMenu('speed');
    expect(m.overlay.querySelector('[data-menu-for="speed"]').hidden).toBe(false);
    m.overlay.querySelector('.pm-root').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(m.overlay.querySelector('[data-menu-for="speed"]').hidden).toBe(true);
  });

  test('volume, mute and speed persist per user and restore', () => {
    const a = open({ userId: 'user_a' });
    a.setVolume(25); a.setSpeed(2);
    const reopened = open({ userId: 'user_a' });
    expect(reopened.volume).toBe(25);
    expect(reopened.playbackSpeed).toBe(2);
    const other = open({ userId: 'user_b' });
    expect(other.volume).toBe(100);
  });

  test('unsupported features report instead of failing silently', () => {
    const m = open();
    m.toggleFullscreen();
    expect(m.overlay.querySelector('.pm-status').hidden).toBe(false);
  });

  test('media errors surface a plain-language message', () => {
    const m = open();
    const el = media(m);
    Object.defineProperty(el, 'error', { value: { code: 4 }, configurable: true });
    el.dispatchEvent(new Event('error'));
    expect(m.overlay.querySelector('.pm-status').textContent).toMatch(/supported|format/i);
  });

  test('media URL cannot break out of the attribute', () => {
    const m = open({ mediaUrl: 'x.mp4" onerror="window.__pwn=1' });
    expect(media(m).getAttribute('onerror')).toBeNull();
  });

  test('destroy cleans up document listeners', () => {
    const m = open();
    const remove = vi.spyOn(document, 'removeEventListener');
    m.destroy();
    const names = remove.mock.calls.map((c) => c[0]);
    expect(names).toEqual(expect.arrayContaining(['fullscreenchange', 'pointerdown']));
  });
});
