// The Smart Video Scheduler calendar and queue as rendered in the browser: views, navigation, filters, the detail panel, every
// action, drag-and-drop rescheduling and time zones. The network layer (socialSchedule.js) is mocked, so these tests prove what the
// page ASKS the server to do; the database rules themselves are covered by supabase/tests/78_scheduler_queue_actions_assertions.sql.

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({
  listScheduledPosts: vi.fn(),
  cancelScheduledPost: vi.fn(),
  rescheduleScheduledPost: vi.fn(),
  updateScheduledPost: vi.fn(),
  publishScheduledPostNow: vi.fn(),
  duplicateScheduledPost: vi.fn(),
  resolveUnknownPost: vi.fn(),
  retryFailedPost: vi.fn(),
  authorizeScheduling: vi.fn(),
  getPreviewUrls: vi.fn(),
  getScheduleState: vi.fn(),
  openSocialPublish: vi.fn(),
}));

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../lib/thumbnails.js', () => ({ createHeroSection: vi.fn(() => null) }));
vi.mock('../lib/socialPublishHelpers.js', () => ({ openSocialPublish: h.openSocialPublish }));
vi.mock('../lib/socialSchedule.js', () => ({
  browserTimeZone: () => 'UTC',
  listScheduledPosts: h.listScheduledPosts,
  cancelScheduledPost: h.cancelScheduledPost,
  rescheduleScheduledPost: h.rescheduleScheduledPost,
  updateScheduledPost: h.updateScheduledPost,
  publishScheduledPostNow: h.publishScheduledPostNow,
  duplicateScheduledPost: h.duplicateScheduledPost,
  resolveUnknownPost: h.resolveUnknownPost,
  retryFailedPost: h.retryFailedPost,
  authorizeScheduling: h.authorizeScheduling,
  getPreviewUrls: h.getPreviewUrls,
  getScheduleState: h.getScheduleState,
  STATUS_LABELS: {
    draft: 'Draft', scheduled: 'Scheduled', retry_scheduled: 'Retry scheduled', publishing: 'Publishing…', processing: 'Publishing…',
    submitted: 'Submitted', published: 'Published', failed: 'Failed', cancelled: 'Cancelled',
    authorization_required: 'Authorization required', outcome_unknown: 'Outcome unknown',
  },
}));

import { SmartVideoScheduler } from '../components/SmartVideoScheduler.js';

const post = (over = {}) => ({
  id: 'p1', post_id: 'a', platform: 'youtube', account_id: 11, status: 'scheduled', error: null, error_code: null, result: {},
  attempts: 0, max_attempts: 3, media_type: 'video', media_url: 'https://cdn.example.com/launch.mp4', thumbnail_url: null,
  run_at: '2026-12-11T09:00:00.000Z', payload: { title: 'Launch video', caption: 'Big news' }, ...over,
});

const flush = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { await flush(); await flush(); await flush(); };

