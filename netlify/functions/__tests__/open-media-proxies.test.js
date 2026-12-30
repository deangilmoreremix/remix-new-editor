import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { parseLicense, licenseTerms, usableCommercially, attributionText, stripHtml } from '../_shared/mediaLicense.js';
import { handler as openverse, normalizeOpenverse, openverseUrl } from '../openverse.js';
import { handler as wikimedia, normalizeCommons, normalizeCommonsAudio } from '../wikimedia.js';

const ev = (path, query = {}) => ({ httpMethod: 'GET', path, queryStringParameters: query, headers: {} });
const ok = (body) => ({ ok: true, json: async () => body, text: async () => JSON.stringify(body) });

describe('licences', () => {
  it('reads the common spellings', () => {
    expect(parseLicense('by-sa', '4.0')).toEqual({ code: 'by-sa', version: '4.0' });
    expect(parseLicense('CC BY-NC-ND 2.0').code).toBe('by-nc-nd');
    expect(parseLicense('CC0 1.0 Universal').code).toBe('cc0');
    expect(parseLicense('Public domain').code).toBe('pdm');
    expect(parseLicense('All rights reserved').code).toBe('');
  });
  it('allows commercial, editable use only for PD, CC0, BY and BY-SA', () => {
    for (const l of ['cc0', 'pdm', 'by', 'by-sa']) expect(usableCommercially(licenseTerms(l))).toBe(true);
    for (const l of ['by-nc', 'by-nd', 'by-nc-sa', 'by-nc-nd', '', 'proprietary']) expect(usableCommercially(licenseTerms(l))).toBe(false);
    expect(licenseTerms('by-sa').shareAlike).toBe(true);
    expect(licenseTerms('by').attributionRequired).toBe(true);
    expect(licenseTerms('cc0').attributionRequired).toBe(false);
  });
  it('builds a credit line and strips markup', () => {
    expect(attributionText({ title: 'Cat', creator: 'Sam', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', provider: 'Openverse' })).toBe('Cat by Sam, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), via Openverse');
    expect(stripHtml('<a href="x">Sam &amp; Co</a>')).toBe('Sam & Co');
  });
});

describe('Openverse', () => {
  let fetchMock;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => vi.unstubAllGlobals());
  const hit = (o = {}) => ({ id: 'a1', title: 'Harbour', creator: 'Ann', url: 'https://cdn.example/h.jpg', thumbnail: 'https://cdn.example/h-t.jpg', foreign_landing_url: 'https://flickr.example/h', license: 'by', license_version: '2.0', license_url: 'https://creativecommons.org/licenses/by/2.0/', width: 800, height: 600, source: 'flickr', ...o });

  it('keeps commercial-use files with their credit and drops the rest', () => {
    const a = normalizeOpenverse(hit(), 'image');
    expect(a).toMatchObject({ id: 'openverse-a1', source: 'openverse', license: { code: 'by', label: 'CC BY 2.0', attributionRequired: true }, pageURL: 'https://flickr.example/h' });
    expect(a.attribution).toContain('Harbour by Ann, CC BY 2.0');
    expect(normalizeOpenverse(hit({ license: 'by-nc' }), 'image')).toBeNull();
    expect(normalizeOpenverse(hit({ license: 'by-nd' }), 'image')).toBeNull();
    expect(normalizeOpenverse(hit({ mature: true }), 'image')).toBeNull();
    expect(normalizeOpenverse(hit({ url: 'http://insecure.example/x.jpg' }), 'image')).toBeNull();
  });
  it('asks Openverse for commercial, modifiable, non-mature results and reports what it hid', async () => {
    fetchMock.mockResolvedValue(ok({ result_count: 2, page_count: 1, results: [hit(), hit({ id: 'b2', license: 'by-nc' })] }));
    const res = await openverse(ev('/api/openverse/images/search', { query: 'harbour', orientation: 'landscape' }));
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.results).toHaveLength(1);
    expect(body.hiddenByLicense).toBe(1);
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://api.openverse.org/v1/images/');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ q: 'harbour', license_type: 'commercial,modification', mature: 'false', aspect_ratio: 'wide', page_size: '20' });
    expect(openverseUrl('/v1/audio/', { q: 'rain', x: '' })).toBe('https://api.openverse.org/v1/audio/?q=rain');
  });
  it('passes a rate limit on instead of hiding it, and needs a query', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429, text: async () => 'slow down' });
    expect((await openverse(ev('/api/openverse/images/search', { query: 'x' }))).statusCode).toBe(429);
    expect((await openverse(ev('/api/openverse/images/search', {}))).statusCode).toBe(400);
  });
});

