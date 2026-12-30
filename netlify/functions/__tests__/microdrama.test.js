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

  it('forwards project calls with the session owner and the user key only', async () => {
    const id = 'a'.repeat(32);
    const fetchImpl = reply({ shots: [{ video_url: '/media/a/v.mp4?sig=1' }] });
    const res = await handle({
      auth, httpMethod: 'POST', headers: { 'x-muapi-key': 'k'.repeat(32) }, queryStringParameters: { project: id, op: 'actions' },
      body: JSON.stringify({ action: 'videos', owner: 'x', muapi_key: 'stolen' }),
    }, { fetchImpl, paid });
    expect(fetchImpl.mock.calls[0][0]).toBe(`https://gw.example/projects/${id}/actions`);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ action: 'videos', owner: 'user_1', muapi_key: 'k'.repeat(32) });
    expect(JSON.parse(res.body).shots[0].video_url).toBe('https://gw.example/media/a/v.mp4?sig=1');
  });

  it('lists and patches, and refuses bad ids, missing keys and unpaid users', async () => {
    const fetchImpl = reply({});
    await handle({ auth, httpMethod: 'GET', queryStringParameters: { project: 'list' } }, { fetchImpl, paid });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://gw.example/projects?owner=user_1');
    await handle({ auth, httpMethod: 'PATCH', queryStringParameters: { project: 'b'.repeat(32) }, body: JSON.stringify({ story: 's', owner: 'x', task: {} }) }, { fetchImpl, paid });
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual({ story: 's', owner: 'user_1' });
    const call = (extra, opts) => handle({ auth, headers: {}, body: '{}', ...extra }, { fetchImpl, paid, ...opts });
    expect((await call({ httpMethod: 'GET', queryStringParameters: { project: '../jobs' } })).statusCode).toBe(404);
    expect((await call({ httpMethod: 'POST', queryStringParameters: { project: 'b'.repeat(32), op: 'estimate' } })).statusCode).toBe(400);
    expect((await call({ httpMethod: 'GET', queryStringParameters: { project: 'list' } }, { paid: async () => false })).statusCode).toBe(403);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
