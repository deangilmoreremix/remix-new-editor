// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

// The watch page records one thumbnail click per viewing session when the link carries ?tv=, and never when analytics is off.
let sessionId = 'abcdefghijklmnop1234';
vi.mock('../analyticsClient.js', () => ({
  createAnalytics: vi.fn(() => ({ track: vi.fn(), trackWatch: vi.fn(), onPlayerChange: vi.fn(), flush: vi.fn(), destroy: vi.fn(), get sessionId() { return sessionId; } })),
  consentMode: () => 'full',
}));
vi.mock('../heatmapCapture.js', async (orig) => ({ ...(await orig()), createHeatmapCapture: () => ({ destroy() {} }) }));

import { mountWatchPage } from '../../../../pages/WatchPage.jsx';

const proj = { title: 'Demo', timelineSeconds: 5, tracks: [{ id: 'v', type: 'video', items: [{ left: 0, width: 100, id: 'vid', type: 'video', src: 'https://cdn/x.mp4' }] }] };
async function mount(search, recordThumbnailClick) {
  window.history.replaceState({}, '', `/watch/abcdefgh12${search}`);
  const box = document.createElement('div');
  document.body.appendChild(box);
  await mountWatchPage(box, 'abcdefgh12', {
    fetchVideo: async () => ({ id: 'abcdefgh12', title: 'Demo', project: proj, privacy: 'public' }),
    createEngine: () => ({ play() {}, pause() {}, seekToFrame() {}, destroy() {} }),
    recordThumbnailClick,
  });
}

describe('watch page: thumbnail click', () => {
  beforeEach(() => { sessionId = 'abcdefghijklmnop1234'; document.head.innerHTML = ''; document.body.innerHTML = ''; });
  it('records the design tag with the session id', async () => {
    const rec = vi.fn();
    await mount('?tv=A', rec);
    expect(rec).toHaveBeenCalledTimes(1);
    expect(rec.mock.calls[0][0]).toMatchObject({ videoId: 'abcdefgh12', tag: 'A', sessionId: 'abcdefghijklmnop1234' });
  });
  it('records nothing for a plain link, a malformed tag or an opted-out viewer', async () => {
    const rec = vi.fn();
    await mount('', rec);
    await mount('?tv=%3Cb%3E', rec);
    sessionId = null; // analytics off: no session id
    await mount('?tv=A', rec);
    expect(rec).not.toHaveBeenCalled();
  });
});
