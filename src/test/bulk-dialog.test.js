// The bulk scheduling dialog and the History tab as rendered in the browser. The network layer is mocked, so these tests prove what
// the page ASKS the server to do (one create call per approved post, in order, with a stable request id) and what it refuses to do
// (nothing is sent before the review is confirmed). The planning rules themselves are covered by bulk-schedule.test.js.

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({
  createScheduledPost: vi.fn(),
  prepareScheduledMedia: vi.fn(),
  getScheduleState: vi.fn(),
  listScheduledPosts: vi.fn(),
  listAccounts: vi.fn(),
  loadGenerationHistory: vi.fn(),
}));

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../lib/thumbnails.js', () => ({ createHeroSection: vi.fn(() => null) }));
vi.mock('../lib/socialPublishHelpers.js', () => ({ openSocialPublish: vi.fn() }));
vi.mock('../lib/generationHistory.js', () => ({ loadGenerationHistory: h.loadGenerationHistory }));
vi.mock('../lib/socialPublishing.js', () => ({ default: { listAccounts: h.listAccounts, getExternalUserId: () => 'u1' } }));
vi.mock('../lib/scheduledMedia.js', () => ({ prepareScheduledMedia: h.prepareScheduledMedia }));
vi.mock('../lib/socialSchedule.js', () => ({
  browserTimeZone: () => 'UTC',
  createScheduledPost: h.createScheduledPost,
  getScheduleState: h.getScheduleState,
  listScheduledPosts: h.listScheduledPosts,
  cancelScheduledPost: vi.fn(), rescheduleScheduledPost: vi.fn(), updateScheduledPost: vi.fn(), publishScheduledPostNow: vi.fn(),
  duplicateScheduledPost: vi.fn(), resolveUnknownPost: vi.fn(), retryFailedPost: vi.fn(), authorizeScheduling: vi.fn(), getPreviewUrls: vi.fn(async () => ({})),
  STATUS_LABELS: {
    draft: 'Draft', scheduled: 'Scheduled', retry_scheduled: 'Retry scheduled', publishing: 'Publishing…', processing: 'Publishing…',
    submitted: 'Submitted', published: 'Published', failed: 'Failed', cancelled: 'Cancelled',
    authorization_required: 'Authorization required', outcome_unknown: 'Outcome unknown',
  },
}));

import { openBulkSchedule, parsePastedVideos, libraryItems, payloadFor } from '../components/scheduler/bulkDialog.js';
import { renderHistory } from '../components/scheduler/historyPanel.js';
import { SmartVideoScheduler } from '../components/SmartVideoScheduler.js';

// three days from now, so the start is always inside the 90-day window whenever the tests run
const DAY = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
const flush = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 6; i += 1) await flush(); };
const ACCOUNTS = [
  { id: 11, platform_name: 'youtube', account_name: 'My channel' },
  { id: 22, platform_name: 'facebook', account_name: 'My page' },
  { id: 33, platform_name: 'x', account_name: 'Not offered' },
];
const LIBRARY = [
  { id: 'a', url: 'https://cdn.example.com/a.mp4', type: 'video', prompt: 'Video A' },
  { id: 'b', url: 'https://cdn.example.com/b.mp4', type: 'video', prompt: 'Video B', thumbnail_url: 'https://cdn.example.com/b.jpg' },
  { id: 'img', url: 'https://cdn.example.com/c.png', type: 'image', prompt: 'An image' },
];

