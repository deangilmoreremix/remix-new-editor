import { describe, it, expect, vi } from 'vitest';
import { requestPostmillUrl, SESSION_ENDPOINT } from '../components/SocialPage.js';

const clerk = { user: { id: 'u' }, session: { getToken: async () => 'jwt' } };
const reply = (status, body) => vi.fn(async () => ({ ok: status < 400, status, json: async () => body }));

describe('SocialPage requestPostmillUrl', () => {
  it('asks the Postmill sign-in endpoint as the signed-in customer and returns its URL', async () => {
    const fetchImpl = reply(200, { url: 'https://social.example/sso/handoff?token=x' });
    expect(await requestPostmillUrl(clerk, fetchImpl)).toEqual({ url: 'https://social.example/sso/handoff?token=x' });
    expect(fetchImpl).toHaveBeenCalledWith(SESSION_ENDPOINT, { method: 'POST', headers: { Authorization: 'Bearer jwt' } });
  });
  it('signed out never reaches the server; server errors come back as codes', async () => {
    const fetchImpl = reply(200, {});
    expect(await requestPostmillUrl({}, fetchImpl)).toEqual({ error: 'signed_out' });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await requestPostmillUrl(clerk, reply(403, { error: 'not_entitled' }))).toEqual({ error: 'not_entitled' });
    expect(await requestPostmillUrl(clerk, reply(500, {}))).toEqual({ error: 'http_500' });
    expect(await requestPostmillUrl(clerk, vi.fn(async () => { throw new Error('offline'); }))).toEqual({ error: 'network' });
  });
});
