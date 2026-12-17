import { describe, it, expect, vi, afterEach } from 'vitest';
import { requestPostmillUrl, SESSION_ENDPOINT, SocialPage, STARTING_NOTE, NOT_RESPONDING_NOTE, START_WAIT_LIMIT_MS, PREVIEW_SLIDES, previewImageUrl, UPGRADE } from '../components/SocialPage.js';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: () => {} }));
const upgradePrompt = vi.hoisted(() => vi.fn());
vi.mock('../components/UpgradePrompt.js', () => ({ default: upgradePrompt }));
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

describe('SocialPage locked preview for people who have not bought', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete window.Clerk; upgradePrompt.mockReset(); });
  const stub = (answers) => {
    const queue = [...answers];
    const fetchMock = vi.fn(async () => { const [status, body] = queue.length > 1 ? queue.shift() : queue[0]; return { ok: status < 400, status, json: async () => body }; });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  it('every preview image exists in public/social-preview', () => {
    for (const slide of PREVIEW_SLIDES) expect(fs.existsSync(path.join(process.cwd(), 'public', previewImageUrl(slide)))).toBe(true);
    expect(new Set(PREVIEW_SLIDES.map((x) => x.id)).size).toBe(PREVIEW_SLIDES.length);
  });

  it('not_entitled shows the preview with no frame and no Postmill call beyond the one session request', async () => {
    window.Clerk = { user: { id: 'u' }, session: { getToken: async () => 'jwt' } };
    const fetchMock = stub([[403, { error: 'not_entitled' }]]);
    const page = SocialPage();
    await vi.waitFor(() => expect(page.querySelector('[data-social-preview]')).not.toBeNull());
    expect(page.querySelector('iframe')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(page.querySelectorAll('[data-social-tab]').length).toBe(PREVIEW_SLIDES.length);
    expect(page.querySelector('[data-social-shot] img').getAttribute('src')).toBe(previewImageUrl(PREVIEW_SLIDES[0]));
    page.querySelector('[data-social-tab="designer"]').click();
    expect(page.querySelector('[data-social-shot] img').getAttribute('src')).toBe('/social-preview/designer.webp');
    page.cleanup();
  });

  it('signed out (no Clerk user) shows the preview without asking the server at all', async () => {
    window.Clerk = {};
    const fetchMock = stub([[200, {}]]);
    const page = SocialPage();
    await vi.waitFor(() => expect(page.querySelector('[data-social-preview]')).not.toBeNull());
    expect(fetchMock).not.toHaveBeenCalled();
    page.cleanup();
  });

  it('the Unlock button and the screenshot open the upgrade prompt; after a purchase the real workspace opens', async () => {
    window.Clerk = { user: { id: 'u' }, session: { getToken: async () => 'jwt' } };
    const fetchMock = stub([[403, { error: 'not_entitled' }], [200, { url: 'https://social.example/sso/handoff?token=t' }]]);
    upgradePrompt.mockResolvedValue(true);
    const page = SocialPage();
    await vi.waitFor(() => expect(page.querySelector('[data-social-unlock]')).not.toBeNull());
    page.querySelector('[data-social-unlock]').click();
    await vi.waitFor(() => expect(page.querySelector('iframe')?.src).toBe('https://social.example/sso/handoff?token=t'));
    expect(upgradePrompt).toHaveBeenCalledWith(UPGRADE);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    page.cleanup();
  });

  it('a customer with access while the Postmill service is not configured (production today) sees a clear message: no frame, no preview, no spinner', async () => {
    window.Clerk = { user: { id: 'u' }, session: { getToken: async () => 'jwt' } };
    const fetchMock = stub([[503, { error: 'not_configured' }]]);
    const page = SocialPage();
    await vi.waitFor(() => expect(page.querySelector('[data-social-status]').textContent).toBe('Social is not set up on this site yet.'));
    expect(page.querySelector('iframe')).toBeNull();
    expect(page.querySelector('[data-social-preview]')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    page.cleanup();
  });

  it('an unexpected answer (for example the function is missing: HTML 404) also ends in a plain message, not a blank page', async () => {
    window.Clerk = { user: { id: 'u' }, session: { getToken: async () => 'jwt' } };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => { throw new Error('not json'); } })));
    const page = SocialPage();
    await vi.waitFor(() => expect(page.querySelector('[data-social-status]').textContent).toBe('Could not open Social.'));
    expect(page.querySelector('iframe')).toBeNull();
    page.cleanup();
  });

  it('closing the prompt without buying keeps the preview', async () => {
    window.Clerk = { user: { id: 'u' }, session: { getToken: async () => 'jwt' } };
    stub([[403, { error: 'not_entitled' }]]);
    upgradePrompt.mockResolvedValue(false);
    const page = SocialPage();
    await vi.waitFor(() => expect(page.querySelector('[data-social-shot]')).not.toBeNull());
    page.querySelector('[data-social-shot]').click();
    await vi.waitFor(() => expect(upgradePrompt).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(page.querySelector('[data-social-preview]')).not.toBeNull());
    expect(page.querySelector('iframe')).toBeNull();
    page.cleanup();
  });
});
