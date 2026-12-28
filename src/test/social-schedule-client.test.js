// Client-side scheduling helpers and the YouTube video-id parser used by the
// Social Publish modal.

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ getMuapiKey: vi.fn(), query: null }));
vi.mock('../lib/supabase.js', () => ({
  supabase: { from: vi.fn((t) => h.query(t)) },
  primeSupabaseIdentity: vi.fn(),
  getClerkSessionToken: vi.fn(async () => 'clerk-token'),
  getSupabaseAnonKey: vi.fn(() => 'anon'),
  getSupabaseUrl: vi.fn(() => 'https://example.supabase.co'),
}));
vi.mock('../lib/apiKeyManager.js', () => ({ apiKeyManager: { getMuapiKey: h.getMuapiKey } }));

const {
  resolveScheduleTime, validateScheduleTime, SCHEDULE_PRESETS,
  createScheduledPost, cancelScheduledPost, listScheduledPosts, mapTargetRow, STATUS_LABELS, authorizeScheduling,
  rescheduleScheduledPost, updateScheduledPost, publishScheduledPostNow, retryFailedPost, duplicateScheduledPost, resolveUnknownPost,
  getPreviewUrls, getScheduleState, RETRYABLE_FAILURE_CODES, CANCELLABLE_STATUSES,
} = await import('../lib/socialSchedule.js');
const { extractYoutubeVideoId } = await import('../lib/socialPublishing.js');

const NOW = new Date(2026, 10, 25, 10, 30, 0); // local time: 25 Nov 2026 10:30

describe('resolveScheduleTime', () => {
  test('now means publish immediately (no date)', () => {
    expect(resolveScheduleTime('now', '', NOW)).toBeNull();
  });

  test('relative presets', () => {
    expect(resolveScheduleTime('1h', '', NOW).getTime()).toBe(NOW.getTime() + 3_600_000);
    expect(resolveScheduleTime('3h', '', NOW).getTime()).toBe(NOW.getTime() + 3 * 3_600_000);
  });

  test('tomorrow is 9 AM local the next day, even at month end', () => {
    const d = resolveScheduleTime('tomorrow', '', NOW);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 10, 26, 9, 0]);
    const eom = resolveScheduleTime('tomorrow', '', new Date(2026, 10, 30, 22, 0));
    expect([eom.getMonth(), eom.getDate()]).toEqual([11, 1]);
  });

  test('custom parses a datetime-local value in local time', () => {
    const d = resolveScheduleTime('custom', '2026-12-01T14:15', NOW);
    expect([d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([11, 1, 14, 15]);
  });

  test('custom with nothing or garbage is null', () => {
    expect(resolveScheduleTime('custom', '', NOW)).toBeNull();
    expect(resolveScheduleTime('custom', 'soon', NOW)).toBeNull();
  });

  test('every preset has an id and label', () => {
    expect(SCHEDULE_PRESETS.map((p) => p.id)).toEqual(['now', '1h', '3h', 'tomorrow', 'custom']);
    SCHEDULE_PRESETS.forEach((p) => expect(p.label).toBeTruthy());
  });
});

describe('validateScheduleTime', () => {
  test('accepts a time a few hours out', () => {
    expect(validateScheduleTime(new Date(NOW.getTime() + 3 * 3_600_000), NOW)).toBeNull();
  });
  test('rejects missing, past, under-a-minute and beyond-90-days times', () => {
    expect(validateScheduleTime(null, NOW)).toMatch(/date and time/i);
    expect(validateScheduleTime(new Date(NOW.getTime() - 1000), NOW)).toMatch(/minute/i);
    expect(validateScheduleTime(new Date(NOW.getTime() + 30_000), NOW)).toMatch(/minute/i);
    expect(validateScheduleTime(new Date(NOW.getTime() + 91 * 86_400_000), NOW)).toMatch(/90 days/);
  });
});

describe('extractYoutubeVideoId (client)', () => {
  test.each([
    ['https://youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtube.com/watch?v=short', null],
    ['', null],
    [null, null],
  ])('%s -> %s', (input, expected) => {
    expect(extractYoutubeVideoId(input)).toBe(expected);
  });
});