describe('Wikimedia Commons', () => {
  const page = (o = {}, meta = {}) => ({ pageid: 7, index: 1, title: 'File:Old_town_square.jpg', imageinfo: [{ url: 'https://upload.wikimedia.org/a.jpg', thumburl: 'https://upload.wikimedia.org/a-640.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Old_town_square.jpg', mime: 'image/jpeg', width: 4000, height: 3000, extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0' }, Artist: { value: '<a href="//x">Jo Smith</a>' }, ...meta } }], ...o });
  let fetchMock;
  beforeEach(() => { fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock); });
  afterEach(() => vi.unstubAllGlobals());

  it('turns a page into a stock item with a credit line', () => {
    const a = normalizeCommons(page());
    expect(a).toMatchObject({ id: 'wikimedia-7', name: 'Old town square', user: 'Jo Smith', license: { code: 'by-sa', shareAlike: true, attributionRequired: true } });
    expect(a.attribution).toBe('Old town square by Jo Smith, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0), via Wikimedia Commons');
  });
  it('drops NC/ND, non-free, unknown-licence and non-image files', () => {
    expect(normalizeCommons(page({}, { LicenseShortName: { value: 'CC BY-NC 4.0' } }))).toBeNull();
    expect(normalizeCommons(page({}, { LicenseShortName: { value: 'CC BY-ND 2.0' } }))).toBeNull();
    expect(normalizeCommons(page({}, { NonFree: { value: 'true' } }))).toBeNull();
    expect(normalizeCommons(page({}, { LicenseShortName: { value: 'Fair use' } }))).toBeNull();
    const p = page(); p.imageinfo[0].mime = 'video/webm'; expect(normalizeCommons(p)).toBeNull();
    expect(normalizeCommons(page({}, { LicenseShortName: { value: 'Public domain' } }))).not.toBeNull();
  });
  it('searches the File namespace with a descriptive User-Agent and pages by offset', async () => {
    fetchMock.mockResolvedValue(ok({ query: { pages: [page(), page({ pageid: 8, index: 2 }, { LicenseShortName: { value: 'CC BY-NC 4.0' } })] }, continue: { gsroffset: 20 } }));
    const res = await wikimedia(ev('/api/wikimedia/images/search', { query: 'old town', page: '2' }));
    const body = JSON.parse(res.body);
    expect(body).toMatchObject({ ok: true, provider: 'wikimedia', page: 2, hasMore: true, hiddenByLicense: 1 });
    expect(body.results).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0];
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe('https://commons.wikimedia.org/w/api.php');
    expect(u.searchParams.get('gsrnamespace')).toBe('6');
    expect(u.searchParams.get('gsroffset')).toBe('20');
    expect(init.headers['User-Agent']).toMatch(/SmartVideoGO/);
  });
});

describe('Wikimedia Commons audio (response shape from the MediaWiki imageinfo docs, not a recorded live response)', () => {
  const audio = (o = {}, info = {}, meta = {}) => ({ pageid: 21, index: 1, title: 'File:Gymnopédie_No._1.ogg', imageinfo: [{ url: 'https://upload.wikimedia.org/x/Gymnop.ogg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Gymnop.ogg', mime: 'application/ogg', mediatype: 'AUDIO', duration: 187.456, extmetadata: { LicenseShortName: { value: 'Public domain' }, Artist: { value: '<a href="//x">Kevin MacLeod</a>' }, ...meta }, ...info }], ...o });
  it('turns an audio file into a credited item with its length', () => {
    expect(normalizeCommonsAudio(audio())).toMatchObject({ id: 'wikimedia-21', source: 'wikimedia', kind: 'audio', name: 'Gymnopédie No. 1', src: 'https://upload.wikimedia.org/x/Gymnop.ogg', duration: 187.5, filetype: 'ogg', user: 'Kevin MacLeod', license: { code: 'pdm', attributionRequired: false } });
  });
  it('keeps the licence rule and refuses formats the editor cannot mix', () => {
    expect(normalizeCommonsAudio(audio({}, {}, { LicenseShortName: { value: 'CC BY-NC-SA 3.0' } }))).toBeNull();
    expect(normalizeCommonsAudio(audio({}, {}, { NonFree: { value: 'true' } }))).toBeNull();
    expect(normalizeCommonsAudio(audio({}, { mime: 'audio/midi' }))).toBeNull();
    expect(normalizeCommonsAudio(audio({}, { mime: 'image/jpeg' }))).toBeNull();
    expect(normalizeCommonsAudio(audio({}, { url: 'http://upload.wikimedia.org/a.ogg' }))).toBeNull();
    expect(normalizeCommonsAudio(audio({}, { duration: undefined })).duration).toBe(0);
  });
  it('searches for audio files only and reports how many the licence rule hid', async () => {
    const f = vi.fn().mockResolvedValue(ok({ query: { pages: [audio(), audio({ pageid: 22, index: 2 }, {}, { LicenseShortName: { value: 'CC BY-NC 4.0' } })] } }));
    vi.stubGlobal('fetch', f);
    const res = await wikimedia(ev('/api/wikimedia/audio/search', { query: 'piano', per_page: '10' }));
    const body = JSON.parse(res.body);
    expect(res.statusCode).toBe(200);
    expect(body.results.map((r) => r.id)).toEqual(['wikimedia-21']);
    expect(body.hiddenByLicense).toBe(1);
    const url = new URL(f.mock.calls[0][0]);
    expect(url.hostname).toBe('commons.wikimedia.org');
    expect(url.searchParams.get('gsrsearch')).toBe('piano filetype:audio');
    expect(url.searchParams.get('gsrlimit')).toBe('10');
    vi.unstubAllGlobals();
  });
  it('accepts AAC / M4A audio, and a format it cannot mix is not counted as hidden by licence', async () => {
    for (const mime of ['audio/mp4', 'audio/aac', 'audio/x-m4a']) expect(normalizeCommonsAudio(audio({}, { mime })), mime).not.toBeNull();
    const f = vi.fn().mockResolvedValue(ok({ query: { pages: [audio(), audio({ pageid: 23, index: 2 }, { mime: 'audio/midi' }), audio({ pageid: 24, index: 3 }, {}, { LicenseShortName: { value: 'CC BY-NC 4.0' } })] } }));
    vi.stubGlobal('fetch', f);
    const body = JSON.parse((await wikimedia(ev('/api/wikimedia/audio/search', { query: 'piano' }))).body);
    expect(body.hiddenByLicense).toBe(1);
    expect(body.unsupported).toBe(1);
    vi.unstubAllGlobals();
  });
  it('needs a query', async () => {
    const res = await wikimedia(ev('/api/wikimedia/audio/search', {}));
    expect(res.statusCode).toBe(400);
  });
});
