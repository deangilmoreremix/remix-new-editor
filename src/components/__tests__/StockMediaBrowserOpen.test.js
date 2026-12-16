import { describe, it, expect, vi, beforeEach } from 'vitest';

const px = vi.hoisted(() => ({ searchPhotos: vi.fn(), searchVideos: vi.fn(), getCuratedPhotos: vi.fn(), getPopularVideos: vi.fn(), getFeaturedCollections: vi.fn(), getCollectionMedia: vi.fn(), clearPexelsCache: vi.fn() }));
const pb = vi.hoisted(() => ({ searchPixabayImages: vi.fn(), searchPixabayVideos: vi.fn(), getCuratedPixabayImages: vi.fn(), getPopularPixabayVideos: vi.fn(), clearPixabayCache: vi.fn() }));
const om = vi.hoisted(() => ({ searchOpenverseImages: vi.fn(), searchWikimediaImages: vi.fn() }));
vi.mock('../../lib/pexelsApi.js', () => px);
vi.mock('../../lib/pixabayApi.js', () => pb);
vi.mock('../../lib/giphyApi.js', () => ({ searchGiphy: vi.fn(), getTrendingGiphy: vi.fn(), clearGiphyCache: vi.fn(), normalizeGiphyItem: vi.fn() }));
vi.mock('../../lib/loading.js', () => ({ showToast: vi.fn() }));
vi.mock('../../lib/openMediaApi.js', async (orig) => ({ ...(await orig()), ...om }));

import { openStockMediaBrowser } from '../StockMediaBrowser.js';

const hit = (id, o = {}) => ({ id: `openverse-${id}`, name: `Harbour ${id}`, src: `https://cdn.test/${id}.jpg`, thumbnail: `https://cdn.test/${id}-t.jpg`, user: 'Ann', pageURL: 'https://flickr.test/h',
  license: { code: 'by', label: 'CC BY 2.0', url: 'https://creativecommons.org/licenses/by/2.0/', attributionRequired: true }, attribution: 'credit line', ...o });
const flush = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };

beforeEach(() => {
  document.body.innerHTML = '';
  [px, pb, om].forEach((o) => Object.values(o).forEach((f) => f.mockReset()));
  px.getCuratedPhotos.mockResolvedValue({ photos: [], total_results: 0 });
  pb.getCuratedPixabayImages.mockResolvedValue({ hits: [], totalHits: 0 });
});

describe('Openverse and Wikimedia Commons in the stock browser', () => {
  it('are offered for photos but not for video-only pickers', () => {
    openStockMediaBrowser({ accept: ['image'], onSelect: vi.fn() });
    expect(document.querySelector('button[data-provider="openverse"]')).not.toBeNull();
    expect(document.querySelector('button[data-provider="wikimedia"]')).not.toBeNull();
    document.body.innerHTML = '';
    openStockMediaBrowser({ accept: ['video'], onSelect: vi.fn() });
    expect(document.querySelector('button[data-provider="openverse"]')).toBeNull();
  });

  it('wait for a search word instead of showing a blank grid', async () => {
    openStockMediaBrowser({ accept: ['image'], providers: ['openverse'], onSelect: vi.fn() });
    await flush(); await flush();
    expect(om.searchOpenverseImages).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Type what you are looking for to search Openverse');
  });

  it('search, show the licence and credit need, and hand the credit over on pick', async () => {
    om.searchOpenverseImages.mockResolvedValue({ ok: true, results: [hit(1), hit(2)], page: 1, pageCount: 3 });
    const onSelect = vi.fn();
    openStockMediaBrowser({ accept: ['image'], providers: ['openverse'], onSelect });
    await flush(); await flush();
    const input = document.querySelector('.search-input');
    type(input, 'harbour');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flush(); await flush();
    expect(om.searchOpenverseImages.mock.calls[0][0]).toMatchObject({ query: 'harbour', page: 1 });
    const metas = [...document.querySelectorAll('.stock-media-item .item-meta')].map((e) => e.textContent);
    expect(metas).toEqual(['openverse · image · CC BY 2.0 · credit needed', 'openverse · image · CC BY 2.0 · credit needed']);
    document.querySelector('.stock-media-item').click();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toMatchObject({ provider: 'openverse', attribution: 'credit line', metadata: { licenseLabel: 'CC BY 2.0', attributionRequired: true } });
  });

  it('show a rate limit message, not an empty result', async () => {
    om.searchWikimediaImages.mockRejectedValue(Object.assign(new Error('Wikimedia Commons is limiting free searches right now. Try again in a minute, or use another source.'), { status: 429 }));
    openStockMediaBrowser({ accept: ['image'], providers: ['wikimedia'], onSelect: vi.fn() });
    await flush(); await flush();
    const input = document.querySelector('.search-input');
    type(input, 'old town'); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flush(); await flush();
    expect(document.body.textContent).toContain('limiting free searches');
  });
});
