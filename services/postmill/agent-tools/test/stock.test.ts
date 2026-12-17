import { describe, expect, it } from 'vitest';
import { normalizeOpenverse, normalizePexels, normalizePixabay } from '../normalize';
import { ctx, makeDeps, tools } from './helpers';
import { hostOpenverse, openverseAudioFixture, openverseImagesFixture } from './hostModules';

const call = (deps: any, name: string, args: unknown) => tools(deps)[name].execute(args, ctx());

describe('Openverse', () => {
  it('calls the existing /api/openverse/picker proxy with commercial-only licences and bounded paging', async () => {
    const deps = makeDeps();
    deps.http.request.mockResolvedValue({ status: 200, body: { results: [], page_count: 3 } });
    const out = await call(deps, 'smartvideoOpenverseSearch', { kind: 'audio', query: ' rain ', page: 2 });
    expect(deps.smartvideoFor).toHaveBeenCalledWith({ orgId: 'org_1', userId: 'user_1' });
    expect(deps.http.request).toHaveBeenCalledWith({ method: 'GET', path: '/api/openverse/picker/audio/search', query: { q: 'rain', page: 2, page_size: 20, license_type: 'commercial' } });
    expect(out).toMatchObject({ status: 'ok', items: [], hasMore: true, page: 2 });
  });
  it('can be narrowed to licences that allow editing', async () => {
    const deps = makeDeps();
    await call(deps, 'smartvideoOpenverseSearch', { kind: 'images', query: 'x', allowModification: true });
    expect(deps.http.request.mock.calls[0][0].query.license_type).toBe('commercial,modification');
  });
  it('reports rate limiting, missing configuration and failures as errors, never as empty success', async () => {
    const deps = makeDeps();
    deps.http.request.mockResolvedValueOnce({ status: 429, body: null, headers: { 'retry-after': '42' } });
    expect(await call(deps, 'smartvideoOpenverseSearch', { kind: 'images', query: 'x' })).toMatchObject({ status: 'error', code: 'rate_limited', message: expect.stringContaining('42') });
    deps.http.request.mockResolvedValueOnce({ status: 503, body: null });
    expect(await call(deps, 'smartvideoPexelsSearch', { kind: 'photos', query: 'x' })).toMatchObject({ status: 'error', code: 'not_configured' });
    deps.http.request.mockResolvedValueOnce({ status: 500, body: null });
    expect(await call(deps, 'smartvideoPixabaySearch', { kind: 'images', query: 'x' })).toMatchObject({ status: 'error', code: 'service_error' });
  });
  it('drops results whose file is not a public https URL', () => {
    const body = { results: [
      { id: 'a', url: 'http://cdn.example.org/a.jpg', license: 'by' },
      { id: 'b', url: 'https://10.0.0.1/b.jpg', license: 'by' },
      { id: 'c', url: 'https://cdn.example.org/c.jpg', thumbnail: 'https://127.0.0.1/t.jpg', license: 'by', creator_url: 'javascript:alert(1)' },
    ] };
    const items = normalizeOpenverse('images', body);
    expect(items.map((i) => i.id)).toEqual(['c']);
    expect(items[0].creditUrl).toBeUndefined();
    expect(items[0].thumb).toBe('https://cdn.example.org/c.jpg');
  });
  it('keeps the licence conditions: non-commercial and no-derivatives are flagged, public domain needs no credit', () => {
    const [nc, nd, pd] = normalizeOpenverse('images', { results: [
      { id: 'a', url: 'https://x.example.org/a', license: 'by-nc-sa' }, { id: 'b', url: 'https://x.example.org/b', license: 'by-nd' }, { id: 'c', url: 'https://x.example.org/c', license: 'cc0' },
    ] });
    expect(nc).toMatchObject({ commercialOk: false, derivativesOk: true, attributionRequired: true });
    expect(nd).toMatchObject({ commercialOk: true, derivativesOk: false });
    expect(pd).toMatchObject({ attributionRequired: false });
  });
  it('caps what it returns', async () => {
    const deps = makeDeps();
    const results = Array.from({ length: 30 }, (_, i) => ({ id: `id${i}`, url: `https://cdn.example.org/${i}.jpg`, license: 'by' }));
    deps.http.request.mockResolvedValue({ status: 200, body: { results } });
    expect((await call(deps, 'smartvideoOpenverseSearch', { kind: 'images', query: 'x' })).items).toHaveLength(20);
  });

  const parity = hostOpenverse && openverseImagesFixture ? describe : describe.skip;
  parity('parity with the host openverseMedia.ts on its real fixtures', () => {
    const strip = (items: any[]) => items.map((i) => ({ id: i.id, src: i.src, name: i.name, credit: i.credit, license: i.license, commercialOk: i.commercialOk, derivativesOk: i.derivativesOk, attributionRequired: i.attributionRequired, attribution: i.attribution, ...(i.duration !== undefined ? { duration: i.duration } : {}), ...(i.width !== undefined ? { width: i.width } : {}) }));
    it('images', () => expect(strip(normalizeOpenverse('images', openverseImagesFixture))).toEqual(strip(hostOpenverse!.normalizeOpenverseResults('images', openverseImagesFixture))));
    it('audio', () => expect(strip(normalizeOpenverse('audio', openverseAudioFixture))).toEqual(strip(hostOpenverse!.normalizeOpenverseResults('audio', openverseAudioFixture))));
  });
});

