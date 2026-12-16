import { describe, it, expect, vi, beforeEach } from 'vitest';

const px = vi.hoisted(() => ({
  searchPhotos: vi.fn(), searchVideos: vi.fn(), getCuratedPhotos: vi.fn(), getPopularVideos: vi.fn(),
  getFeaturedCollections: vi.fn(), getCollectionMedia: vi.fn(), clearPexelsCache: vi.fn(),
}));
const pb = vi.hoisted(() => ({
  searchPixabayImages: vi.fn(), searchPixabayVideos: vi.fn(), getCuratedPixabayImages: vi.fn(), getPopularPixabayVideos: vi.fn(), clearPixabayCache: vi.fn(),
}));
vi.mock('../../lib/pexelsApi.js', () => px);
vi.mock('../../lib/pixabayApi.js', () => pb);
vi.mock('../../lib/giphyApi.js', () => ({ searchGiphy: vi.fn(), getTrendingGiphy: vi.fn(), clearGiphyCache: vi.fn(), normalizeGiphyItem: vi.fn() }));
vi.mock('../../lib/loading.js', () => ({ showToast: vi.fn() }));

import { openStockMediaBrowser, normalizePexelsPhoto, normalizePexelsVideo } from '../StockMediaBrowser.js';

const photo = { id: 1, width: 4000, height: 3000, alt: 'a', photographer: 'Ann', photographer_url: 'https://www.pexels.com/@ann', url: 'https://www.pexels.com/photo/1/',
  src: { original: 'https://i/o.jpg', large: 'https://i/l.jpg', medium: 'https://i/m.jpg' } };
const video = { id: 2, width: 3840, height: 2160, duration: 9, image: 'https://i/v.jpg', url: 'https://www.pexels.com/video/2/', user: { id: 7, name: 'Bo', url: 'https://www.pexels.com/@bo' },
  video_files: [
    { link: 'https://v/4k.mp4', width: 3840, quality: 'uhd', file_type: 'video/mp4' },
    { link: 'https://v/sd.mp4', width: 640, quality: 'sd', file_type: 'video/mp4' },
    { link: 'https://v/hd.mp4', width: 1920, quality: 'hd', file_type: 'video/mp4' },
  ] };

const flush = (ms = 80) => new Promise(r => setTimeout(r, ms));
const many = (n, base = 0) => Array.from({ length: n }, (_, i) => ({ ...photo, id: base + i, alt: `photo ${base + i}` }));
const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
const names = () => [...document.querySelectorAll('.stock-media-item .item-name')].map(e => e.textContent);

beforeEach(() => {
  document.body.innerHTML = '';
  Object.values(px).forEach(f => f.mockReset());
  Object.values(pb).forEach(f => f.mockReset());
  px.getCuratedPhotos.mockResolvedValue({ photos: [photo], total_results: 1 });
  px.getPopularVideos.mockResolvedValue({ videos: [video], total_results: 1 });
});

describe('normalized Pexels assets keep the fields studios read', () => {
  it('photo: src sizes, photographer, asset_type', () => {
    const a = normalizePexelsPhoto(photo);
    expect(a.src.large).toBe('https://i/l.jpg');
    expect(a).toMatchObject({ photographer: 'Ann', asset_type: 'image', type: 'image', provider: 'pexels' });
  });
  it('video: HD file is video_files[0] and url, 4K is not chosen', () => {
    const a = normalizePexelsVideo(video);
    expect(a.video_files[0].link).toBe('https://v/hd.mp4');
    expect(a.url).toBe('https://v/hd.mp4');
    expect(a.photographer).toBe('Bo');
    expect(video.video_files[0].link).toBe('https://v/4k.mp4'); // input not mutated
  });
});

