// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { pictureFetch } from '../pictureFetch.js';
import { buildImageActions } from '../imageActions.js';

const URL_ = 'https://cdn.example.test/a.jpg';
const blob = new Blob(['x'], { type: 'image/jpeg' });

describe('pictureFetch', () => {
  it('returns the direct answer when the host allows it', async () => {
    const direct = vi.fn(async () => new Response(blob));
    const load = vi.fn();
    expect((await pictureFetch(URL_, undefined, { fetchImpl: direct, load })).ok).toBe(true);
    expect(load).not.toHaveBeenCalled();
  });

  // The service worker answers 503 for a picture host that refuses cross-origin reads.
  it.each([
    ['answers an error', async () => new Response('Asset unavailable offline', { status: 503 })],
    ['cannot be reached', async () => { throw new TypeError('Failed to fetch'); }],
  ])('reads the picture through the loader when the direct request %s', async (_n, direct) => {
    const load = vi.fn(async () => blob);
    const res = await pictureFetch(URL_, undefined, { fetchImpl: direct, load });
    expect(res.ok).toBe(true);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(load).toHaveBeenCalledWith(URL_, expect.anything());
  });

  it('keeps the original answer when the loader fails too', async () => {
    const res = await pictureFetch(URL_, undefined, { fetchImpl: async () => new Response('', { status: 404 }), load: async () => { throw new Error('no'); } });
    expect(res.status).toBe(404);
  });
});

describe('viewer buttons on a picture host that refuses reads', () => {
  it('Download image saves the file read through the loader', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(window.HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { element } = buildImageActions({ item: { title: 'T' }, getUrl: () => URL_, deps: { loadBlob: async () => blob } });
    [...element.querySelectorAll('button')].find((b) => /download/i.test(b.textContent)).click();
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    vi.unstubAllGlobals();
  });
});
