import { describe, test, expect, afterEach } from 'vitest';
import { VideoPlayerModal } from '../VideoPlayerModal.jsx';

afterEach(() => { document.body.innerHTML = ''; });

describe('VideoPlayerModal', () => {
  test('is the enhanced viewer: custom controls, panels, no Add/Use actions', () => {
    const m = new VideoPlayerModal({ url: 'https://example.com/a.mp4', title: 'Clip' });
    m.open();
    expect(m.overlay.querySelector('video.media-el').getAttribute('src')).toBe('https://example.com/a.mp4');
    expect(m.overlay.querySelector('[data-panel="picture"]')).toBeTruthy();
    expect(m.overlay.querySelector('[data-action="use-media"]')).toBeNull();
    expect(m.overlay.querySelector('[data-action="add-to-timeline"]')).toBeNull();
    expect(m.overlay.querySelector('.modal-cancel')).toBeTruthy();
  });
  test('starts muted (browsers only allow muted autoplay) and tolerates a missing url', () => {
    const m = new VideoPlayerModal({ url: 'https://example.com/a.mp4' });
    m.open();
    expect(m.overlay.querySelector('.media-el').muted).toBe(true);
    const empty = new VideoPlayerModal({});
    empty.open();
    expect(empty.overlay.textContent).toMatch(/No media loaded/);
  });
});
