import { describe, it, expect, vi } from 'vitest';
import { normalizeCommonsImage, searchCommonsImages, classifyCommonsLicense, stripHtml, WIKIMEDIA_USER_AGENT } from '../wikimediaCommonsApi.js';

const v = (value) => ({ value });
/** A Commons page in the Action API's formatversion=2 shape; `meta` overrides extmetadata fields. */
const page = (meta = {}, o = {}) => ({
  pageid: 101, index: 1, title: 'File:Plumber_at_work.jpg',
  imageinfo: [{
    url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Plumber_at_work.jpg', thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Plumber_at_work.jpg/480px-Plumber_at_work.jpg',
    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Plumber_at_work.jpg', width: 4000, height: 3000, mime: 'image/jpeg',
    extmetadata: {
      LicenseShortName: v('CC BY 4.0'), LicenseUrl: v('https://creativecommons.org/licenses/by/4.0'), UsageTerms: v('Creative Commons Attribution 4.0'),
      Artist: v('<a href="//commons.wikimedia.org/wiki/User:Jo">Jo <b>Plum</b></a>'), Credit: v('Own work'), ...meta,
    },
    ...o,
  }],
});
const ok = (body) => vi.fn(async () => ({ ok: true, status: 200, json: async () => body }));

describe('Commons licence gate', () => {
  it('accepts public domain, CC0 and CC BY with an explicit version', () => {
    expect(classifyCommonsLicense('Public domain')).toMatchObject({ code: 'pd', needsCredit: false });
    expect(classifyCommonsLicense('CC0')).toMatchObject({ code: 'cc0', needsCredit: false });
    expect(classifyCommonsLicense('CC BY 4.0')).toEqual({ code: 'by', version: '4.0', needsCredit: true });
    expect(classifyCommonsLicense('CC BY 2.0')).toMatchObject({ code: 'by', version: '2.0' });
  });
  it('rejects share-alike, non-commercial, no-derivatives, fair use and versionless or unknown licences', () => {
    for (const n of ['CC BY-SA 4.0', 'CC BY-NC 2.0', 'CC BY-ND 3.0', 'CC BY-NC-SA 4.0', 'Fair use', 'GFDL', 'CC BY', 'Free Art License', '', undefined]) {
      expect(classifyCommonsLicense(n), String(n)).toBeNull();
    }
  });
  it('rejects a CC BY name whose usage terms say otherwise', () => {
    expect(classifyCommonsLicense('CC BY 4.0', 'Creative Commons Attribution-NonCommercial 4.0')).toBeNull();
  });
});

describe('Commons items', () => {
  it('keep the licence, author, credit text, file page and source', () => {
    const i = normalizeCommonsImage(page());
    expect(i).toMatchObject({ provider: 'wikimedia', type: 'image', sourceUrl: 'https://commons.wikimedia.org/wiki/File:Plumber_at_work.jpg', sourceProvider: 'Wikimedia Commons', photographer: 'Jo Plum', creditText: 'Own work' });
    expect(i.license).toMatchObject({ code: 'by', version: '4.0', url: 'https://creativecommons.org/licenses/by/4.0', needsCredit: true });
    expect(i.attribution).toBe('"Plumber at work" by Jo Plum (Own work), CC BY 4.0, via Wikimedia Commons');
    expect(i.thumbnail).toContain('/thumb/');
  });
  it('drops SA, NC, ND, fair use and non-free files', () => {
    for (const n of ['CC BY-SA 4.0', 'CC BY-NC 4.0', 'CC BY-ND 4.0', 'Fair use']) expect(normalizeCommonsImage(page({ LicenseShortName: v(n) })), n).toBeNull();
    expect(normalizeCommonsImage(page({ NonFree: v('true') }))).toBeNull();
  });
  it('drops items with missing or unclear licence metadata', () => {
    expect(normalizeCommonsImage(page({ LicenseShortName: undefined }))).toBeNull();
    expect(normalizeCommonsImage(page({ LicenseUrl: undefined }))).toBeNull(); // CC BY needs a licence link
    expect(normalizeCommonsImage(page({ Artist: undefined }))).toBeNull(); // CC BY needs an author to credit
    expect(normalizeCommonsImage(page({ Artist: v('<b></b>') }))).toBeNull();
    expect(normalizeCommonsImage(page({ UsageTerms: undefined, Credit: undefined }))).toBeNull();
    expect(normalizeCommonsImage({ pageid: 1, title: 'File:x.jpg', imageinfo: [{ url: 'https://x.test/x.jpg', mime: 'image/jpeg' }] })).toBeNull();
  });
  it('accepts public domain without an author', () => {
    const i = normalizeCommonsImage(page({ LicenseShortName: v('Public domain'), LicenseUrl: undefined, Artist: undefined }));
    expect(i.license).toMatchObject({ code: 'pd', needsCredit: false });
    expect(i.attribution).toBe('Plumber at work, Public domain, via Wikimedia Commons');
  });
  it('strips HTML from the author and credit as plain text', () => {
    const i = normalizeCommonsImage(page({ Artist: v('<script>alert(1)</script><a href="javascript:x()">Ann &amp; <i>Bo</i></a><img src=x onerror=alert(1)>'), Credit: v('<<b>script>alert(2)</b>Own &lt;work&gt; &#60;b&#62;') }));
    expect(i.photographer).toBe('Ann & Bo');
    for (const t of [i.photographer, i.creditText, i.attribution]) expect(t).not.toMatch(/[<>]|onerror|script/i);
    expect(stripHtml('a<br/>b&nbsp;c&#x41;')).toBe('a b cA');
  });
  it('only keeps https URLs and real image types', () => {
    expect(normalizeCommonsImage(page({}, { url: 'http://upload.wikimedia.org/a.jpg' }))).toBeNull();
    expect(normalizeCommonsImage(page({}, { url: 'javascript:alert(1)' }))).toBeNull();
    expect(normalizeCommonsImage(page({}, { descriptionurl: 'http://commons.wikimedia.org/wiki/File:a.jpg' }))).toBeNull();
    expect(normalizeCommonsImage(page({}, { mime: 'application/pdf' }))).toBeNull();
    expect(normalizeCommonsImage(page({}, { thumburl: 'http://x.test/t.jpg' })).thumbnail).toBe('https://upload.wikimedia.org/wikipedia/commons/a/ab/Plumber_at_work.jpg');
    expect(normalizeCommonsImage(page({ LicenseUrl: v('http://creativecommons.org/licenses/by/4.0') }))).toBeNull();
  });
});