describe('openStockMediaBrowser', () => {
  it('empty Search tab loads the curated feed instead of calling search with no query', async () => {
    openStockMediaBrowser({ accept: ['image'], providers: ['pexels'], onSelect: vi.fn() });
    await flush(); await flush();
    expect(px.searchPhotos).not.toHaveBeenCalled();
    expect(px.searchVideos).not.toHaveBeenCalled();
    expect(px.getCuratedPhotos).toHaveBeenCalled();
    expect(document.querySelectorAll('.stock-media-item')).toHaveLength(1);
  });

  it('image-only picker never lists videos', async () => {
    openStockMediaBrowser({ accept: ['image'], providers: ['pexels'], onSelect: vi.fn() });
    await flush(); await flush();
    expect(px.getPopularVideos).not.toHaveBeenCalled();
  });

  it('picking a tile hands the asset over once and closes the modal', async () => {
    const onSelect = vi.fn();
    openStockMediaBrowser({ accept: ['image'], providers: ['pexels'], onSelect });
    await flush(); await flush();
    document.querySelector('.stock-media-item').click();
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0].src.large).toBe('https://i/l.jpg');
    expect(document.querySelector('.stock-media-item')).toBeNull();
  });

  it('shows both Pexels and Pixabay switchers and loads Pixabay on click', async () => {
    pb.getCuratedPixabayImages.mockResolvedValue({ hits: [{ id: 9, tags: 't', user: 'u', user_id: 3, previewURL: 'p', webformatURL: 'w', largeImageURL: 'l', pageURL: 'pg' }], totalHits: 1 });
    openStockMediaBrowser({ accept: ['image'], onSelect: vi.fn() });
    await flush(); await flush();
    const btn = document.querySelector('button[data-provider="pixabay"]');
    expect(btn).not.toBeNull();
    btn.click();
    await flush(); await flush();
    expect(pb.searchPixabayVideos).not.toHaveBeenCalled();
    expect(pb.getCuratedPixabayImages).toHaveBeenCalled();
    expect(document.querySelector('.stock-media-item')?.getAttribute('data-provider')).toBe('pixabay');
  });

  describe('search', () => {
    const open = (extra = {}) => openStockMediaBrowser({ accept: ['image'], providers: ['pexels'], onSelect: vi.fn(), ...extra });

    it('fast typing sends one search for the full text, never for partial text', async () => {
      px.searchPhotos.mockResolvedValue({ photos: many(2, 100), total_results: 2 });
      open(); await flush(); await flush();
      const input = document.querySelector('.search-input');
      ['o', 'oc', 'oce', 'ocean'].forEach(v => type(input, v));
      await flush(450);
      expect(px.searchPhotos).toHaveBeenCalledTimes(1);
      expect(px.searchPhotos.mock.calls[0][0].query).toBe('ocean');
      expect(names()).toEqual(['photo 100', 'photo 101']);
    });

    it('Enter searches immediately', async () => {
      px.searchPhotos.mockResolvedValue({ photos: many(1, 7), total_results: 1 });
      open(); await flush(); await flush();
      const input = document.querySelector('.search-input');
      type(input, 'dog');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await flush();
      expect(px.searchPhotos.mock.calls.at(-1)[0].query).toBe('dog');
    });

    it('a slow older search can never overwrite a newer one', async () => {
      let releaseA;
      px.searchPhotos.mockImplementation(({ query }) => query === 'a'
        ? new Promise(res => { releaseA = () => res({ photos: many(1, 1), total_results: 1 }); })
        : Promise.resolve({ photos: many(1, 2), total_results: 1 }));
      open(); await flush(); await flush();
      const input = document.querySelector('.search-input');
      type(input, 'a'); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); await flush();
      type(input, 'b'); input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); await flush();
      releaseA(); await flush();
      expect(names()).toEqual(['photo 2']);
    });

    it('clearing the search box returns to the curated feed', async () => {
      px.searchPhotos.mockResolvedValue({ photos: many(1, 5), total_results: 1 });
      open(); await flush(); await flush();
      const input = document.querySelector('.search-input');
      type(input, 'cat'); await flush(450);
      expect(names()).toEqual(['photo 5']);
      type(input, ''); await flush(450);
      expect(names()).toEqual(['a']); // curated feed again
    });

    it('changing the type filter while loading is not dropped', async () => {
      const both = { accept: ['image', 'video'] };
      let releaseFirst;
      px.getPopularVideos.mockReset(); px.getCuratedPhotos.mockReset();
      px.getCuratedPhotos.mockImplementation(() => new Promise(res => { releaseFirst = () => res({ photos: many(1, 1), total_results: 1 }); }));
      px.getPopularVideos.mockResolvedValue({ videos: [video], total_results: 1 });
      open(both); await flush();
      const select = document.querySelector('.type-filter-select');
      select.value = 'video'; select.dispatchEvent(new Event('change', { bubbles: true }));
      await flush();
      releaseFirst(); await flush();
      expect([...document.querySelectorAll('.stock-media-item')].map(e => e.getAttribute('data-type'))).toEqual(['video']);
    });

    it('scrolling to the bottom appends the next page instead of wiping the grid', async () => {
      px.getCuratedPhotos.mockImplementation(({ page }) => Promise.resolve({ photos: many(20, page * 100), total_results: 40 }));
      open(); await flush(); await flush();
      expect(document.querySelectorAll('.stock-media-item')).toHaveLength(20);
      document.querySelector('.flex-1.overflow-y-auto').dispatchEvent(new Event('scroll'));
      await flush();
      expect(document.querySelectorAll('.stock-media-item')).toHaveLength(40);
      expect(px.getCuratedPhotos.mock.calls.at(-1)[0].page).toBe(2);
      // no third page once everything has been loaded
      document.querySelector('.flex-1.overflow-y-auto').dispatchEvent(new Event('scroll'));
      await flush();
      expect(px.getCuratedPhotos).toHaveBeenCalledTimes(2);
    });

    it('shows an error with Retry, and treats the message as text, not HTML', async () => {
      px.getCuratedPhotos.mockRejectedValueOnce(new Error('<img src=x onerror=alert(1)>'));
      open(); await flush(); await flush();
      expect(document.querySelector('.stock-error-msg').textContent).toBe('<img src=x onerror=alert(1)>');
      expect(document.querySelector('.stock-error-msg img')).toBeNull();
      px.getCuratedPhotos.mockResolvedValue({ photos: many(1, 3), total_results: 1 });
      document.querySelector('.retry-btn').click(); await flush();
      expect(names()).toEqual(['photo 3']);
    });

    it('shows a no-results message for an empty search', async () => {
      px.searchPhotos.mockResolvedValue({ photos: [], total_results: 0 });
      open(); await flush(); await flush();
      type(document.querySelector('.search-input'), 'zzz'); await flush(450);
      expect(document.body.textContent).toContain('No results found');
    });

    it('collections open into their photos, with a way back', async () => {
      px.getFeaturedCollections.mockResolvedValue({ collections: [{ id: 'c1', title: 'August', media_count: 3 }], total_results: 1 });
      px.getCollectionMedia.mockResolvedValue({ media: [{ type: 'Photo', ...photo }, { type: 'Video', ...video }], total_results: 2 });
      open(); await flush(); await flush();
      document.querySelector('button[data-tab="collections"]').click(); await flush();
      const tile = document.querySelector('.stock-media-item');
      expect(tile.getAttribute('data-type')).toBe('collection');
      tile.click(); await flush();
      expect(px.getCollectionMedia.mock.calls[0][0]).toBe('c1');
      expect(px.getCollectionMedia.mock.calls[0][1].type).toBe('photos'); // an image-only picker asks Pexels for photos only
      expect([...document.querySelectorAll('.stock-media-item')].map(e => e.getAttribute('data-type'))).toEqual(['image']); // video not accepted here
      document.querySelector('.collection-back').click(); await flush();
      expect(document.querySelector('.stock-media-item').getAttribute('data-type')).toBe('collection');
    });

    it('a collection tile is never returned as a pick', async () => {
      const onSelect = vi.fn();
      px.getFeaturedCollections.mockResolvedValue({ collections: [{ id: 'c1', title: 'August' }], total_results: 1 });
      px.getCollectionMedia.mockResolvedValue({ media: [], total_results: 0 });
      open({ onSelect }); await flush(); await flush();
      document.querySelector('button[data-tab="collections"]').click(); await flush();
      document.querySelector('.stock-media-item').click(); await flush();
      expect(onSelect).not.toHaveBeenCalled();
    });
  });
});