describe('server calls', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    h.getMuapiKey.mockReturnValue('mu_key_123456');
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());
  const reply = (status, body) => ({ status, ok: status < 400, json: async () => body });
  const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

  test('create refuses without explicit consent and sends nothing', async () => {
    await expect(createScheduledPost({
      platform: 'facebook', accountId: 7, mediaUrl: 'https://cdn.example.com/v.mp4', runAt: new Date(), payload: {},
    })).rejects.toThrow(/while you are away/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('create refuses without a stored Muapi key', async () => {
    h.getMuapiKey.mockReturnValue('');
    await expect(createScheduledPost({
      platform: 'facebook', accountId: 7, mediaUrl: 'https://cdn.example.com/v.mp4', runAt: new Date(), payload: {}, authorizeUnattended: true,
    })).rejects.toThrow(/Muapi key/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('create sends the multi-destination request with consent, an idempotency id and an absolute time', async () => {
    fetchMock.mockResolvedValue(reply(201, { post: { id: 'p1' }, targets: [{ id: 't1' }] }));
    const runAt = new Date('2026-12-12T15:00:00Z');
    const out = await createScheduledPost({
      platform: 'facebook', accountId: '7', mediaUrl: 'https://cdn.example.com/v.mp4', thumbnailUrl: 'https://cdn.example.com/t.jpg',
      runAt, payload: { caption: 'hi' }, title: 'T', authorizeUnattended: true, clientRequestId: 'req_abcdefgh', timeZone: 'America/Chicago',
    });
    const body = sentBody();
    expect(body).toMatchObject({
      action: 'create', client_request_id: 'req_abcdefgh', scheduled_for: '2026-12-12T15:00:00.000Z', time_zone: 'America/Chicago',
      media_url: 'https://cdn.example.com/v.mp4', thumbnail_url: 'https://cdn.example.com/t.jpg', authorize_unattended: true,
      muapi_api_key: 'mu_key_123456',
      targets: [{ platform: 'facebook', account_id: 7, payload: { caption: 'hi' } }],
    });
    expect(out).toMatchObject({ id: 'p1', targets: [{ id: 't1' }] });
  });

  test('create generates a request id when none is given', async () => {
    fetchMock.mockResolvedValue(reply(201, { post: { id: 'p1' }, targets: [] }));
    await createScheduledPost({ platform: 'facebook', accountId: 7, mediaUrl: 'https://cdn.example.com/v.mp4', runAt: new Date(), payload: {}, authorizeUnattended: true });
    expect(sentBody().client_request_id).toMatch(/^req_[A-Za-z0-9_-]{8,}$/);
  });

  test('server errors become readable messages', async () => {
    fetchMock.mockResolvedValue(reply(429, { error: 'You have too many pending scheduled posts.' }));
    await expect(createScheduledPost({ platform: 'facebook', accountId: 7, mediaUrl: 'https://cdn.example.com/v.mp4', runAt: new Date(), payload: {}, authorizeUnattended: true }))
      .rejects.toThrow(/too many pending/);
    fetchMock.mockResolvedValue(reply(401, {}));
    await expect(cancelScheduledPost('t1')).rejects.toThrow(/sign in/i);
  });

  test('cancel accepts a target id string or a post id', async () => {
    fetchMock.mockResolvedValue(reply(200, { cancelled: 1 }));
    await cancelScheduledPost('t1');
    expect(sentBody()).toMatchObject({ action: 'cancel', target_id: 't1' });
    fetchMock.mockClear();
    await cancelScheduledPost({ postId: 'p1' });
    expect(sentBody()).toMatchObject({ action: 'cancel', post_id: 'p1' });
  });

  test('reschedule sends an absolute UTC time and refuses a time that is too close before calling', async () => {
    fetchMock.mockResolvedValue(reply(200, { rescheduled: true }));
    await rescheduleScheduledPost('t1', new Date(Date.now() + 3600_000));
    expect(sentBody()).toMatchObject({ action: 'reschedule', target_id: 't1' });
    expect(sentBody().run_at).toMatch(/Z$/);
    fetchMock.mockClear();
    await expect(rescheduleScheduledPost('t1', new Date(Date.now() + 5_000))).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('edit, publish now, retry and duplicate send their own action and never the API key', async () => {
    fetchMock.mockResolvedValue(reply(200, { ok: true }));
    await updateScheduledPost('t1', { title: 'New' });
    expect(sentBody()).toEqual({ action: 'update', target_id: 't1', changes: { title: 'New' } });
    fetchMock.mockClear(); await publishScheduledPostNow('t1');
    expect(sentBody()).toEqual({ action: 'publish_now', target_id: 't1' });
    fetchMock.mockClear(); await retryFailedPost('t1');
    expect(sentBody()).toEqual({ action: 'retry_failed', target_id: 't1' });
    fetchMock.mockClear(); await duplicateScheduledPost('t1', 'req_abcdefgh');
    expect(sentBody()).toEqual({ action: 'duplicate', target_id: 't1', client_request_id: 'req_abcdefgh' });
    fetchMock.mockClear(); await duplicateScheduledPost('t1');
    expect(sentBody().client_request_id).toMatch(/^req_/);
    for (const call of fetchMock.mock.calls) expect(call[1].body).not.toContain('muapi_api_key');
  });

  test('resolving an unknown outcome always carries the confirmation', async () => {
    fetchMock.mockResolvedValue(reply(200, { resolved: true }));
    await resolveUnknownPost('t1', 'not_published');
    expect(sentBody()).toMatchObject({ action: 'resolve_unknown', target_id: 't1', outcome: 'not_published', confirmed: true });
    fetchMock.mockClear(); await resolveUnknownPost('t1', 'published', 'https://youtube.com/watch?v=abc');
    expect(sentBody()).toMatchObject({ outcome: 'published', post_url: 'https://youtube.com/watch?v=abc' });
  });

  test('preview links: nothing to ask means no request; at most 100 ids are sent', async () => {
    expect(await getPreviewUrls([])).toEqual({});
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValue(reply(200, { previews: { t1: { media_url: 'https://signed.example.com/v' } } }));
    const out = await getPreviewUrls(Array.from({ length: 150 }, (_, i) => `t${i}`));
    expect(sentBody().target_ids).toHaveLength(100);
    expect(out.t1.media_url).toBe('https://signed.example.com/v');
  });

  test('state reports authorization and the pause switch', async () => {
    fetchMock.mockResolvedValue(reply(200, { authorized: 1, paused: 0 }));
    expect(await getScheduleState()).toEqual({ authorized: true, paused: false });
  });

  test('only definite "no" failures are retryable and drafts can be cancelled', () => {
    expect(RETRYABLE_FAILURE_CODES).toEqual(['rate_limited', 'provider_unavailable', 'insufficient_credits']);
    expect(RETRYABLE_FAILURE_CODES).not.toContain('outcome_unknown');
    expect(CANCELLABLE_STATUSES).toContain('draft');
    expect(CANCELLABLE_STATUSES).not.toContain('processing');
  });

  test('authorize sends the key only with consent', async () => {
    fetchMock.mockResolvedValue(reply(200, { authorized: true, resumed: 2 }));
    await authorizeScheduling();
    expect(sentBody()).toMatchObject({ action: 'authorize', authorize_unattended: true, muapi_api_key: 'mu_key_123456' });
  });

  test('list reads destinations (not parents) and maps them to the screen row shape', async () => {
    const rows = [{
      id: 't1', post_id: 'p1', platform: 'youtube', account_id: 5, status: 'published', run_at: '2026-12-12T15:00:00Z',
      last_error: null, post_url: 'https://youtube.com/watch?v=dQw4w9WgXcQ', result: { thumb: 'failed' }, attempts: 1, max_attempts: 3,
      scheduled_posts: { media_url: 'https://cdn.example.com/v.mp4', thumbnail_url: null, title: 'Launch', caption: 'c', time_zone: 'UTC' },
    }];
    const chain = { select: vi.fn(() => chain), order: vi.fn(() => chain), limit: vi.fn(async () => ({ data: rows, error: null })) };
    h.query = vi.fn(() => chain);
    const list = await listScheduledPosts();
    expect(h.query).toHaveBeenCalledWith('scheduled_post_targets');
    // newest first from the server (so a large schedule keeps its upcoming posts), turned around for the page
    expect(chain.order).toHaveBeenCalledWith('run_at', { ascending: false });
    expect(chain.limit).toHaveBeenCalledWith(1000);
    expect(list[0]).toMatchObject({
      id: 't1', platform: 'youtube', status: 'published', payload: { title: 'Launch', caption: 'c' },
      result: { output: { url: 'https://youtube.com/watch?v=dQw4w9WgXcQ' }, thumbnail: 'failed' }, media_url: 'https://cdn.example.com/v.mp4',
    });
  });

  test('list returns the rows oldest first even though the server sends newest first', async () => {
    const mk = (id, at) => ({ id, post_id: 'p', platform: 'youtube', account_id: 1, status: 'scheduled', run_at: at, scheduled_posts: null });
    const chain = { select: vi.fn(() => chain), order: vi.fn(() => chain), limit: vi.fn(async () => ({ data: [mk('c', '2026-12-03T00:00:00Z'), mk('b', '2026-12-02T00:00:00Z'), mk('a', '2026-12-01T00:00:00Z')], error: null })) };
    h.query = vi.fn(() => chain);
    expect((await listScheduledPosts()).map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  test('a failed destination carries its reason for the screen', () => {
    const r = mapTargetRow({ id: 't', platform: 'facebook', status: 'failed', last_error: 'Your MuAPI balance is too low', scheduled_posts: null });
    expect(r.error).toBe('Your MuAPI balance is too low');
    expect(r.payload).toEqual({ title: undefined, caption: undefined });
  });

  test('every status the server can set has a label', () => {
    ['scheduled', 'processing', 'submitted', 'published', 'retry_scheduled', 'failed', 'cancelled', 'authorization_required', 'outcome_unknown']
      .forEach((st) => expect(STATUS_LABELS[st]).toBeTruthy());
  });
});