describe('bulk dialog helpers', () => {
  test('pasted links keep only https, drop repeats and read the optional name and thumbnail', () => {
    const items = parsePastedVideos('https://a.example.com/1.mp4, Ana, https://a.example.com/t.jpg\nhttp://insecure.example.com/x.mp4\nnot a link\nhttps://a.example.com/1.mp4\nhttps://b.example.com/2.mp4');
    expect(items.map((i) => i.id)).toEqual(['https://a.example.com/1.mp4', 'https://b.example.com/2.mp4']);
    expect(items[0]).toMatchObject({ title: 'Ana', thumbnail: 'https://a.example.com/t.jpg', vars: { name: 'Ana', title: 'Ana' } });
    expect(items[1].title).toBe('Video');
  });
  test('library entries keep videos only, and a video used as its own thumbnail is not treated as one', () => {
    const items = libraryItems([...LIBRARY, { id: 'v', url: 'https://cdn.example.com/v.mp4', type: 'video', thumbnail_url: 'https://cdn.example.com/v.mp4' }, { id: 'x', url: 'javascript:alert(1)', type: 'video' }]);
    expect(items.map((i) => i.id)).toEqual(['a', 'b', 'v']);
    expect(items[1].thumbnail).toBe('https://cdn.example.com/b.jpg');
    expect(items[2].thumbnail).toBeNull();
    expect(libraryItems(null)).toEqual([]);
  });
  test('payloads match what the Publish window sends for each platform', () => {
    const f = { title: 'My title', caption: 'Hello', hashtags: ['a', '#b'] };
    expect(payloadFor('youtube', f)).toMatchObject({ title: 'My title', description: 'Hello #a #b', tags: ['a', '#b'], privacy: 'public', category_id: '22' });
    expect(payloadFor('tiktok', f)).toMatchObject({ title: 'Hello #a #b', privacy_level: 'PUBLIC_TO_EVERYONE' });
    expect(payloadFor('instagram', f)).toMatchObject({ caption: 'Hello #a #b', media_type: 'VIDEO', placement: 'reels' });
    expect(payloadFor('facebook', f)).toMatchObject({ caption: 'Hello #a #b', placement: 'timeline' });
    expect(payloadFor('youtube', { title: 'x'.repeat(300), caption: '', hashtags: [] }).title.length).toBe(100);
  });
});

