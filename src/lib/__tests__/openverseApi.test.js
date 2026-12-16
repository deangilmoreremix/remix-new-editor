import { describe, it, expect, vi } from 'vitest';
import { normalizeOpenverseImage, searchOpenverseImages, OPENVERSE_LICENSE_TYPES } from '../openverseApi.js';

const hit = (o = {}) => ({ id: 'abc', title: 'The plumber', url: 'https://live.staticflickr.com/a.jpg', thumbnail: 'https://api.openverse.org/v1/images/abc/thumb/', creator: 'belgraded.com', creator_url: 'https://www.flickr.com/photos/1', license: 'by', license_version: '2.0', license_url: 'https://creativecommons.org/licenses/by/2.0/', provider: 'flickr', foreign_landing_url: 'https://www.flickr.com/photos/1/2', attribution: '"The plumber" by belgraded.com is licensed under CC BY 2.0.', width: 800, height: 600, tags: [{ name: 'plumber' }], ...o });

describe('Openverse items', () => {
  it('keep the licence, the credit and where the image came from', () => {
    const i = normalizeOpenverseImage(hit());
    expect(i).toMatchObject({ provider: 'openverse', type: 'image', url: 'https://live.staticflickr.com/a.jpg', sourceUrl: 'https://www.flickr.com/photos/1/2', sourceProvider: 'flickr' });
    expect(i.license).toEqual({ code: 'by', version: '2.0', url: 'https://creativecommons.org/licenses/by/2.0/', needsCredit: true });
    expect(i.attribution).toContain('belgraded.com');
  });
  it('knows Creative Commons Zero needs no credit, and refuses an image that is not https', () => {
    expect(normalizeOpenverseImage(hit({ license: 'cc0' })).license.needsCredit).toBe(false);
    expect(normalizeOpenverseImage(hit({ url: 'http://x.test/a.jpg' }))).toBeNull();
    expect(normalizeOpenverseImage(hit({ url: 'javascript:alert(1)' }))).toBeNull();
    expect(normalizeOpenverseImage({})).toBeNull();
  });
});

describe('Openverse search', () => {
  const ok = (body) => vi.fn(async () => ({ ok: true, status: 200, json: async () => body }));
  it('asks only for work that may be used commercially and edited, with a bounded page size', async () => {
    const f = ok({ results: [hit(), { id: 'bad', url: 'http://nope' }], result_count: 2, page_count: 1 });
    const r = await searchOpenverseImages({ query: '  plumber ', page: 2, per_page: 500, fetchImpl: f });
    const url = new URL(f.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://api.openverse.org/v1/images/');
    expect(url.searchParams.get('q')).toBe('plumber');
    expect(url.searchParams.get('license_type')).toBe(OPENVERSE_LICENSE_TYPES.commercialAndEditable);
    expect(url.searchParams.get('license')).toBe('cc0,pdm,by'); // share-alike is left out
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('page_size')).toBe('20');
    expect(r.items).toHaveLength(1); // the unsafe result is dropped
    expect(r.total).toBe(2);
  });
  it('says plainly when Openverse has paused the connection or failed', async () => {
    await expect(searchOpenverseImages({ query: 'a', fetchImpl: vi.fn(async () => ({ ok: false, status: 429 })) })).rejects.toThrow(/paused searches/);
    await expect(searchOpenverseImages({ query: 'a', fetchImpl: vi.fn(async () => ({ ok: false, status: 500 })) })).rejects.toThrow(/500/);
  });
});
