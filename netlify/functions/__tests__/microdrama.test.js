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

  it('forwards only the name and MuAPI link of an upload', async () => {
    const fetchImpl = reply({ job_id: 'x' });
    const event = { ...post({ 'x-muapi-key': 'k'.repeat(32) }), body: JSON.stringify({ idea: 'a', characters: [{ name: ' Maya ', url: 'https://cdn.muapi.ai/a.png', extra: 1 }] }) };
    await handle(event, { fetchImpl, paid });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).characters).toEqual([{ name: 'Maya', url: 'https://cdn.muapi.ai/a.png' }]);
  });

  it('refuses links that are not MuAPI uploads, bad names and too many', async () => {
    const url = 'https://cdn.muapi.ai/a.png';
    const fetchImpl = vi.fn();
    for (const body of [
      { characters: [{ name: 'A', url: 'https://evil.example/a.png' }] },
      { images: [{ name: 'A', url: 'http://cdn.muapi.ai/a.png' }] },
      { characters: [{ name: '', url }] },
      { images: [{ name: 'x'.repeat(41), url }] },
      { characters: ['A', 'B', 'C', 'D'].map((name) => ({ name, url })) },
      { characters: 'nope' },
    ]) {
      const res = await handle({ ...post({ 'x-muapi-key': 'k'.repeat(32) }), body: JSON.stringify({ idea: 'a', ...body }) }, { fetchImpl, paid });
      expect(res.statusCode, JSON.stringify(body)).toBe(400);
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('turns the gateway video path into a link', async () => {
    const fetchImpl = reply({ status: 'completed', video_path: '/jobs/a/video?sig=1' });
    const res = await handle({ auth, httpMethod: 'GET', queryStringParameters: { job: 'a'.repeat(32) } }, { fetchImpl, paid });
    expect(JSON.parse(res.body).video_url).toBe('https://gw.example/jobs/a/video?sig=1');
  });
});
