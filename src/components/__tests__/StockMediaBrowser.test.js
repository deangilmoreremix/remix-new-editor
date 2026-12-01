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

const flush = () => new Promise(r => setTimeout(r, 80));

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
});