describe('bulk dialog', () => {
  let dlg;
  const q = (sel) => document.querySelector(sel);
  const qa = (sel) => [...document.querySelectorAll(sel)];
  const click = async (sel) => { q(sel).click(); await settle(); };
  const tick = async (el, value) => {
    if (value === undefined) { el.checked = !el.checked; el.dispatchEvent(new Event('change', { bubbles: true })); } else { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    await settle();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    h.loadGenerationHistory.mockResolvedValue(LIBRARY);
    h.listAccounts.mockResolvedValue(ACCOUNTS);
    h.getScheduleState.mockResolvedValue({ authorized: true, paused: false });
    h.prepareScheduledMedia.mockImplementation(async ({ mediaUrl }) => ({ mediaUrl, mediaPath: `u/${mediaUrl.slice(-5)}`, thumbnailUrl: null, thumbnailPath: null }));
    h.createScheduledPost.mockResolvedValue({ id: 'new' });
  });
  afterEach(() => { dlg?.close(); dlg = null; document.body.replaceChildren(); });

  const open = async (over = {}) => {
    const onDone = vi.fn();
    dlg = openBulkSchedule({ tz: 'UTC', existing: [], listAccounts: h.listAccounts, loadLibrary: h.loadGenerationHistory, onDone, ...over });
    await settle();
    return onDone;
  };
  const toReview = async ({ videos = ['a', 'b'], accounts = ['11'] } = {}) => {
    for (const v of videos) await tick(q(`input[data-video="${v}"]`));
    await click('button[data-action="next"]');
    for (const a of accounts) await tick(q(`input[data-account="${a}"]`));
    await click('button[data-action="next"]');
    // timing step: start tomorrow 09:00 UTC, 1h apart, 3 a day
    await tick(q('input[data-field="start"]'), `${DAY}T09:00`);
    await click('button[data-action="next"]');
  };

  test('offers library videos and only the four supported platforms', async () => {
    await open();
    expect(qa('input[data-video]').map((i) => i.dataset.video)).toEqual(['a', 'b']);
    await tick(q('input[data-video="a"]'));
    await click('button[data-action="next"]');
    expect(qa('input[data-account]').map((i) => i.dataset.account)).toEqual(['11', '22']);
    expect(document.body.textContent).not.toContain('Not offered');
  });

  test('will not move on without a video or an account', async () => {
    await open();
    await click('button[data-action="next"]');
    expect(document.body.textContent).toContain('Choose at least one video');
    await tick(q('input[data-video="a"]'));
    await click('button[data-action="next"]');
    await click('button[data-action="next"]');
    expect(document.body.textContent).toContain('Choose at least one connected account');
  });

  test('sends nothing until the review is confirmed, then one post per approved video, in order', async () => {
    const onDone = await open();
    await toReview({ accounts: ['11', '22'] });
    expect(q('button[data-action="schedule"]').disabled).toBe(true);
    await tick(q('input[data-field="consent"]'));
    expect(q('button[data-action="schedule"]').disabled).toBe(true); // still needs the review confirmation
    await tick(q('input[data-field="reviewed"]'));
    expect(h.createScheduledPost).not.toHaveBeenCalled();
    expect(q('button[data-action="schedule"]').disabled).toBe(false);
    await click('button[data-action="schedule"]');
    await settle();

    expect(h.createScheduledPost).toHaveBeenCalledTimes(2);
    const [first, second] = h.createScheduledPost.mock.calls.map((c) => c[0]);
    expect(first.mediaUrl).toBe('https://cdn.example.com/a.mp4');
    expect(second.mediaUrl).toBe('https://cdn.example.com/b.mp4');
    expect(first.targets.map((t) => [t.platform, t.account_id])).toEqual([['youtube', 11], ['facebook', 22]]);
    expect(first.runAt.toISOString()).toBe(`${DAY}T09:00:00.000Z`);
    expect(second.runAt.toISOString()).toBe(`${DAY}T10:00:00.000Z`);
    expect(first.clientRequestId).toMatch(/^bulk_[a-z0-9]+$/);
    expect(first.clientRequestId).not.toBe(second.clientRequestId);
    expect(first.authorizeUnattended).toBe(true);
    expect(first.timeZone).toBe('UTC');
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(q('[data-role="bulk-summary"]').textContent).toBe('2 scheduled.');
  });

  test('a repeated batch uses the same request ids, so the server returns the posts that already exist', async () => {
    await open();
    await toReview();
    await tick(q('input[data-field="consent"]'));
    await tick(q('input[data-field="reviewed"]'));
    await click('button[data-action="schedule"]');
    const ids = h.createScheduledPost.mock.calls.map((c) => c[0].clientRequestId);
    dlg.close();

    h.createScheduledPost.mockClear();
    await open();
    await toReview();
    await tick(q('input[data-field="consent"]'));
    await tick(q('input[data-field="reviewed"]'));
    await click('button[data-action="schedule"]');
    expect(h.createScheduledPost.mock.calls.map((c) => c[0].clientRequestId)).toEqual(ids);
  });

  test('skips a video that is already scheduled for the same account, and says so', async () => {
    const probe = await (async () => {
      await open();
      await toReview();
      await tick(q('input[data-field="consent"]'));
      await tick(q('input[data-field="reviewed"]'));
      await click('button[data-action="schedule"]');
      return h.createScheduledPost.mock.calls.map((c) => c[0].clientRequestId);
    })();
    dlg.close();
    h.createScheduledPost.mockClear();

    await open({ existing: [{ client_request_id: probe[0], status: 'scheduled' }] });
    await toReview();
    expect(document.body.textContent).toContain('Already scheduled or published');
    expect(q('input[data-approve="a"]').disabled).toBe(true);
    await tick(q('input[data-field="consent"]'));
    await tick(q('input[data-field="reviewed"]'));
    await click('button[data-action="schedule"]');
    expect(h.createScheduledPost).toHaveBeenCalledTimes(1);
    expect(h.createScheduledPost.mock.calls[0][0].mediaUrl).toBe('https://cdn.example.com/b.mp4');
  });

  test('a video unticked on the review is left out, and an edited caption is what gets sent', async () => {
    await open();
    await toReview();
    await tick(q('input[data-approve="a"]'));
    await tick(q('input[data-caption="b"]'), 'My own words');
    await tick(q('input[data-field="consent"]'));
    await tick(q('input[data-field="reviewed"]'));
    await click('button[data-action="schedule"]');
    expect(h.createScheduledPost).toHaveBeenCalledTimes(1);
    const call = h.createScheduledPost.mock.calls[0][0];
    expect(call.mediaUrl).toBe('https://cdn.example.com/b.mp4');
    expect(call.caption).toBe('My own words');
    expect(call.targets[0].payload.title).toBe('Video B');
  });

  test('one failing post does not stop the others, and the failed one can be tried again', async () => {
    h.createScheduledPost.mockRejectedValueOnce(new Error('The video could not be read.')).mockResolvedValue({ id: 'ok' });
    await open();
    await toReview();
    await tick(q('input[data-field="consent"]'));
    await tick(q('input[data-field="reviewed"]'));
    await click('button[data-action="schedule"]');
    expect(h.createScheduledPost).toHaveBeenCalledTimes(2);
    expect(q('[data-role="bulk-summary"]').textContent).toBe('1 scheduled, 1 failed.');
    expect(document.body.textContent).toContain('The video could not be read.');

    h.createScheduledPost.mockClear();
    await click('button[data-action="retry-failed"]');
    expect(h.createScheduledPost).toHaveBeenCalledTimes(1);
    expect(h.createScheduledPost.mock.calls[0][0].mediaUrl).toBe('https://cdn.example.com/a.mp4');
    expect(q('[data-role="bulk-summary"]').textContent).toBe('2 scheduled.');
  });

  test('stops the whole batch on a failure that would repeat for every post', async () => {
    h.createScheduledPost.mockRejectedValue(new Error('Please sign in to schedule posts.'));
    await open();
    await toReview();
    await tick(q('input[data-field="consent"]'));
    await tick(q('input[data-field="reviewed"]'));
    await click('button[data-action="schedule"]');
    expect(h.createScheduledPost).toHaveBeenCalledTimes(1);
    expect(q('[data-role="bulk-summary"]').textContent).toBe('0 scheduled, 1 failed, 1 not attempted.');
  });

  test('refuses a bad plan before anything is sent', async () => {
    await open();
    for (const v of ['a']) await tick(q(`input[data-video="${v}"]`));
    await click('button[data-action="next"]');
    await tick(q('input[data-account="11"]'));
    await click('button[data-action="next"]');
    await tick(q('input[data-field="interval"]'), '1');
    await click('button[data-action="next"]');
    expect(document.body.textContent).toContain('at least 5 minutes');
    expect(h.createScheduledPost).not.toHaveBeenCalled();
  });

  test('pasted links can be scheduled too', async () => {
    h.loadGenerationHistory.mockResolvedValue([]);
    await open();
    const box = q('textarea[data-field="pasted"]');
    await tick(box, 'https://cdn.example.com/personal-1.mp4, Ana\nhttps://cdn.example.com/personal-2.mp4, Ben');
    await click('button[data-action="next"]');
    await tick(q('input[data-account="11"]'));
    await click('button[data-action="next"]');
    await tick(q('input[data-field="start"]'), `${DAY}T09:00`);
    await click('button[data-action="next"]');
    const captions = qa('input[data-caption]').map((i) => i.value);
    expect(captions).toEqual(['Hi Ana, I made this video for you.', 'Hi Ben, I made this video for you.']);
  });

  test('Escape closes the dialog and stops further work', async () => {
    await open();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(q('[data-dialog="bulk-schedule"]')).toBeNull();
  });
});

