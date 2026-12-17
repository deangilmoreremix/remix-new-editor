import { describe, it, expect, vi, afterEach } from 'vitest';
import { requestPostmillUrl, SESSION_ENDPOINT, SocialPage, STARTING_NOTE, NOT_RESPONDING_NOTE, START_WAIT_LIMIT_MS } from '../components/SocialPage.js';

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: () => {} }));
vi.mock('../lib/thumbnails.js', () => ({ createEditorBanner: () => document.createElement('div') }));
vi.mock('../features/personalization/shared/personalization/PostmillBulkBridgeHost.tsx', () => ({ PostmillBulkBridgeHost: () => null }));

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

describe('SocialPage while the service is waking from sleep', () => {
  it('a 202 starting answer comes back as starting with the server\'s retry delay (default 3 s)', async () => {
    expect(await requestPostmillUrl(clerk, reply(202, { status: 'starting', retry_after: 5 }))).toEqual({ starting: true, retryAfter: 5 });
    expect(await requestPostmillUrl(clerk, reply(202, { status: 'starting' }))).toEqual({ starting: true, retryAfter: 3 });
  });
  it('a 202 without the starting marker is not mistaken for success', async () => {
    expect(await requestPostmillUrl(clerk, reply(202, {}))).toEqual({ error: 'http_202' });
  });
});

describe('SocialPage waits for a sleeping service', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete window.Clerk; });
  const setup = (statuses) => {
    window.Clerk = { user: { id: 'u' }, session: { getToken: async () => 'jwt' } };
    const queue = [...statuses];
    const fetchMock = vi.fn(async () => {
      const [status, body] = queue.length > 1 ? queue.shift() : queue[0];
      return { ok: status < 400, status, json: async () => body };
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  it('shows the starting note, asks again after the delay, then opens the frame once the service is up', async () => {
    vi.useFakeTimers();
    const fetchMock = setup([[202, { status: 'starting', retry_after: 3 }], [202, { status: 'starting', retry_after: 3 }], [200, { url: 'https://social.example/sso/handoff?token=t' }]]);
    const page = SocialPage();
    await vi.advanceTimersByTimeAsync(10);
    expect(page.querySelector('[data-social-status]').textContent).toBe(STARTING_NOTE);
    expect(page.querySelector('iframe')).toBeNull();
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(page.querySelector('iframe')?.src).toBe('https://social.example/sso/handoff?token=t');
    page.cleanup();
  });

  it('gives up with a plain message when the service never wakes, and stops asking', async () => {
    vi.useFakeTimers();
    const fetchMock = setup([[202, { status: 'starting', retry_after: 3 }]]);
    const page = SocialPage();
    await vi.advanceTimersByTimeAsync(START_WAIT_LIMIT_MS + 10000);
    expect(page.querySelector('[data-social-status]').textContent).toBe(NOT_RESPONDING_NOTE);
    const calls = fetchMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetchMock.mock.calls.length).toBe(calls);
    page.cleanup();
  });

  it('stops polling when the customer leaves the page', async () => {
    vi.useFakeTimers();
    const fetchMock = setup([[202, { status: 'starting', retry_after: 3 }]]);
    const page = SocialPage();
    await vi.advanceTimersByTimeAsync(10);
    page.cleanup();
    const calls = fetchMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30000);
    expect(fetchMock.mock.calls.length).toBe(calls);
  });
});
