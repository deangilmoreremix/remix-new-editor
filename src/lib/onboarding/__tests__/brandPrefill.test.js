// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { prefillBrandFromWebsite, stageBrandPrefill, runStagedBrandPrefill } from '../brandPrefill.js';

// The real /api/demo/discover answer: assets carry `url` and a kind, colors can include a whole palette.
const data = {
  ok: true, url: 'https://acme.com/', title: '  Acme   Inc | Rockets  ', description: 'We make rockets for small teams everywhere',
  logo: 'https://acme.com/logo.png',
  brandColors: { primary: '#e63946', accent: '#1d3557', palette: ['#e63946', '#1d3557', '#2a9d8f', '#f4a261'] },
  assets: [{ kind: 'logo', url: 'https://acme.com/logo.png', source: 'meta' }, { kind: 'photo', url: 'https://acme.com/a.jpg', source: 'img' },
    { kind: 'product', url: 'https://acme.com/b.jpg', source: 'img' }, { kind: 'photo', url: 'javascript:alert(1)', source: 'img' }],
};
const res = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const deps = (over = {}) => ({ fetchImpl: vi.fn(async () => res(data)), kits: () => [], save: vi.fn((k) => ({ ...k, id: 'kit_1' })), enrich: vi.fn(async (k) => ({ ...k, fonts: ['Inter'] })), put: vi.fn((k) => k), ...over });

describe('prefillBrandFromWebsite (builds a Brand Kit)', () => {
  it('discovers the site, names the kit after the typed company, keeps the palette and images, then deep-scans', async () => {
    const d = deps();
    const r = await prefillBrandFromWebsite('www.acme.com', { ...d, company: 'Acme Rockets' });
    expect(d.fetchImpl).toHaveBeenCalledWith('/api/demo/discover', expect.objectContaining({ method: 'POST', body: JSON.stringify({ websiteUrl: 'https://acme.com' }) }));
    const kit = d.save.mock.calls[0][0];
    expect(kit).toMatchObject({ brandName: 'Acme Rockets', logoUrl: 'https://acme.com/logo.png', source: 'find-my-brand' });
    expect(kit.primaryColors).toEqual(['#e63946', '#1d3557']);
    expect(kit.secondaryColors).toEqual(['#2a9d8f', '#f4a261']);
    expect(kit.siteImages).toEqual(expect.arrayContaining(['https://acme.com/a.jpg', 'https://acme.com/b.jpg']));
    expect(kit.siteImages.some((u) => u.startsWith('javascript:'))).toBe(false);
    expect(kit.peopleImages).toEqual([]); // a generic photo is not filed under "people"
    expect(d.enrich).toHaveBeenCalledTimes(1);
    expect(r.fonts).toEqual(['Inter']);
  });
  it('uses the page title when no company was typed', async () => {
    const d = deps();
    await prefillBrandFromWebsite('acme.com', d);
    expect(d.save.mock.calls[0][0].brandName).toBe('Acme Inc');
  });
  it('keeps the saved kit when the deep scan fails', async () => {
    const d = deps({ enrich: vi.fn(async () => { throw new Error('busy'); }) });
    const r = await prefillBrandFromWebsite('acme.com', d);
    expect(r.id).toBe('kit_1');
  });
  it('does nothing without a usable website or when a kit for that site exists, and never calls the server then', async () => {
    const d = deps();
    expect(await prefillBrandFromWebsite('', d)).toBeNull();
    expect(await prefillBrandFromWebsite('not a site', d)).toBeNull();
    expect(await prefillBrandFromWebsite('acme.com', { ...d, kits: () => [{ id: 'k', url: 'https://www.acme.com' }] })).toBeNull();
    expect(d.fetchImpl).not.toHaveBeenCalled(); expect(d.save).not.toHaveBeenCalled();
  });
  it('swallows 429/503, network errors and a kit created while waiting', async () => {
    for (const status of [429, 503]) { const d = deps({ fetchImpl: vi.fn(async () => res({}, status)) }); expect(await prefillBrandFromWebsite('acme.com', d)).toBeNull(); expect(d.save).not.toHaveBeenCalled(); }
    const off = deps({ fetchImpl: vi.fn(async () => { throw new Error('offline'); }) });
    expect(await prefillBrandFromWebsite('acme.com', off)).toBeNull();
    let n = 0; const late = deps({ kits: () => (n++ ? [{ id: 'new', url: 'https://acme.com' }] : []) });
    expect(await prefillBrandFromWebsite('acme.com', late)).toBeNull();
    expect(late.save).not.toHaveBeenCalled();
  });
});

describe('staged hand-off', () => {
  it('runs once after the reload with the company, and ignores old or missing notes', async () => {
    const st = mem(); const d = deps();
    expect(stageBrandPrefill('nope', 'x', st)).toBe(false);
    expect(stageBrandPrefill('acme.com', 'Acme Rockets', st)).toBe(true);
    expect((await runStagedBrandPrefill(d, st)).id).toBe('kit_1');
    expect(d.save.mock.calls[0][0].brandName).toBe('Acme Rockets');
    expect(await runStagedBrandPrefill(d, st)).toBeNull(); // the note is used up
    st.setItem('smartvideo-brand-prefill', JSON.stringify({ website: 'acme.com', at: Date.now() - 2 * 60 * 60 * 1000 }));
    expect(await runStagedBrandPrefill(d, st)).toBeNull(); // too old
    expect(await runStagedBrandPrefill(d, mem())).toBeNull(); // nothing staged
  });
});
