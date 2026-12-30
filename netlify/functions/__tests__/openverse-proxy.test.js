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

  it('passes the provider\'s Retry-After through on a rate limit', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 429, headers: { get: (k) => (k === 'retry-after' ? '600' : null) }, text: async () => 'slow down' });
    const res = await openverse(ev('/api/openverse/picker/audio/search', { query: 'rain' }));
    expect(res.statusCode).toBe(429);
    expect(res.headers['Retry-After']).toBe('600');
  });

  describe('policy=library (the audio library studio): the licence rules are enforced on the server', () => {
    const upstream = async (query) => { fetchMock.mockClear(); const res = await openverse(ev('/api/openverse/picker/audio/search', { query: 'rain', policy: 'library', ...query })); return { res, params: fetchMock.mock.calls[0] ? Object.fromEntries(new URL(fetchMock.mock.calls[0][0]).searchParams) : null }; };
    it('a direct call asking for non-commercial / no-derivatives licences never reaches Openverse with them', async () => {
      const { params } = await upstream({ license: 'by-nc,by-nd,by,cc0', license_type: 'all' });
      expect(params.license).toBe('by,cc0');
      expect(params.license_type).toBe('commercial,modification');
      const none = await upstream({ license: 'by-nc,by-nd,by-nc-sa' });
      expect(none.res.statusCode).toBe(400);
      expect(none.params).toBeNull();
    });
    it('share-alike only with the explicit flag; the default is CC0, public domain and CC BY', async () => {
      expect((await upstream({ license: 'by-sa,by' })).params.license).toBe('by');
      expect((await upstream({ license: 'by-sa,by', allow_share_alike: '1' })).params.license).toBe('by-sa,by');
      expect((await upstream({})).params.license).toBe('cc0,pdm,by');
      expect((await upstream({ allow_share_alike: '1' })).params.license).toBe('cc0,pdm,by,by-sa');
    });
    it('Freesound is always excluded and cannot be asked for', async () => {
      expect((await upstream({})).params.excluded_source).toBe('freesound');
      expect((await upstream({ excluded_source: 'jamendo' })).params.excluded_source).toBe('freesound,jamendo');
      const asked = await upstream({ source: 'freesound' });
      expect(asked.res.statusCode).toBe(400); expect(asked.params).toBeNull();
    });
    it('without the policy the route behaves as before for the other pickers', async () => {
      fetchMock.mockClear();
      await openverse(ev('/api/openverse/picker/audio/search', { query: 'rain', license: 'by-nc' }));
      expect(new URL(fetchMock.mock.calls[0][0]).searchParams.get('license')).toBe('by-nc');
    });
  });
});
