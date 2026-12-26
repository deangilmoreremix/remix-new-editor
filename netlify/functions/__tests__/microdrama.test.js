// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handle } from '../microdrama.js';

const auth = { userId: 'user_1', claims: {} };
const paid = async () => true;
const post = (headers) => ({ auth, httpMethod: 'POST', headers, body: JSON.stringify({ idea: 'a signal', owner: 'someone-else' }) });
const reply = (body) => vi.fn(async () => ({ ok: true, json: async () => body }));

describe('microdrama function', () => {
  beforeEach(() => {
    process.env.MICRODRAMA_GATEWAY_URL = 'https://gw.example/';
    process.env.MICRODRAMA_GATEWAY_TOKEN = 't'.repeat(32);
  });

  it('refuses unpaid users and missing keys without calling the gateway', async () => {
    const fetchImpl = vi.fn();
    expect((await handle(post({}), { fetchImpl, paid: async () => false })).statusCode).toBe(403);
    expect((await handle(post({}), { fetchImpl, paid })).statusCode).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('takes the owner from the session, never from the request', async () => {
    const fetchImpl = reply({ job_id: 'x' });
    await handle(post({ 'x-muapi-key': 'k'.repeat(32) }), { fetchImpl, paid });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).owner).toBe('user_1');
  });

  it('turns the gateway video path into a link', async () => {
    const fetchImpl = reply({ status: 'completed', video_path: '/jobs/a/video?sig=1' });
    const res = await handle({ auth, httpMethod: 'GET', queryStringParameters: { job: 'a'.repeat(32) } }, { fetchImpl, paid });
    expect(JSON.parse(res.body).video_url).toBe('https://gw.example/jobs/a/video?sig=1');
  });
});