describe('Commons search', () => {
  it('asks the Action API for a bounded page, with CORS and an identifying header, and filters by licence', async () => {
    const f = ok({ query: { pages: [page({ LicenseShortName: v('CC BY-SA 4.0') }, {}), { ...page(), pageid: 102, index: 2 }], searchinfo: { totalhits: 57 } }, continue: { gsroffset: 20 } });
    const r = await searchCommonsImages({ query: '  plumber ', page: 1, per_page: 500, fetchImpl: f });
    const [u, init] = f.mock.calls[0];
    const url = new URL(u);
    expect(url.origin + url.pathname).toBe('https://commons.wikimedia.org/w/api.php');
    expect(url.searchParams.get('generator')).toBe('search');
    expect(url.searchParams.get('gsrnamespace')).toBe('6');
    expect(url.searchParams.get('gsrlimit')).toBe('20');
    expect(url.searchParams.get('origin')).toBe('*');
    expect(url.searchParams.get('iiprop')).toBe('url|size|mime|extmetadata');
    expect(url.searchParams.get('iiurlwidth')).toBeTruthy();
    expect(url.searchParams.get('gsrsearch')).toContain('plumber');
    expect(init.headers['Api-User-Agent']).toBe(WIKIMEDIA_USER_AGENT);
    expect(r.items.map((i) => i.id)).toEqual(['commons-img-102']);
    expect(r).toMatchObject({ total: 57, hasMore: true, skipped: 1 });
  });
  it('pages with an offset and reports the last page', async () => {
    const f = ok({ query: { pages: [page()] } });
    const r = await searchCommonsImages({ query: 'plumber', page: 3, per_page: 10, fetchImpl: f });
    const url = new URL(f.mock.calls[0][0]);
    expect(url.searchParams.get('gsroffset')).toBe('20');
    expect(url.searchParams.get('gsrlimit')).toBe('10');
    expect(r.hasMore).toBe(false);
  });
  it('does not call out for an empty query', async () => {
    const f = ok({});
    expect(await searchCommonsImages({ query: '  ', fetchImpl: f })).toMatchObject({ items: [], hasMore: false });
    expect(f).not.toHaveBeenCalled();
  });
  it('says plainly when Wikimedia limits the connection or fails', async () => {
    await expect(searchCommonsImages({ query: 'a', fetchImpl: vi.fn(async () => ({ ok: false, status: 429 })) })).rejects.toThrow(/paused searches/);
    await expect(searchCommonsImages({ query: 'a', fetchImpl: vi.fn(async () => ({ ok: false, status: 500 })) })).rejects.toThrow(/500/);
    await expect(searchCommonsImages({ query: 'a', fetchImpl: vi.fn(async () => { throw new TypeError('x'); }) })).rejects.toThrow(/could not be reached/);
    await expect(searchCommonsImages({ query: 'a', fetchImpl: ok({ error: { code: 'ratelimited' } }) })).rejects.toThrow(/ratelimited/);
  });
  it('passes the abort signal through and lets an abort propagate', async () => {
    const ac = new AbortController();
    const f = vi.fn(async () => { const e = new Error('aborted'); e.name = 'AbortError'; throw e; });
    await expect(searchCommonsImages({ query: 'a', signal: ac.signal, fetchImpl: f })).rejects.toThrow('aborted');
    expect(f.mock.calls[0][1].signal).toBe(ac.signal);
  });
});
