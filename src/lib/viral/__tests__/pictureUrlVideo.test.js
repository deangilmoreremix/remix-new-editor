import { describe, expect, it } from 'vitest';
import { pictureUrl } from '../previewMedia.js';

describe('pictureUrl', () => {
  it('is empty when the only media is a video', () => {
    expect(pictureUrl({ mediaType: 'image', media: [{ previewUrl: 'https://x.test/a.mp4?sig=1', type: 'video' }] })).toBe('');
  });
});