describe('Pexels', () => {
  it('calls the existing /api/pexels proxy and normalizes photos with credit', async () => {
    const deps = makeDeps();
    deps.http.request.mockResolvedValue({ status: 200, body: { next_page: 'https://api.pexels.com/v1/search?page=2', photos: [
      { id: 7, url: 'https://www.pexels.com/photo/7/', width: 4000, height: 3000, photographer: 'Pat', photographer_url: 'https://www.pexels.com/@pat', alt: 'A cup', src: { original: 'https://images.pexels.com/o.jpg', large2x: 'https://images.pexels.com/l2.jpg', medium: 'https://images.pexels.com/m.jpg' } },
    ] } });
    const out = await call(deps, 'smartvideoPexelsSearch', { kind: 'photos', query: 'cup', orientation: 'landscape' });
    expect(deps.http.request).toHaveBeenCalledWith({ method: 'GET', path: '/api/pexels/photos/search', query: { query: 'cup', page: 1, per_page: 20, orientation: 'landscape' } });
    expect(out.hasMore).toBe(true);
    expect(out.items[0]).toMatchObject({ id: '7', source: 'pexels', kind: 'image', src: 'https://images.pexels.com/l2.jpg', credit: 'Pat', commercialOk: true, license: 'Pexels License', attribution: 'Photo by Pat on Pexels' });
  });
  it('picks an mp4 up to 1080p wide for videos and skips unsafe files', () => {
    const items = normalizePexels('videos', { videos: [{ id: 1, url: 'https://www.pexels.com/video/1/', image: 'https://images.pexels.com/p.jpg', duration: 12, user: { name: 'Vi', url: 'https://www.pexels.com/@vi' },
      video_files: [{ link: 'https://v.pexels.com/uhd.mp4', file_type: 'video/mp4', width: 3840, height: 2160 }, { link: 'https://v.pexels.com/hd.mp4', file_type: 'video/mp4', width: 1920, height: 1080 }, { link: 'http://v.pexels.com/insecure.mp4', file_type: 'video/mp4', width: 1280 }, { link: 'https://v.pexels.com/x.webm', file_type: 'video/webm', width: 1280 }] },
      { id: 2, video_files: [{ link: 'https://192.168.1.1/a.mp4', file_type: 'video/mp4', width: 640 }] }] });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ src: 'https://v.pexels.com/hd.mp4', duration: 12, width: 1920 });
  });
});

describe('Pixabay', () => {
  it('calls the existing /api/pixabay proxy and normalizes images, noting the no-hotlinking rule', async () => {
    const deps = makeDeps();
    deps.http.request.mockResolvedValue({ status: 200, body: { totalHits: 100, hits: [{ id: 9, pageURL: 'https://pixabay.com/photos/x-9/', tags: 'coffee, cup', previewURL: 'https://cdn.pixabay.com/p.jpg', webformatURL: 'https://pixabay.com/get/w.jpg', largeImageURL: 'https://pixabay.com/get/l.jpg', imageWidth: 5000, imageHeight: 3000, user: 'Pia' }] } });
    const out = await call(deps, 'smartvideoPixabaySearch', { kind: 'images', query: 'coffee' });
    expect(deps.http.request).toHaveBeenCalledWith({ method: 'GET', path: '/api/pixabay/images/search', query: { query: 'coffee', page: 1, per_page: 20, orientation: undefined } });
    expect(out.hasMore).toBe(true);
    expect(out.items[0]).toMatchObject({ source: 'pixabay', src: 'https://pixabay.com/get/l.jpg', credit: 'Pia', width: 5000, commercialOk: true });
    expect(out.items[0].note).toMatch(/hotlinking/);
  });
  it('picks the largest available video size', () => {
    const items = normalizePixabay('videos', { hits: [{ id: 3, tags: 'sea', duration: 9, user: 'Vic', pageURL: 'https://pixabay.com/videos/3/', videos: { large: { url: '' }, medium: { url: 'https://cdn.pixabay.com/m.mp4', width: 1280, height: 720, thumbnail: 'https://cdn.pixabay.com/t.jpg' }, tiny: { url: 'https://cdn.pixabay.com/t.mp4' } } }] });
    expect(items[0]).toMatchObject({ src: 'https://cdn.pixabay.com/m.mp4', duration: 9, thumb: 'https://cdn.pixabay.com/t.jpg' });
  });
});