describe('SmartVideoScheduler calendar', () => {
  let page;
  const q = (sel) => page.querySelector(sel);
  const qa = (sel) => [...page.querySelectorAll(sel)];
  const button = (text) => qa('button').find((b) => b.textContent.trim() === text);
  const mount = async () => {
    page = SmartVideoScheduler();
    document.body.appendChild(page);
    await settle();
    return page;
  };
  const chip = (id) => q(`button[data-post-id="${id}"]`);
  const view = (name) => { q(`button[data-view="${name}"]`).click(); };
  const openDetail = async (id) => { chip(id).click(); await settle(); return q('[data-panel="post-detail"]'); };
  const detailButton = (action) => q(`[data-panel="post-detail"] button[data-action="${action}"]`);
  const setValue = (input, value) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-11T12:00:00Z'));
    localStorage.clear();
    localStorage.setItem('smartvideo.scheduler.prefs', JSON.stringify({ tz: 'UTC', view: 'month' }));
    h.listScheduledPosts.mockResolvedValue([]);
    h.cancelScheduledPost.mockResolvedValue({});
    h.rescheduleScheduledPost.mockResolvedValue({});
    h.updateScheduledPost.mockResolvedValue({});
    h.publishScheduledPostNow.mockResolvedValue({});
    h.duplicateScheduledPost.mockResolvedValue({ target_id: 'draft1', post_id: 'b' });
    h.resolveUnknownPost.mockResolvedValue({});
    h.retryFailedPost.mockResolvedValue({});
    h.authorizeScheduling.mockResolvedValue({});
    h.getPreviewUrls.mockResolvedValue({});
    h.getScheduleState.mockResolvedValue({ authorized: true, paused: false });
  });
  afterEach(() => { page?.remove(); vi.useRealTimers(); });

  describe('views and navigation', () => {
    test('opens on the month of today with a chip on the right day', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      expect(q('[data-role="calendar-title"]').textContent).toBe('December 2026');
      expect(q('[data-day="2026-12-11"]').querySelector('[data-post-id="p1"]')).toBeTruthy();
      expect(qa('[data-view="month"] [data-day]')).toHaveLength(42);
    });

    test('previous, next and today move through months', async () => {
      await mount();
      q('[data-nav="next"]').click();
      expect(q('[data-role="calendar-title"]').textContent).toBe('January 2027');
      q('[data-nav="prev"]').click();
      q('[data-nav="prev"]').click();
      expect(q('[data-role="calendar-title"]').textContent).toBe('November 2026');
      q('[data-nav="today"]').click();
      expect(q('[data-role="calendar-title"]').textContent).toBe('December 2026');
    });

    test('week view shows seven days of hour slots and a post sits in its hour', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      view('week');
      expect(q('[data-role="calendar-title"]').textContent).toMatch(/Dec 6.*Dec 12, 2026/);
      expect(qa('[data-view="week"] [data-hour]')).toHaveLength(7 * 24);
      expect(q('[data-day="2026-12-11"][data-hour="9"]').querySelector('[data-post-id="p1"]')).toBeTruthy();
    });

    test('day view shows one day and the heading is the full date', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      view('day');
      expect(q('[data-role="calendar-title"]').textContent).toBe('Friday, December 11, 2026');
      expect(qa('[data-view="day"] [data-hour]')).toHaveLength(24);
      q('[data-nav="next"]').click();
      expect(q('[data-role="calendar-title"]').textContent).toBe('Saturday, December 12, 2026');
    });

    test('clicking a day number or "+N more" opens that day', async () => {
      h.listScheduledPosts.mockResolvedValue([1, 2, 3, 4, 5].map((n) => post({ id: `m${n}`, run_at: `2026-12-11T0${n}:00:00.000Z` })));
      await mount();
      const more = button('+2 more');
      expect(more).toBeTruthy();
      more.click();
      expect(q('[data-view="day"]')).toBeTruthy();
      expect(q('[data-role="calendar-title"]').textContent).toContain('December 11');
    });

    test('queue lists posts by day with status, attempts and a plain-language problem', async () => {
      h.listScheduledPosts.mockResolvedValue([
        post(),
        post({ id: 'f', status: 'failed', error_code: 'insufficient_credits', error: 'RAW', attempts: 1, payload: { title: 'Broken one' }, run_at: '2026-12-12T10:00:00.000Z' }),
      ]);
      await mount();
      view('list');
      expect(q('[data-view="list"]')).toBeTruthy();
      expect(page.textContent).toContain('Friday, December 11, 2026');
      expect(page.textContent).toContain('Broken one');
      expect(page.textContent).toContain('Your MuAPI balance was too low.');
      expect(page.textContent).not.toContain('RAW');
      expect(page.textContent).toContain('attempt 1/3');
      expect(q('[data-post-id="f"] button[data-action="retry"]')).toBeTruthy();
    });

    test('the chosen view is remembered', async () => {
      await mount();
      view('week');
      expect(JSON.parse(localStorage.getItem('smartvideo.scheduler.prefs')).view).toBe('week');
    });

    test('"+ New post" opens the publish window in schedule mode and a scheduled post reloads the calendar', async () => {
      await mount();
      q('button[data-action="new-post"]').click();
      expect(h.openSocialPublish).toHaveBeenCalledWith(expect.objectContaining({ mode: 'schedule' }));
      h.listScheduledPosts.mockResolvedValue([post()]);
      h.openSocialPublish.mock.calls[0][0].onScheduled({});
      await settle();
      expect(chip('p1')).toBeTruthy();
    });
  });

  describe('filters and search', () => {
    const posts = () => [
      post({ id: 'y', platform: 'youtube', account_id: 11, payload: { title: 'Launch video' } }),
      post({ id: 't', platform: 'tiktok', account_id: 22, payload: { title: 'Summer sale' }, media_url: 'https://cdn.example.com/other.mp4' }),
      post({ id: 'i', platform: 'instagram', account_id: 33, status: 'failed', payload: { caption: 'Behind the scenes' }, media_url: 'https://cdn.example.com/other.mp4' }),
      post({ id: 'c', status: 'cancelled', payload: { title: 'Cancelled one' } }),
    ];

    test('cancelled posts are hidden; a platform chip narrows the calendar', async () => {
      h.listScheduledPosts.mockResolvedValue(posts());
      await mount();
      expect(chip('c')).toBeNull();
      expect(chip('y')).toBeTruthy();
      q('button[data-platform="tiktok"]').click();
      expect(chip('t')).toBeTruthy();
      expect(chip('y')).toBeNull();
      expect(q('button[data-platform="tiktok"]').getAttribute('aria-pressed')).toBe('true');
    });

    test('filter by account and by status', async () => {
      h.listScheduledPosts.mockResolvedValue(posts());
      await mount();
      setValue(q('select[data-filter="account"]'), '33');
      expect(chip('i')).toBeTruthy();
      expect(chip('y')).toBeNull();
      setValue(q('select[data-filter="account"]'), '');
      setValue(q('select[data-filter="status"]'), 'attention');
      expect(chip('i')).toBeTruthy();
      expect(chip('t')).toBeNull();
    });

    test('search matches title, caption and file name and keeps focus in the box', async () => {
      h.listScheduledPosts.mockResolvedValue(posts());
      await mount();
      const box = q('input[data-filter="query"]');
      box.focus();
      setValue(box, 'behind');
      expect(chip('i')).toBeTruthy();
      expect(chip('y')).toBeNull();
      expect(q('input[data-filter="query"]')).toBe(box);
      setValue(box, 'launch.mp4');
      expect(chip('y')).toBeTruthy();
      expect(chip('t')).toBeNull();
    });

    test('an empty search result in the queue says so', async () => {
      h.listScheduledPosts.mockResolvedValue(posts());
      await mount();
      view('list');
      setValue(q('input[data-filter="query"]'), 'zzzz');
      expect(page.textContent).toContain('No posts match your filters');
    });
  });

  describe('time zones', () => {
    test('the same post moves to the next day when the display zone is east of UTC', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ run_at: '2026-12-11T20:00:00.000Z' })]);
      await mount();
      expect(q('[data-day="2026-12-11"]').querySelector('[data-post-id="p1"]')).toBeTruthy();
      setValue(q('select[data-filter="tz"]'), 'Asia/Tokyo');
      expect(q('[data-day="2026-12-12"]').querySelector('[data-post-id="p1"]')).toBeTruthy();
      expect(q('[data-day="2026-12-11"]').querySelector('[data-post-id="p1"]')).toBeNull();
      expect(JSON.parse(localStorage.getItem('smartvideo.scheduler.prefs')).tz).toBe('Asia/Tokyo');
    });
  });

  describe('detail panel and actions', () => {
    test('opens with the title, status, time in the chosen zone and UTC', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      const panel = await openDetail('p1');
      expect(panel.textContent).toContain('Launch video');
      expect(panel.textContent).toContain('Scheduled');
      expect(panel.textContent).toMatch(/Dec 11, 2026, 9:00 AM/);
      expect(panel.textContent).toContain('2026-12-11 09:00:00 UTC');
      expect(panel.querySelector('video')).toBeTruthy();
      panel.querySelector('button[aria-label="Close details"]').click();
      expect(q('[data-panel="post-detail"]')).toBeNull();
    });

    test('a post being published offers no actions', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ status: 'processing' })]);
      await mount();
      const panel = await openDetail('p1');
      expect(panel.querySelectorAll('button[data-action]')).toHaveLength(0);
      expect(panel.textContent).toContain('cannot be changed right now');
    });

    test('cancel asks first, then calls the server and shows the result', async () => {
      h.listScheduledPosts.mockResolvedValueOnce([post()]).mockResolvedValue([post({ status: 'cancelled' })]);
      await mount();
      await openDetail('p1');
      detailButton('cancel').click();
      expect(h.cancelScheduledPost).not.toHaveBeenCalled();
      expect(q('[data-panel="post-detail"]').textContent).toContain('Cancel this scheduled post?');
      detailButton('confirm-cancel').click();
      await settle();
      expect(h.cancelScheduledPost).toHaveBeenCalledWith('p1');
      expect(q('[data-panel="post-detail"]').textContent).toContain('Post cancelled.');
      expect(q('[data-panel="post-detail"]').textContent).toContain('Cancelled');
    });

    test('edit sends only the fields that changed', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      await openDetail('p1');
      detailButton('edit').click();
      const title = q('[data-panel="post-detail"] input[type="text"]');
      expect(title.value).toBe('Launch video');
      setValue(title, 'Renamed video');
      detailButton('save-edit').click();
      await settle();
      expect(h.updateScheduledPost).toHaveBeenCalledWith('p1', { title: 'Renamed video' });
    });

    test('edit refuses to save when nothing changed', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      await openDetail('p1');
      detailButton('edit').click();
      detailButton('save-edit').click();
      await settle();
      expect(h.updateScheduledPost).not.toHaveBeenCalled();
      expect(q('[data-panel="post-detail"]').textContent).toContain('There is nothing to change.');
    });

    test('an Instagram post edits its caption', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ platform: 'instagram', payload: { caption: 'Old caption' } })]);
      await mount();
      await openDetail('p1');
      detailButton('edit').click();
      setValue(q('[data-panel="post-detail"] textarea'), 'New caption');
      detailButton('save-edit').click();
      await settle();
      expect(h.updateScheduledPost).toHaveBeenCalledWith('p1', { caption: 'New caption' });
    });

    test('reschedule reads the time in the display zone', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      await openDetail('p1');
      detailButton('reschedule').click();
      const input = q('[data-panel="post-detail"] input[type="datetime-local"]');
      expect(input.value).toBe('2026-12-11T09:00');
      setValue(input, '2026-12-15T14:30');
      detailButton('save-reschedule').click();
      await settle();
      expect(h.rescheduleScheduledPost).toHaveBeenCalledTimes(1);
      const [id, when] = h.rescheduleScheduledPost.mock.calls[0];
      expect(id).toBe('p1');
      expect(when.toISOString()).toBe('2026-12-15T14:30:00.000Z');
    });

    test('publish now confirms, mentions the cost, and calls the server', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      await openDetail('p1');
      detailButton('publish_now').click();
      expect(q('[data-panel="post-detail"]').textContent).toContain('charged to you');
      detailButton('confirm-publish').click();
      await settle();
      expect(h.publishScheduledPostNow).toHaveBeenCalledWith('p1');
      expect(q('[data-panel="post-detail"]').textContent).toContain('within about a minute');
    });

    test('publish now says so when scheduled publishing is paused', async () => {
      h.getScheduleState.mockResolvedValue({ authorized: true, paused: true });
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      expect(q('[data-banner="paused"]')).toBeTruthy();
      await openDetail('p1');
      detailButton('publish_now').click();
      detailButton('confirm-publish').click();
      await settle();
      expect(q('[data-panel="post-detail"]').textContent).toContain('paused right now');
    });

    test('copy to draft creates a draft and opens it', async () => {
      h.listScheduledPosts.mockResolvedValueOnce([post()]).mockResolvedValue([post(), post({ id: 'draft1', post_id: 'b', status: 'draft' })]);
      await mount();
      await openDetail('p1');
      detailButton('duplicate').click();
      await settle();
      expect(h.duplicateScheduledPost).toHaveBeenCalledWith('p1');
      const panel = q('[data-panel="post-detail"]');
      expect(panel.textContent).toContain('Copied to a draft');
      expect(panel.textContent).toContain('Draft');
      expect(detailButton('reschedule').textContent).toBe('Schedule');
      expect(detailButton('delete')).toBeTruthy();
    });

    test('a failed action shows the server message and refreshes the post', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      h.rescheduleScheduledPost.mockRejectedValue(new Error('This post has already started publishing.'));
      await mount();
      await openDetail('p1');
      detailButton('reschedule').click();
      detailButton('save-reschedule').click();
      await settle();
      expect(q('[data-panel="post-detail"]').textContent).toContain('This post has already started publishing.');
      expect(h.listScheduledPosts.mock.calls.length).toBeGreaterThan(1);
    });

    test('authorization required: banner and reconnect', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ status: 'authorization_required', error_code: 'authorization_revoked' })]);
      await mount();
      expect(q('[data-banner="authorization"]').textContent).toContain('1 post needs you to reconnect');
      const panel = await openDetail('p1');
      expect(panel.textContent).toContain('Automatic publishing was turned off.');
      expect(detailButton('publish_now')).toBeNull();
      detailButton('reconnect').click();
      await settle();
      expect(h.authorizeScheduling).toHaveBeenCalledTimes(1);
    });

    test('a retryable failure can be retried; a rejection cannot', async () => {
      h.listScheduledPosts.mockResolvedValue([
        post({ id: 'r', status: 'failed', error_code: 'rate_limited' }),
        post({ id: 'x', status: 'failed', error_code: 'rejected', run_at: '2026-12-12T09:00:00.000Z' }),
      ]);
      await mount();
      await openDetail('x');
      expect(detailButton('retry')).toBeNull();
      await openDetail('r');
      detailButton('retry').click();
      await settle();
      expect(h.retryFailedPost).toHaveBeenCalledWith('r');
    });

    test('unknown outcome: only the owner can resolve it, and "not published" asks nothing to be re-sent', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ status: 'outcome_unknown', error_code: 'outcome_unknown' })]);
      await mount();
      const panel = await openDetail('p1');
      expect(panel.textContent).toContain('never re-sent automatically');
      for (const bad of ['retry', 'publish_now', 'reschedule', 'edit', 'cancel']) expect(detailButton(bad)).toBeNull();
      detailButton('resolve').click();
      expect(q('[data-panel="post-detail"]').textContent).toContain('Nothing is sent until you schedule it again');
      detailButton('resolve-not-published').click();
      await settle();
      expect(h.resolveUnknownPost).toHaveBeenCalledWith('p1', 'not_published', undefined);
    });

    test('unknown outcome: "published" can include the link', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ status: 'outcome_unknown', error_code: 'outcome_unknown' })]);
      await mount();
      await openDetail('p1');
      detailButton('resolve').click();
      setValue(q('[data-panel="post-detail"] input[type="text"]'), 'https://youtube.com/watch?v=abc');
      detailButton('resolve-published').click();
      await settle();
      expect(h.resolveUnknownPost).toHaveBeenCalledWith('p1', 'published', 'https://youtube.com/watch?v=abc');
    });

    test('other destinations of the same post are listed with their own results', async () => {
      h.listScheduledPosts.mockResolvedValue([
        post(),
        post({ id: 'p2', platform: 'instagram', account_id: 12, status: 'published', result: { output: { url: 'https://instagram.com/p/abc' } } }),
      ]);
      await mount();
      const panel = await openDetail('p1');
      expect(panel.querySelectorAll('[data-destination]')).toHaveLength(2);
      expect(panel.querySelector('a[href="https://instagram.com/p/abc"]')).toBeTruthy();
    });

    test('published posts link to the post and cannot be changed', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ status: 'published', result: { output: { url: 'https://youtube.com/watch?v=abc' } } })]);
      await mount();
      const panel = await openDetail('p1');
      expect(panel.querySelector('a[href="https://youtube.com/watch?v=abc"]')).toBeTruthy();
      for (const a of ['edit', 'reschedule', 'cancel', 'publish_now']) expect(detailButton(a)).toBeNull();
    });
  });

  describe('drag and drop rescheduling', () => {
    const dt = () => { const store = {}; return { setData: (k, v) => { store[k] = v; }, getData: (k) => store[k], effectAllowed: '', dropEffect: '' }; };
    const fire = (node, type, dataTransfer) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      e.dataTransfer = dataTransfer;
      node.dispatchEvent(e);
      return e;
    };
    const drag = (id, target) => {
      const d = dt();
      fire(chip(id), 'dragstart', d);
      const over = fire(target, 'dragover', d);
      fire(target, 'drop', d);
      fire(chip(id), 'dragend', d);
      return over;
    };

    test('dropping on another day saves the new time on the server, keeping the time of day', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      expect(chip('p1').draggable).toBe(true);
      const over = drag('p1', q('[data-day="2026-12-18"]'));
      expect(over.defaultPrevented).toBe(true);
      await settle();
      expect(h.rescheduleScheduledPost).toHaveBeenCalledTimes(1);
      const [id, when] = h.rescheduleScheduledPost.mock.calls[0];
      expect(id).toBe('p1');
      expect(when.toISOString()).toBe('2026-12-18T09:00:00.000Z');
      expect(h.listScheduledPosts.mock.calls.length).toBeGreaterThan(1); // reloaded from the server, not just redrawn
      expect(q('[data-banner="notice"]').textContent).toContain('Moved to');
    });

    test('in the week view the drop sets the hour and keeps the minutes', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ run_at: '2026-12-11T09:25:00.000Z' })]);
      await mount();
      view('week');
      drag('p1', q('[data-day="2026-12-09"][data-hour="15"]'));
      await settle();
      expect(h.rescheduleScheduledPost.mock.calls[0][1].toISOString()).toBe('2026-12-09T15:25:00.000Z');
    });

    test('dropping in a zone east of UTC keeps the local wall-clock time', async () => {
      localStorage.setItem('smartvideo.scheduler.prefs', JSON.stringify({ tz: 'Europe/Berlin', view: 'month' }));
      h.listScheduledPosts.mockResolvedValue([post({ run_at: '2026-03-28T08:00:00.000Z' })]); // 09:00 CET
      await mount();
      q('[data-nav="prev"]').click(); q('[data-nav="prev"]').click(); q('[data-nav="prev"]').click(); q('[data-nav="prev"]').click();
      q('[data-nav="prev"]').click(); q('[data-nav="prev"]').click(); q('[data-nav="prev"]').click(); q('[data-nav="prev"]').click();
      expect(q('[data-role="calendar-title"]').textContent).toBe('April 2026'.replace('April', 'April'));
      q('[data-nav="prev"]').click();
      expect(q('[data-role="calendar-title"]').textContent).toBe('March 2026');
      drag('p1', q('[data-day="2026-03-29"]')); // the day the clocks go forward
      await settle();
      expect(h.rescheduleScheduledPost.mock.calls[0][1].toISOString()).toBe('2026-03-29T07:00:00.000Z'); // still 09:00 local
    });

    test('a failed move shows the server answer and reloads the real schedule', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      h.rescheduleScheduledPost.mockRejectedValue(new Error('Pick a time at least 60 seconds in the future.'));
      await mount();
      drag('p1', q('[data-day="2026-12-11"]'));
      await settle();
      expect(q('[data-banner="notice"]').textContent).toContain('at least 60 seconds');
      expect(chip('p1')).toBeTruthy();
    });

    test('posts that are publishing, finished or unknown cannot be dragged', async () => {
      h.listScheduledPosts.mockResolvedValue(['processing', 'submitted', 'published', 'failed', 'outcome_unknown', 'authorization_required'].map((status, i) =>
        post({ id: `s${i}`, status, run_at: `2026-12-1${i}T09:00:00.000Z` })));
      await mount();
      for (let i = 0; i < 6; i += 1) expect(chip(`s${i}`).draggable).toBe(false);
    });

    test('a drag that ends elsewhere changes nothing', async () => {
      h.listScheduledPosts.mockResolvedValue([post()]);
      await mount();
      const d = dt();
      fire(chip('p1'), 'dragstart', d);
      fire(chip('p1'), 'dragend', d);
      await settle();
      expect(h.rescheduleScheduledPost).not.toHaveBeenCalled();
    });
  });

  describe('previews', () => {
    test('uploaded files are previewed through short-lived links, never a stored path', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ media_url: null, has_stored_media: true, media_type: 'video' })]);
      h.getPreviewUrls.mockResolvedValue({ p1: { media_url: 'https://signed.example.com/v.mp4?token=abc', thumbnail_url: 'https://signed.example.com/t.jpg?token=abc' } });
      await mount();
      view('day');
      view('week'); view('day');
      await settle();
      expect(h.getPreviewUrls).toHaveBeenCalledWith(['p1']);
      expect(h.getPreviewUrls).toHaveBeenCalledTimes(1);
      const img = q('[data-view="day"] img');
      expect(img.getAttribute('src')).toBe('https://signed.example.com/t.jpg?token=abc');
    });

    test('a failing preview request never breaks the calendar', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ media_url: null, has_stored_media: true })]);
      h.getPreviewUrls.mockRejectedValue(new Error('nope'));
      await mount();
      expect(chip('p1')).toBeTruthy();
    });

    test('a published video whose custom thumbnail failed shows the thumbnail warning on its own', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ status: 'published', error: null, error_code: null, result: { thumbnail: 'failed: 400' }, post_url: 'https://youtu.be/abc' })]);
      await mount();
      const panel = await openDetail('p1');
      expect(panel.textContent).toContain('thumbnail was not applied');
    });

    test('unsafe media links are never used as a source', async () => {
      h.listScheduledPosts.mockResolvedValue([post({ media_url: 'javascript:alert(1)', thumbnail_url: 'data:text/html,<script>' })]);
      await mount();
      const panel = await openDetail('p1');
      expect(panel.querySelector('video')).toBeNull();
      expect(panel.querySelector('img')).toBeNull();
    });
  });

  describe('safety and other tabs', () => {
    test('titles, captions and errors are rendered as text, never as HTML', async () => {
      h.listScheduledPosts.mockResolvedValue([
        post({ payload: { title: '<img src=x onerror="window.__pwned=1">', caption: '<b>bold</b>' } }),
        post({ id: 'f', status: 'failed', error_code: 'weird', error: '<script>window.__pwned=1</script>', run_at: '2026-12-12T09:00:00.000Z' }),
      ]);
      await mount();
      view('list');
      expect(q('img')).toBeNull();
      expect(q('script')).toBeNull();
      expect(page.textContent).toContain('<img src=x');
      expect(window.__pwned).toBeUndefined();
    });

    test('a load error is shown instead of an empty calendar', async () => {
      h.listScheduledPosts.mockRejectedValue(new Error('Could not load scheduled posts.'));
      await mount();
      expect(page.textContent).toContain('Could not load your schedule');
    });

    test('the Schedule tab offers the publish window and analytics report real counts', async () => {
      h.listScheduledPosts.mockResolvedValue([post(), post({ id: 'b', status: 'published' }), post({ id: 'c', status: 'failed' })]);
      await mount();
      button('Schedule').click();
      button('Schedule a post').click();
      expect(h.openSocialPublish).toHaveBeenCalledWith(expect.objectContaining({ mode: 'schedule' }));
      button('Analytics').click();
      const text = page.textContent;
      expect(text).toMatch(/1\s*Scheduled/);
      expect(text).toMatch(/1\s*Published/);
      expect(text).toMatch(/1\s*Failed/);
      expect(text).toMatch(/3\s*Total/);
    });
  });
});
