import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { handler as openverse } from '../openverse.js';
import { openversePickerUrl as openverseUrl } from '../_shared/openversePicker.js';

const ev = (path, query = {}, headers = {}) => ({ httpMethod: 'GET', path, queryStringParameters: query, headers });
const ok = (body) => ({ ok: true, json: async () => body, text: async () => JSON.stringify(body) });

describe('Openverse picker routes (/api/openverse/picker/*)', () => {
  const env = { ...process.env };
  let fetchMock;
  beforeEach(() => {
    delete process.env.OPENVERSE_API_TOKEN;
    fetchMock = vi.fn(async () => ok({ results: [{ id: 'a1b2c3d4-0000', creator: 'Ann', license: 'by', license_url: 'https://creativecommons.org/licenses/by/4.0/' }] }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { process.env = { ...env }; vi.unstubAllGlobals(); });

  it('image search hits /v1/images/ with filters, always excludes mature content, works with no token', async () => {
    const res = await openverse(ev('/api/openverse/picker/images/search', { q: 'office', license_type: 'commercial', page_size: '200', mature: 'true' }));
    expect(res.statusCode).toBe(200);
    const [rawUrl, opts] = fetchMock.mock.calls[0];
    const url = new URL(rawUrl);
    expect(url.origin + url.pathname).toBe('https://api.openverse.org/v1/images/');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ q: 'office', license_type: 'commercial', page_size: '20', mature: 'false', filter_dead: 'true' });
    expect(opts.headers.Authorization).toBeUndefined();
  });

  it('audio search hits /v1/audio/ and passes provenance fields through untouched', async () => {
    const res = await openverse(ev('/.netlify/functions/openverse/picker/audio/search', { query: 'rain', length: 'short' }));
    expect(new URL(fetchMock.mock.calls[0][0]).pathname).toBe('/v1/audio/');
    const body = JSON.parse(res.body);
    expect(body.results[0]).toMatchObject({ creator: 'Ann', license: 'by', license_url: expect.stringContaining('creativecommons.org') });
  });

  it('audio search can leave out a catalogue (Freesound) and narrow to licence codes, and still never opens up non-commercial', async () => {
    await openverse(ev('/api/openverse/picker/audio/search', { query: 'whoosh', excluded_source: 'freesound', license: 'cc0,pdm,by', license_type: 'commercial,modification', category: 'sound_effect' }));
    expect(Object.fromEntries(new URL(fetchMock.mock.calls[0][0]).searchParams)).toMatchObject({ excluded_source: 'freesound', license: 'cc0,pdm,by', license_type: 'commercial,modification', category: 'sound_effect', mature: 'false' });
  });

  it('user token header wins over the server token, sent only as a Bearer to Openverse', async () => {
    process.env.OPENVERSE_API_TOKEN = 'server';
    await openverse(ev('/api/openverse/picker/images/search', { q: 'x' }, { 'x-openverse-api-key': 'mine' }));
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer mine');
    await openverse(ev('/api/openverse/picker/images/search', { q: 'x' }));
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer server');
  });

  it('400 without a query, 400 for a non-UUID id, 404 unknown route, no upstream call', async () => {
    expect((await openverse(ev('/api/openverse/picker/images/search'))).statusCode).toBe(400);
    expect((await openverse(ev('/api/openverse/picker/audio/..%2Fadmin'))).statusCode).toBe(400);
    expect((await openverse(ev('/api/openverse/nope'))).statusCode).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('detail routes use the trailing slash Openverse requires; errors never echo the token', async () => {
    await openverse(ev('/api/openverse/picker/images/a1b2c3d4-0000-1111'));
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.openverse.org/v1/images/a1b2c3d4-0000-1111/');
    expect(openverseUrl('/audio/', { q: 'a b' })).toBe('https://api.openverse.org/v1/audio/?q=a+b');
    process.env.OPENVERSE_API_TOKEN = 'secret-token';
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401, text: async () => 'bad token secret-token' });
    const res = await openverse(ev('/api/openverse/picker/images/search', { q: 'x' }));
    expect(res.statusCode).toBe(400); // proxy maps upstream 4xx to 400
    expect(res.body).not.toContain('secret-token');
  });

  it('defaults to commercial-use licences and refuses to widen to non-commercial ones', async () => {
    await openverse(ev('/api/openverse/picker/images/search', { q: 'cafe' }));
    expect(new URL(fetchMock.mock.calls.at(-1)[0]).searchParams.get('license_type')).toBe('commercial');
    await openverse(ev('/api/openverse/picker/images/search', { q: 'cafe', license_type: 'all-cc' }));
    expect(new URL(fetchMock.mock.calls.at(-1)[0]).searchParams.get('license_type')).toBe('commercial');
    await openverse(ev('/api/openverse/picker/audio/search', { q: 'rain', license_type: 'commercial,modification' }));
    expect(new URL(fetchMock.mock.calls.at(-1)[0]).searchParams.get('license_type')).toBe('commercial,modification');
  });
});