describe('History tab', () => {
  const row = (over = {}) => ({
    id: 'r', platform: 'youtube', account_id: 1, status: 'published', run_at: '2026-12-02T10:00:00Z', published_at: '2026-12-02T10:01:00Z',
    attempts: 1, time_zone: 'UTC', studio: 'campaign:Winter', payload: { title: 'Hello' }, result: { output: { url: 'https://youtu.be/x' } }, error: null, ...over,
  });
  const mountPanel = (posts, filters = { from: '', to: '', platform: '', account: '', campaign: '', status: 'all', query: '' }) => {
    const onChange = vi.fn();
    const exportCsv = vi.fn();
    const node = renderHistory({ posts, tz: 'UTC', filters, onChange, exportCsv });
    document.body.replaceChildren(node);
    return { node, onChange, exportCsv, filters };
  };
  afterEach(() => document.body.replaceChildren());

  test('shows totals, per-platform counts and a link to each published post', () => {
    const { node } = mountPanel([row({ id: '1' }), row({ id: '2', status: 'failed', published_at: null, error: 'MuAPI rejected it', platform: 'facebook' })]);
    expect(node.textContent).toContain('Published');
    expect(node.querySelectorAll('[data-history-row]')).toHaveLength(2);
    const link = node.querySelector('a[href="https://youtu.be/x"]');
    expect(link.rel).toBe('noopener noreferrer');
    expect(node.textContent).toContain('MuAPI rejected it');
    expect(node.textContent).toContain('Views, likes and other engagement are not available');
  });

  test('never links to a non-http address', () => {
    const { node } = mountPanel([row({ result: { output: { url: 'javascript:alert(1)' } } })]);
    expect(node.querySelector('a')).toBeNull();
  });

  test('the export button downloads exactly what is filtered', () => {
    const { node, exportCsv } = mountPanel([row({ id: '1' }), row({ id: '2', platform: 'facebook' })], { from: '', to: '', platform: 'facebook', account: '', campaign: '', status: 'all', query: '' });
    expect(node.querySelectorAll('[data-history-row]')).toHaveLength(1);
    node.querySelector('button[data-action="export-csv"]').click();
    expect(exportCsv).toHaveBeenCalledTimes(1);
    const [name, text] = exportCsv.mock.calls[0];
    expect(name).toMatch(/^smartvideo-publishing-history-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(text.split('\r\n').filter(Boolean)).toHaveLength(2); // header + the one facebook row
    expect(text).toContain('facebook');
  });

  test('changing a filter updates the shared filters and asks the page to redraw', () => {
    const { node, onChange, filters } = mountPanel([row()]);
    const sel = node.querySelector('select[data-filter="history-platform"]');
    sel.value = 'tiktok';
    sel.dispatchEvent(new Event('change'));
    expect(filters.platform).toBe('tiktok');
    expect(onChange).toHaveBeenCalled();
  });

  test('says so when nothing has been scheduled or nothing matches', () => {
    expect(mountPanel([]).node.textContent).toContain('Nothing has been scheduled yet');
    expect(mountPanel([row()], { from: '', to: '', platform: 'tiktok', account: '', campaign: '', status: 'all', query: '' }).node.textContent).toContain('No posts match');
    expect(mountPanel([]).node.querySelector('button[data-action="export-csv"]').disabled).toBe(true);
  });

  test('keeps at most 200 rows on screen and says where the rest is', () => {
    const many = Array.from({ length: 230 }, (_, i) => row({ id: `p${i}`, run_at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(), published_at: null, status: 'scheduled' }));
    const { node } = mountPanel(many);
    expect(node.querySelectorAll('[data-history-row]')).toHaveLength(200);
    expect(node.textContent).toContain('Showing the newest 200 of 230');
  });
});

describe('Scheduler page wiring', () => {
  let page;
  const button = (text) => [...page.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
  beforeEach(() => {
    vi.clearAllMocks();
    h.listScheduledPosts.mockResolvedValue([]);
    h.getScheduleState.mockResolvedValue({ authorized: true, paused: false });
    h.loadGenerationHistory.mockResolvedValue(LIBRARY);
    h.listAccounts.mockResolvedValue(ACCOUNTS);
  });
  afterEach(() => { document.body.replaceChildren(); });

  test('the Schedule tab has a Bulk schedule button that opens the dialog', async () => {
    page = SmartVideoScheduler();
    document.body.appendChild(page);
    await settle();
    button('Schedule').click();
    await settle();
    const bulk = page.querySelector('button[data-action="bulk-schedule"]');
    expect(bulk).toBeTruthy();
    bulk.click();
    await settle();
    expect(document.querySelector('[data-dialog="bulk-schedule"]')).toBeTruthy();
    document.querySelector('button[data-action="close"]').click();
    expect(document.querySelector('[data-dialog="bulk-schedule"]')).toBeNull();
  });

  test('there is a History tab between Schedule and Analytics', async () => {
    page = SmartVideoScheduler();
    document.body.appendChild(page);
    await settle();
    const tabs = [...page.querySelectorAll('button')].map((b) => b.textContent.trim()).filter((t) => ['Calendar', 'Schedule', 'History', 'Analytics'].includes(t));
    expect(tabs).toEqual(['Calendar', 'Schedule', 'History', 'Analytics']);
    button('History').click();
    await settle();
    expect(page.querySelector('[data-role="history"]')).toBeTruthy();
  });
});
