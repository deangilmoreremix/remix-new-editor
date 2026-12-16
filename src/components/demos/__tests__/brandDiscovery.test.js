import { describe, it, expect, vi } from 'vitest';
import {
  scoreLogoUrl,
  pickBestLogoUrl,
  collectPalette,
  normalizeWebsiteUrl,
  companyFromHostname,
  companyFromTitle,
  pickAccentColor,
  parseBrandPayload,
  pickSitePhotos,
  fetchBrandFromUrl,
} from '../brandDiscovery.js';

const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

describe('normalizeWebsiteUrl', () => {
  it('adds https and accepts bare domains', () => {
    expect(normalizeWebsiteUrl('acme.com')).toBe('https://acme.com/');
    expect(normalizeWebsiteUrl(' https://www.acme.com/pricing ')).toBe('https://www.acme.com/pricing');
  });
  it('rejects junk, other schemes and dotless hosts', () => {
    for (const bad of ['', 'localhost', 'javascript:alert(1)', 'ftp://acme.com', 'a b.com', null]) {
      expect(normalizeWebsiteUrl(bad)).toBeNull();
    }
  });
});

describe('company name', () => {
  it('derives from hostname', () => {
    expect(companyFromHostname('www.acme-tools.co.uk')).toBe('Acme Tools');
  });
  it('prefers the first title segment, ignoring generic titles', () => {
    expect(companyFromTitle('Acme | Best tools in town', 'acme.com')).toBe('Acme');
    expect(companyFromTitle('Home', 'acme-tools.com')).toBe('Acme Tools');
    expect(companyFromTitle('', 'acme.com')).toBe('Acme');
  });
});

describe('pickAccentColor', () => {
  it('handles object, array and string shapes, ignores invalid', () => {
    expect(pickAccentColor({ primary: '#112233', accent: '#AABBCC' })).toBe('#aabbcc');
    expect(pickAccentColor(['red', '#445566'])).toBe('#445566');
    expect(pickAccentColor('url(javascript:x)')).toBe('');
    expect(pickAccentColor(undefined)).toBe('');
  });
});

describe('parseBrandPayload', () => {
  it('keeps only https logos and sanitises the name', () => {
    const out = parseBrandPayload(
      { ok: true, url: 'https://acme.com', title: '<b>Acme</b> | x', logo: 'http://acme.com/l.png', assets: [{ kind: 'logo', url: 'https://acme.com/a.png' }] },
      'https://acme.com',
    );
    expect(out.logo).toBe('https://acme.com/a.png');
    expect(out.company).toBe('b Acme /b');
  });
  it('rejects a non-ok payload', () => {
    expect(() => parseBrandPayload({ ok: false })).toThrow();
  });
});

describe('pickSitePhotos', () => {
  it('keeps distinct https photos, products and brand shots, never logos or other schemes', () => {
    const photos = pickSitePhotos({
      logo: 'https://acme.com/logo.png',
      assets: [
        { kind: 'logo', url: 'https://acme.com/a-logo.png' },
        { kind: 'photo', url: 'https://acme.com/p1.jpg' },
        { kind: 'photo', url: 'https://acme.com/p1.jpg' },
        { kind: 'product', url: 'https://acme.com/p2.jpg' },
        { kind: 'brand', url: 'https://acme.com/logo.png' },
        { kind: 'photo', url: 'http://acme.com/insecure.jpg' },
        { kind: 'photo', url: 'javascript:alert(1)' },
        { kind: 'weird', url: 'https://acme.com/x.jpg' },
        null,
      ],
    });
    expect(photos).toEqual([{ url: 'https://acme.com/p1.jpg', kind: 'photo' }, { url: 'https://acme.com/p2.jpg', kind: 'product' }]);
  });
  it('caps at 12 and skips very long urls', () => {
    const assets = Array.from({ length: 20 }, (_, i) => ({ kind: 'photo', url: `https://acme.com/${i}.jpg` }));
    assets.unshift({ kind: 'photo', url: `https://acme.com/${'a'.repeat(700)}.jpg` });
    expect(pickSitePhotos({ assets })).toHaveLength(12);
    expect(pickSitePhotos({ assets })[0].url).toBe('https://acme.com/0.jpg');
  });
  it('is empty when there are no assets', () => {
    expect(pickSitePhotos({})).toEqual([]);
    expect(pickSitePhotos(null)).toEqual([]);
  });
});

describe('fetchBrandFromUrl', () => {
  it('posts the normalised url and returns parsed brand', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(res(200, { ok: true, url: 'https://acme.com/', title: 'Acme', logo: 'https://acme.com/l.png', brandColors: { primary: '#123456' }, assets: [] }));
    const out = await fetchBrandFromUrl('acme.com', { fetchImpl });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ websiteUrl: 'https://acme.com/' });
    expect(out).toEqual({ company: 'Acme', logo: 'https://acme.com/l.png', accent: '#123456', palette: ['#123456'], photos: [] });
  });
  it('maps 429 and other failures to friendly messages', async () => {
    await expect(fetchBrandFromUrl('acme.com', { fetchImpl: async () => res(429, {}) })).rejects.toThrow(/try again/i);
    await expect(fetchBrandFromUrl('acme.com', { fetchImpl: async () => res(500, {}) })).rejects.toThrow(/could not read/i);
    await expect(fetchBrandFromUrl('nope', { fetchImpl: vi.fn() })).rejects.toThrow(/website like/i);
  });
});

describe('brand enhancements', () => {
  it('prefers a real logo file over a favicon or banner', () => {
    expect(scoreLogoUrl('https://a.com/logo.svg')).toBeGreaterThan(scoreLogoUrl('https://a.com/favicon.png'));
    const best = pickBestLogoUrl({ logo: 'https://a.com/hero-banner.jpg', assets: [{ kind: 'logo', url: 'https://a.com/brand/logo.png' }] });
    expect(best).toBe('https://a.com/brand/logo.png');
  });
  it('collects a de-duplicated palette of valid hex colours', () => {
    expect(collectPalette({ primary: '#112233', secondary: '#112233', accent: '#AABBCC', x: 'red' })).toEqual(['#aabbcc', '#112233']);
  });
});
