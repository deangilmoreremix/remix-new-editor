// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MediaDetailView } from '../../MediaDetailView.js';

const policy = () => document.head.querySelector('meta[name="referrer"]')?.content;
afterEach(() => { MediaDetailView.closeActive(); document.body.innerHTML = ''; });

// video.twimg.com answers 403 to any request that names another site, so the address is withheld while one is open.
describe('a video.twimg.com video in the popup', () => {
  const open = (mediaUrl) => { const v = new MediaDetailView({ mediaUrl, mediaType: 'video', title: 'T' }); v.show(); return v; };

  it('asks without the site address while open, and restores it on close', async () => {
    const view = open('https://video.twimg.com/a.mp4');
    expect(policy()).toBe('no-referrer');
    view.hide();
    await vi.waitFor(() => expect(policy()).toBe('strict-origin-when-cross-origin'));
  });

  it('restores it when another popup replaces this one', () => {
    open('https://video.twimg.com/a.mp4');
    MediaDetailView.closeActive();
    expect(policy()).toBe('strict-origin-when-cross-origin');
  });

  it('leaves other videos alone', () => {
    open('https://media.beatapi.io/a.mp4');
    expect(policy()).not.toBe('no-referrer');
  });
});
