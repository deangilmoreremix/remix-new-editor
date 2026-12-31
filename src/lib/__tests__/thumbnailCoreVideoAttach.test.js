import { describe, test, expect, afterEach } from 'vitest';
import { attachHidden, release } from '../thumbnailCore/video.js';

// Safari (WebKit) draws a blank picture from a video that is not in the page; this is the guard that keeps the video in the page while it is used.
describe('thumbnail core: a video used for frames is kept in the page, hidden', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  test('attachHidden puts the video in the page, invisible, not clickable and hidden from assistive tech', () => {
    const v = attachHidden(document.createElement('video'));
    expect(document.body.contains(v)).toBe(true);
    expect(v.getAttribute('aria-hidden')).toBe('true');
    expect(v.tabIndex).toBe(-1);
    expect(v.style.pointerEvents).toBe('none');
    expect(Number(v.style.opacity)).toBeLessThan(0.1);
    expect(v.style.position).toBe('fixed');
  });

  test('release takes it out of the page again, and releasing twice is harmless', () => {
    const v = attachHidden(document.createElement('video'));
    release(v);
    expect(document.body.contains(v)).toBe(false);
    expect(() => release(v)).not.toThrow();
  });

  test('a video that was never attached can still be released', () => {
    expect(() => release(document.createElement('video'))).not.toThrow();
  });
});
