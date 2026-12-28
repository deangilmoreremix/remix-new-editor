// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getPreviewMedia, pictureUrl, fallbackPictureUrl } from '../previewMedia.js';

describe('viral picture address', () => {
  it('is the picture the card shows (the result, not the first one)', () => {
    const item = { media: [{ type: 'image', role: 'reference', previewUrl: 'https://x.test/ref.jpg' }, { type: 'image', role: 'result', previewUrl: 'https://x.test/result.jpg' }] };
    expect(getPreviewMedia(item).role).toBe('result');
    expect(pictureUrl(item)).toBe('https://x.test/result.jpg');
  });
  it('makes a site-relative address absolute', () => {
    expect(pictureUrl({ media: [{ type: 'image', previewUrl: '/thumbnails/a.webp' }] })).toBe(`${location.origin}/thumbnails/a.webp`);
  });
  it('never falls back to a video', () => {
    const item = { media: [{ type: 'image', previewUrl: 'https://x.test/a.jpg', sourceUrl: 'https://video.twimg.com/v/a.mp4?tag=1' }] };
    expect(fallbackPictureUrl(item)).toBe('');
  });
});
