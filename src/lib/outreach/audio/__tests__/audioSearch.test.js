import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { searchAudio, fromOpenverseAudio, fromWikimediaAudio, resetSearchState, parseRetryAfter, PROVIDERS, AudioSearchError } from '../../../../lib/outreach/audio/audioSearch.js';

// A response Openverse really returned (recorded in an earlier session; two Freesound-hosted sounds). Everything else below is built by hand: unit tests.
const real = JSON.parse(readFileSync(resolve(process.cwd(), 'src/features/personalization/shared/personalization/__tests__/fixtures/openverse-audio.real.json'), 'utf8'));
const res = (body, { status = 200, headers = {} } = {}) => ({ ok: status < 400, status, headers: { get: (k) => headers[k] ?? headers[k.toLowerCase()] ?? null }, json: async () => body });
const hit = (o = {}) => ({ id: 'a1', title: 'Calm piano', url: 'https://cdn.test/a.mp3', creator: 'Ann', creator_url: 'https://x.test/ann', license: 'by', license_version: '4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/', source: 'jamendo', provider: 'jamendo', category: 'music', duration: 61500, filesize: 900000, filetype: 'mp3', foreign_landing_url: 'https://jamendo.test/a1', mature: false, genres: ['classical'], ...o });

describe('free audio discovery (unit; the real recorded response is used where noted)', () => {
  beforeEach(() => resetSearchState());

  it('the two real Openverse records are Freesound sounds, and Freesound is off: both are hidden', () => {
    expect(real.results).toHaveLength(2);
    expect(PROVIDERS.freesound.enabled).toBe(false);
    expect(real.results.map((r) => fromOpenverseAudio(r))).toEqual([null, null]);
  });
  it('a real record from another catalogue would carry creator, licence, link and length (the real record with its source changed)', () => {
    const item = fromOpenverseAudio({ ...real.results[0], source: 'jamendo', provider: 'jamendo', url: 'https://cdn.test/rain.mp3', foreign_landing_url: 'https://jamendo.test/rain' });
    expect(item).toMatchObject({ id: `openverse-${real.results[0].id}`, name: 'Rain, Moderate, C.wav', creator: 'InspectorJ', duration: 60.1, filetype: 'mp3', landingUrl: 'https://jamendo.test/rain', license: { code: 'by', version: '4.0', label: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' } });
  });
  it('keeps CC0, public domain and CC BY; drops NC, ND, share-alike (unless asked), mature, http, unknown licences and oversize files', () => {
    for (const l of ['cc0', 'pdm', 'by']) expect(fromOpenverseAudio(hit({ license: l })), l).not.toBeNull();
    for (const l of ['by-nc', 'by-nd', 'by-nc-sa', 'by-sa', 'sampling+', '']) expect(fromOpenverseAudio(hit({ license: l })), l).toBeNull();
    expect(fromOpenverseAudio(hit({ license: 'by-sa' }), { allowShareAlike: true })).not.toBeNull();
    expect(fromOpenverseAudio(hit({ license: 'by-nc' }), { allowShareAlike: true })).toBeNull();
    expect(fromOpenverseAudio(hit({ mature: true }))).toBeNull();
    expect(fromOpenverseAudio(hit({ url: 'http://cdn.test/a.mp3' }))).toBeNull();
    expect(fromOpenverseAudio(hit({ filesize: 60_000_000 }))).toBeNull();
    expect(fromOpenverseAudio(hit({ source: 'x', url: 'https://cdn.freesound.org/previews/1/1.mp3' }))).toBeNull();
  });
  it('turns a Wikimedia audio result into an item and applies the licence rule again', () => {
    const r = { id: 'wikimedia-9', name: 'Gymnopédie', src: 'https://upload.wikimedia.org/a.ogg', duration: 187.5, filetype: 'ogg', user: 'Kevin', pageURL: 'https://commons.wikimedia.org/wiki/File:a.ogg', license: { code: 'pdm', version: '', label: 'Public domain', url: '' } };
    expect(fromWikimediaAudio(r)).toMatchObject({ provider: 'wikimedia', name: 'Gymnopédie', creator: 'Kevin', duration: 187.5, license: { code: 'pdm', label: 'Public Domain Mark 1.0' } });
    expect(fromWikimediaAudio({ ...r, license: { code: 'by-nc', version: '4.0' } })).toBeNull();
  });
  it('searches Openverse with the commercial licence filter, the tab category and Freesound excluded; and filters by length', async () => {
    const f = vi.fn(async () => res({ results: [hit(), hit({ id: 'b2', duration: 400000 })], page_count: 3 }));
    const out = await searchAudio('openverse', { tab: 'music', query: 'piano', chip: 'calm', length: 'short' }, { fetchImpl: f });
    const url = new URL(f.mock.calls[0][0], 'http://x');
    expect(url.pathname).toBe('/api/openverse/picker/audio/search');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ q: 'piano calm', category: 'music', length: 'shortest', license_type: 'commercial,modification', license: 'cc0,pdm,by', excluded_source: 'freesound', page_size: '20' });
    expect(out.items).toEqual([]); // 61 s and 400 s are both over the 30 s limit
    expect(out).toMatchObject({ hasMore: true });
    const long = await searchAudio('openverse', { tab: 'music', query: 'piano', length: 'long' }, { fetchImpl: f });
    expect(long.items.map((i) => i.id)).toEqual(['openverse-b2']);
  });
  it('sound effects use the sound_effect category; ambient is a word, not a category; Commons is searched by words', async () => {
    const f = vi.fn(async () => res({ results: [] }));
    await searchAudio('openverse', { tab: 'sfx', query: '' }, { fetchImpl: f });
    expect(new URL(f.mock.calls[0][0], 'http://x').searchParams.get('category')).toBe('sound_effect');
    expect(new URL(f.mock.calls[0][0], 'http://x').searchParams.get('q')).toBe('whoosh');
    await searchAudio('openverse', { tab: 'ambient', query: 'forest' }, { fetchImpl: f });
    const u = new URL(f.mock.calls[1][0], 'http://x').searchParams;
    expect(u.get('category')).toBeNull(); expect(u.get('q')).toBe('forest ambient');
    await searchAudio('wikimedia', { tab: 'music', query: 'piano' }, { fetchImpl: f });
    expect(f.mock.calls[2][0]).toBe('/api/wikimedia/audio/search?query=piano+music&page=1&per_page=20');
  });
  it('widens the licence filter only when share-alike is asked for, never to non-commercial', async () => {
    const f = vi.fn(async () => res({ results: [] }));
    await searchAudio('openverse', { allowShareAlike: true }, { fetchImpl: f });
    const u = new URL(f.mock.calls[0][0], 'http://x').searchParams;
    expect(u.get('license')).toBe('cc0,pdm,by,by-sa'); expect(u.get('license_type')).toBe('commercial,modification');
  });
  it('refuses a provider that is off (Freesound) without any request', async () => {
    const f = vi.fn();
    await expect(searchAudio('freesound', { query: 'x' }, { fetchImpl: f })).rejects.toBeInstanceOf(AudioSearchError);
    expect(f).not.toHaveBeenCalled();
  });
  it('shares one request between identical searches, and remembers the answer for a few minutes', async () => {
    let n = 0; const f = vi.fn(async () => { n += 1; await new Promise((r) => setTimeout(r, 5)); return res({ results: [hit()] }); });
    const [a, b] = await Promise.all([searchAudio('openverse', { query: 'x' }, { fetchImpl: f }), searchAudio('openverse', { query: 'x' }, { fetchImpl: f })]);
    expect(a.items).toHaveLength(1); expect(b.items).toHaveLength(1); expect(n).toBe(1);
    await searchAudio('openverse', { query: 'x' }, { fetchImpl: f }); expect(n).toBe(1);
    let t = Date.now(); await searchAudio('openverse', { query: 'x' }, { fetchImpl: f, now: () => t + 6 * 60 * 1000 }); expect(n).toBe(2); t = 0;
  });
  it('a 429 puts the provider on hold for Retry-After and nothing is retried; the other provider still works', async () => {
    const f = vi.fn(async (url) => (url.includes('openverse') ? res({}, { status: 429, headers: { 'Retry-After': '30' } }) : res({ results: [] })));
    let t = 1000; const now = () => t;
    const err = await searchAudio('openverse', { query: 'x' }, { fetchImpl: f, now }).catch((e) => e);
    expect(err).toMatchObject({ rateLimited: true, retryAfterSec: 30, status: 429 }); expect(err.message).toContain('30 seconds');
    t += 10_000;
    const again = await searchAudio('openverse', { query: 'y' }, { fetchImpl: f, now }).catch((e) => e);
    expect(again.rateLimited).toBe(true); expect(f).toHaveBeenCalledTimes(1);
    await expect(searchAudio('wikimedia', { query: 'y' }, { fetchImpl: f, now })).resolves.toMatchObject({ items: [] });
    t += 25_000;
    await searchAudio('openverse', { query: 'z' }, { fetchImpl: f, now }).catch(() => {});
    expect(f).toHaveBeenCalledTimes(3);
    expect(parseRetryAfter(null)).toBe(60); expect(parseRetryAfter('7')).toBe(7); expect(parseRetryAfter('99999')).toBe(3600);
  });
  it('cancelling the only waiting caller aborts the request; another waiting caller keeps it alive', async () => {
    let signal; const f = vi.fn((url, init) => { signal = init.signal; return new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('x'), { name: 'AbortError' })))); });
    const c1 = new AbortController();
    const p1 = searchAudio('openverse', { query: 'q' }, { fetchImpl: f }).catch((e) => e);
    const p2 = searchAudio('openverse', { query: 'q', signal: c1.signal }, { fetchImpl: f }).catch((e) => e);
    c1.abort();
    expect((await p2).name).toBe('AbortError'); expect(signal.aborted).toBe(false);
    const c2 = new AbortController();
    const p3 = searchAudio('openverse', { query: 'solo', signal: c2.signal }, { fetchImpl: f }).catch((e) => e);
    c2.abort();
    expect((await p3).name).toBe('AbortError'); expect(signal.aborted).toBe(true);
    void p1;
  });
  it('reports an unreachable provider and an error body plainly', async () => {
    await expect(searchAudio('openverse', { query: 'x' }, { fetchImpl: async () => { throw new TypeError('offline'); } })).rejects.toThrow('could not be reached');
    resetSearchState();
    await expect(searchAudio('wikimedia', { query: 'x' }, { fetchImpl: async () => res({ ok: false, error: { message: 'Wikimedia Commons request failed (500)' } }, { status: 502 }) })).rejects.toThrow('request failed (500)');
  });
});
