// The Publish tab's poster field can open the shared thumbnail designer and keep the picture it returns.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import '../../addons/index.js';
import { renderSharePanel } from '../sharePanel.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
let host;
beforeEach(() => { document.body.innerHTML = ''; host = document.createElement('div'); document.body.appendChild(host); });

function mount(openDesigner) {
  renderSharePanel(host, {
    getInfo: async () => ({ id: 'abcdefgh12', title: 'Demo', published: true, view_count: 0 }),
    copy: vi.fn(async () => {}), download: vi.fn(), publish: vi.fn(), saveLink: vi.fn(), setPrivacy: vi.fn(), fetchStats: vi.fn(async () => []), listRevisions: vi.fn(async () => []),
    mergeTokens: () => ['firstName'], openDesigner, posterVideoUrl: () => 'https://cdn.example/v.mp4', defaultTitle: 'Demo',
  });
}

describe('poster designer button', () => {
  it('opens the designer with the video and puts the returned picture in the poster field', async () => {
    const open = vi.fn(async () => ({ url: 'https://cdn.example/thumb.png' }));
    mount(open); await tick(); await tick();
    host.querySelector('[data-share-design-poster]').click(); await tick(); await tick();
    expect(open).toHaveBeenCalledWith({ source: 'video-editor', videoUrl: 'https://cdn.example/v.mp4', headline: 'Demo' });
    expect(host.querySelector('[data-share-poster]').value).toBe('https://cdn.example/thumb.png');
    expect(host.querySelector('[data-share-snippet]').value).toContain('https://cdn.example/thumb.png');
  });
  it('keeps the old poster when the designer is closed without a picture', async () => {
    mount(vi.fn(async () => null)); await tick(); await tick();
    host.querySelector('[data-share-design-poster]').click(); await tick(); await tick();
    expect(host.querySelector('[data-share-poster]').value).toBe('');
  });
  it('shows an error when the designer fails to open', async () => {
    mount(vi.fn(async () => { throw new Error('boom'); })); await tick(); await tick();
    host.querySelector('[data-share-design-poster]').click(); await tick(); await tick();
    expect(host.querySelector('[data-share-poster-error]').textContent).toContain('boom');
  });
});
