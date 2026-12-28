// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { pickThumbnailTarget, createStudioThumbnailButton } from '../studioThumbnailButton.js';

describe('pickThumbnailTarget', () => {
  it('uses the studio result when it is hosted', () => {
    expect(pickThumbnailTarget({ url: 'https://x.test/a.mp4', type: 'video' })).toEqual({ url: 'https://x.test/a.mp4', type: 'video' });
  });
  it('falls back to the newest result made this session', () => {
    const t = pickThumbnailTarget({ url: '', latest: { url: 'https://x.test/b.png', type: 'image', prompt: 'p' } });
    expect(t).toEqual({ url: 'https://x.test/b.png', type: 'image', prompt: 'p' });
  });
  it('ignores a result that is only on this device', () => {
    expect(pickThumbnailTarget({ url: 'blob:abc', type: 'image' })).toBeNull();
  });
});

describe('createStudioThumbnailButton', () => {
  it('tells the person to make something first when there is no result', async () => {
    const btn = createStudioThumbnailButton({ studioId: 'edit', getResult: () => '' });
    document.body.append(btn);
    btn.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.body.textContent).toMatch(/Make a video or picture first/);
  });
});
