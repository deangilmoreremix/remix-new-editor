// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { fetchPageAvailability, updatePage } from '../client.js';
import { mountVideoPage } from '../../../pages/VideoPage.jsx';

const cfg = { url: 'https://p.supabase.co', key: 'anon' };
const respond = (body, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => body }));

describe('fetchPageAvailability', () => {
  it('returns the status and, once expired, the owner fallback only', async () => {
    const fetchImpl = respond([{ status: 'expired', message: 'Offer ended', redirect_url: 'https://example.com/next' }]);
    expect(await fetchPageAvailability('page_aaaa1111', { ...cfg, fetchImpl })).toEqual({ status: 'expired', message: 'Offer ended', redirectUrl: 'https://example.com/next' });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://p.supabase.co/rest/v1/rpc/landing_page_availability');
  });
  it('drops a non-https redirect and treats empty / failing answers as missing', async () => {
    expect((await fetchPageAvailability('page_aaaa1111', { ...cfg, fetchImpl: respond([{ status: 'expired', message: '', redirect_url: 'javascript:alert(1)' }]) })).redirectUrl).toBe('');
    expect((await fetchPageAvailability('page_aaaa1111', { ...cfg, fetchImpl: respond([]) })).status).toBe('missing');
    expect((await fetchPageAvailability('page_aaaa1111', { ...cfg, fetchImpl: respond({}, false) })).status).toBe('missing');
    expect((await fetchPageAvailability('bad id', { ...cfg, fetchImpl: respond([]) })).status).toBe('missing');
  });
});

describe('updatePage schedule mapping', () => {
  const clientFor = (seen) => ({ from: () => ({ update: (row) => { seen.push(row); return { eq: () => ({ select: () => ({ single: async () => ({ data: { id: 'x', config: {} }, error: null }) }) }) }; } }) });
  it('maps the schedule fields to columns and normalises empty values to null', async () => {
    const seen = [];
    await updatePage(clientFor(seen), 'x', { goLiveAt: '2030-01-01T10:00:00.000Z', expiresAt: '', expiredMessage: '  Ended  ', expiredRedirectUrl: 'http://nope' });
    expect(seen[0]).toMatchObject({ go_live_at: '2030-01-01T10:00:00.000Z', expires_at: null, expired_message: 'Ended', expired_redirect_url: null });
  });
  it('leaves the columns alone when the patch has no schedule', async () => {
    const seen = [];
    await updatePage(clientFor(seen), 'x', { title: 'T' });
    expect(Object.keys(seen[0])).not.toContain('go_live_at');
  });
  it('refuses an expiry that is not after the start', async () => {
    await expect(updatePage(clientFor([]), 'x', { goLiveAt: '2030-01-02T00:00:00Z', expiresAt: '2030-01-01T00:00:00Z' })).rejects.toThrow(/after the go-live/);
  });
});

describe('public page when the database withholds it', () => {
  const run = async (why) => {
    document.body.innerHTML = '<div id="r"></div>';
    const c = document.getElementById('r');
    const redirect = vi.fn();
    await mountVideoPage(c, 'page_aaaa1111', { fetchPage: async () => null, fetchAvailability: async () => why, redirect });
    return { text: c.textContent, redirect };
  };
  it('scheduled: a neutral message, no content', async () => {
    const { text, redirect } = await run({ status: 'scheduled' });
    expect(text).toMatch(/not available/i);
    expect(redirect).not.toHaveBeenCalled();
  });
  it('expired: the owner message, or a redirect when one is set', async () => {
    expect((await run({ status: 'expired', message: 'Offer ended', redirectUrl: '' })).text).toMatch(/Offer ended/);
    const r = await run({ status: 'expired', message: '', redirectUrl: 'https://example.com/next' });
    expect(r.redirect).toHaveBeenCalledWith('https://example.com/next');
  });
  it('missing: the existing not-found message', async () => {
    expect((await run({ status: 'missing' })).text).toMatch(/removed or is no longer shared/);
  });
});
