// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const picker = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('../modals/MyVideoPagesModal.js', () => ({ openMyVideoPages: picker.open }));
vi.mock('../../lib/landingPages/pickerModal.js', () => ({
  toPickerVideo: (v) => (v && /^https:\/\//.test(v.url) ? v : null),
}));

const hist = vi.hoisted(() => ({ list: [] }));
vi.mock('../../lib/generationHistory.js', () => ({ loadGenerationHistory: async () => hist.list }));

import { openVideoPages, latestFromSaved, pickLatest } from '../VideoPagesButton.js';

describe('openVideoPages', () => {
  beforeEach(() => { picker.open.mockClear(); });

  it('with nothing finished this session it loads your newest video or picture from history (no upload)', async () => {
    hist.list = [{ type: 'audio', url: 'https://x.test/a.mp3' }, { type: 'image', url: 'https://x.test/new.png', prompt: 'Newest' }, { type: 'video', url: 'https://x.test/old.mp4' }];
    await openVideoPages();
    expect(picker.open).toHaveBeenCalledWith({ items: expect.any(Array), video: expect.objectContaining({ url: 'https://x.test/new.png', type: 'image' }) });
  });

  it('pickLatest skips audio and unusable links', () => {
    expect(pickLatest([{ type: 'audio', url: 'https://x/a.mp3' }, { type: 'video', url: 'blob:x' }, { type: 'video', url: 'https://x/v.mp4' }])?.url).toBe('https://x/v.mp4');
    expect(pickLatest([])).toBeNull();
  });

  it('only a user who has never made anything gets the chooser', async () => {
    hist.list = [];
    await openVideoPages();
    expect(picker.open).toHaveBeenCalledWith({ items: expect.any(Array), video: null });
  });

  it('opens with the video a studio hands it', async () => {
    await openVideoPages({ type: 'video', url: 'https://x.test/a.mp4', prompt: 'A fox', studio: 'video' });
    expect(picker.open).toHaveBeenCalledWith({ items: expect.any(Array), video: expect.objectContaining({ url: 'https://x.test/a.mp4', type: 'video', prompt: 'A fox' }) });
  });

  it('ignores audio and non-https output', () => {
    expect(latestFromSaved({ type: 'audio', url: 'https://x.test/a.mp3' })).toBeNull();
    expect(latestFromSaved({ type: 'image', url: 'blob:abc' })).toBeNull();
    expect(latestFromSaved({ type: 'image', url: 'https://x.test/a.png' })).toMatchObject({ type: 'image' });
  });
});

describe('the window opens even when the history never answers', () => {
  it('waits 1.5 seconds at most, then opens My Video Pages', async () => {
    vi.useFakeTimers();
    const open = vi.fn();
    vi.doMock('../../lib/generationHistory.js', () => ({ loadGenerationHistory: () => new Promise(() => {}) }));
    vi.doMock('../modals/MyVideoPagesModal.js', () => ({ openMyVideoPages: open }));
    vi.doMock('../../lib/landingPages/pickerModal.js', () => ({ toPickerVideo: (v) => v }));
    vi.doMock('../studio/landingPageAction.js', () => ({ recentItems: async () => [] }));
    vi.resetModules();
    const { openVideoPages } = await import('../VideoPagesButton.js');
    openVideoPages();
    await vi.advanceTimersByTimeAsync(1600);
    expect(open).toHaveBeenCalledTimes(1);
    vi.useRealTimers(); vi.resetModules(); vi.doUnmock('../../lib/generationHistory.js'); vi.doUnmock('../../lib/landingPages/pickerModal.js'); vi.doUnmock('../modals/MyVideoPagesModal.js'); vi.doUnmock('../studio/landingPageAction.js');
  });
});
