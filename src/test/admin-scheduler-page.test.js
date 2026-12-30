// The admin scheduler page as rendered in the browser. The network is a fake, so these tests prove what the page ASKS the server
// to do (only look, pause and resume), what it shows, and that nothing the server sends is ever inserted as HTML.

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { AdminSchedulerPage, formatAge, formatDuration } from '../components/AdminSchedulerPage.js';

const NOW = new Date('2026-12-30T12:00:00Z');
const ago = (s) => new Date(NOW.getTime() - s * 1000).toISOString();
const report = (over = {}) => ({
  ok: true,
  overview: {
    generated_at: ago(2),
    scheduler: { paused: false, paused_reason: null, paused_by: null, paused_at: null, legacy_netlify_worker_enabled: false },
    worker: { cron_job_active: true, last_run_at: ago(60), last_ok_run_at: ago(60), last_error_at: ago(7200), last_error: 'run_failed', runs_24h: 40, errors_24h: 1, avg_duration_ms_24h: 1500, max_duration_ms_24h: 3200, runs_30d: 900 },
    queue: { total: 20, due_now: 2, overdue_5m: 0, in_flight: 1, stuck: 0, retrying: 1, outcome_unknown: 1, authorization_required: 2, failed_24h: 3, published_24h: 11, upcoming: 5 },
    owners: { with_pending: 4, max_pending: 12 },
    errors_24h: [{ code: 'rejected', count: 2 }, { code: 'insufficient_credits', count: 1 }],
    keys: { stored: 3, revoked: 1 },
  },
  problems: [{ id: 'p1', platform: 'youtube', status: 'outcome_unknown', error_code: 'outcome_unknown', attempts: 1, updated_at: ago(600), owner: 'user_alp…', message: 'Publishing was interrupted.' }],
  alerts: [{ id: 'outcome_unknown', level: 'warning', message: '1 post has an unknown outcome.' }],
  usage: { worker_runs_30d: 900, worker_runs_max_per_month: 43200, media_objects: 4, media_megabytes: 5 },
  ...over,
});
const withScheduler = (over) => { const r = report(); r.overview.scheduler = { ...r.overview.scheduler, ...over }; return r; };

const flush = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { for (let i = 0; i < 5; i += 1) await flush(); };

describe('AdminSchedulerPage', () => {
  let page;
  let calls;
  const q = (s) => page.querySelector(s);
  const qa = (s) => [...page.querySelectorAll(s)];
  const mount = async (reply, over = {}) => {
    calls = [];
    const fetchImpl = vi.fn(async (url, init = {}) => {
      calls.push({ url, init });
      const r = typeof reply === 'function' ? reply(init) : reply;
      return { ok: r.status === 200, status: r.status, json: async () => r.body };
    });
    page = AdminSchedulerPage({ fetchImpl, getToken: async () => 'tok', now: () => NOW, refreshMs: 0, ...over });
    document.body.appendChild(page);
    await settle();
    return fetchImpl;
  };
  afterEach(() => { page?.stop?.(); document.body.replaceChildren(); });

  test('shows one plain line to anyone who is not an admin, and nothing about what is here', async () => {
    for (const status of [401, 403, 500]) {
      await mount({ status, body: { ok: false } });
      expect(page.textContent.trim()).toBe('This page is not available.');
      document.body.replaceChildren();
    }
  });

  test('shows the same line with no sign-in, without calling the server', async () => {
    const f = await mount({ status: 200, body: report() }, { getToken: async () => null });
    expect(page.textContent.trim()).toBe('This page is not available.');
    expect(f).not.toHaveBeenCalled();
  });

  test('a network failure shows the same line', async () => {
    page = AdminSchedulerPage({ fetchImpl: async () => { throw new Error('offline'); }, getToken: async () => 'tok', now: () => NOW, refreshMs: 0 });
    document.body.appendChild(page);
    await settle();
    expect(page.textContent.trim()).toBe('This page is not available.');
  });

  test('reads the report with the signed-in token and nothing else', async () => {
    await mount({ status: 200, body: report() });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/admin/scheduler');
    expect(calls[0].init.method).toBe('GET');
    expect(calls[0].init.headers.Authorization).toBe('Bearer tok');
    expect(calls[0].init.body).toBeUndefined();
  });

  test('shows the queue numbers, the worker, the error codes and the problems', async () => {
    await mount({ status: 200, body: report() });
    const text = page.textContent;
    expect(q('[data-role="state"]').textContent).toContain('Running');
    for (const label of ['Due now', 'Overdue 5+ min', 'In flight', 'Stuck', 'Outcome unknown', 'Needs reconnect', 'Failed (24 h)', 'Published (24 h)']) expect(text).toContain(label);
    expect(text).toContain('Active'); // cron job
    expect(text).toContain('1 min ago'); // last run
    expect(text).toContain('1.5 s / 3.2 s');
    expect(text).toContain('run_failed');
    expect(text).toContain('insufficient_credits');
    expect(q('[data-problem="p1"]').textContent).toContain('outcome unknown');
    expect(q('[data-problem="p1"]').textContent).toContain('user_alp…');
    expect(q('[data-problem="p1"]').textContent).not.toContain('Publishing was interrupted.');
    expect(text).toContain('900 (at most 43,200 a month');
    expect(text).toContain('4 files, 5 MB');
    expect(text).toContain('3 active, 1 revoked');
  });

  test('a failure message is never shown, even if the server sent one', async () => {
    const r = report();
    r.problems = [{ id: 'p9', platform: 'youtube', status: 'failed', error_code: 'rejected', attempts: 1, updated_at: ago(30), owner: 'user_alp…', message: 'Rejected caption "Grand opening Saturday" for https://cdn.example.com/a.mp4' }];
    await mount({ status: 200, body: r });
    expect(q('[data-problem="p9"]').textContent).toContain('rejected');
    expect(page.textContent).not.toContain('Grand opening');
    expect(page.textContent).not.toContain('cdn.example.com');
  });

  test('lists the alerts the server worked out', async () => {
    await mount({ status: 200, body: report({ alerts: [{ id: 'two_workers', level: 'critical', message: 'Two workers.' }, { id: 'reconnect', level: 'info', message: '2 waiting.' }] }) });
    expect(qa('[data-alert]').map((a) => a.dataset.alert)).toEqual(['two_workers', 'reconnect']);
    await mount({ status: 200, body: report({ alerts: [] }) });
    expect(page.querySelector('[data-role="alerts"]').textContent).toContain('Nothing needs attention.');
  });

  test('there is no way to retry, re-send or resolve a post from here', async () => {
    await mount({ status: 200, body: report() });
    const labels = qa('button').map((b) => b.textContent.trim().toLowerCase());
    expect(labels.filter((l) => /retry|re-send|resend|resolve|publish now|cancel post|delete/.test(l))).toEqual([]);
    expect(labels).toEqual(expect.arrayContaining(['refresh', 'pause publishing']));
  });

  test('every value from the server is shown as text, never as HTML', async () => {
    const evil = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>';
    const r = report();
    r.alerts = [{ id: 'x', level: 'warning', message: evil }];
    r.problems = [{ id: 'p', platform: evil, status: evil, error_code: evil, owner: evil, message: evil, attempts: 1, updated_at: ago(5) }];
    r.overview.worker.last_error = evil;
    r.overview.errors_24h = [{ code: evil, count: 1 }];
    r.overview.scheduler.paused = true;
    r.overview.scheduler.paused_reason = evil;
    await mount({ status: 200, body: r });
    expect(page.querySelector('img')).toBeNull();
    expect(page.querySelector('script')).toBeNull();
    expect(globalThis.__pwned).toBeUndefined();
    expect(page.textContent).toContain('<img src=x');
  });

  test('unknown alert levels and missing fields do not break the page', async () => {
    const r = report({ alerts: [{ id: 'z', level: 'weird', message: 'odd' }], problems: [{ id: 'n' }], usage: {} });
    r.overview.worker = {}; r.overview.queue = {}; r.overview.owners = {}; r.overview.keys = {}; r.overview.errors_24h = null;
    await mount({ status: 200, body: r });
    expect(page.textContent).toContain('Scheduler health');
    expect(page.textContent).toContain('Never'.toLowerCase());
  });

  describe('pausing and resuming', () => {
    test('pause asks for a reason first and sends nothing until it is at least 3 characters', async () => {
      const f = await mount({ status: 200, body: report() });
      q('button[data-action="pause-open"]').click();
      const confirm = q('button[data-action="pause-confirm"]');
      expect(confirm.disabled).toBe(true);
      const input = q('input[data-field="pause-reason"]');
      input.value = 'x'; input.dispatchEvent(new Event('input'));
      expect(confirm.disabled).toBe(true);
      input.value = 'MuAPI outage'; input.dispatchEvent(new Event('input'));
      expect(confirm.disabled).toBe(false);
      expect(f).toHaveBeenCalledTimes(1); // still only the first read
    });

    test('confirming sends the reason, then reloads the report', async () => {
      let paused = false;
      const f = await mount((init) => {
        if (init.method === 'POST') { paused = true; return { status: 200, body: { ok: true, scheduler: { paused: true } } }; }
        return { status: 200, body: withScheduler(paused ? { paused: true, paused_by: 'user_admin', paused_reason: 'MuAPI outage', paused_at: ago(1) } : {}) };
      });
      q('button[data-action="pause-open"]').click();
      const input = q('input[data-field="pause-reason"]');
      input.value = '  MuAPI outage  '; input.dispatchEvent(new Event('input'));
      q('button[data-action="pause-confirm"]').click();
      await settle();
      const post = calls.find((c) => c.init.method === 'POST');
      expect(JSON.parse(post.init.body)).toEqual({ action: 'pause', reason: 'MuAPI outage' });
      expect(post.init.headers.Authorization).toBe('Bearer tok');
      expect(f).toHaveBeenCalledTimes(3); // read, change, read again
      expect(q('[data-role="state"]').textContent).toContain('Paused by user_admin');
      expect(q('[data-role="state"]').textContent).toContain('MuAPI outage');
      expect(q('[data-role="notice"]').textContent).toBe('Scheduled publishing is paused.');
      expect(q('button[data-action="resume"]')).toBeTruthy();
      expect(q('button[data-action="pause-open"]')).toBeNull();
    });

    test('cancelling the pause form sends nothing', async () => {
      const f = await mount({ status: 200, body: report() });
      q('button[data-action="pause-open"]').click();
      q('button[data-action="pause-cancel"]').click();
      expect(q('[data-role="pause-form"]')).toBeNull();
      expect(f).toHaveBeenCalledTimes(1);
    });

    test('resume sends the action with no reason', async () => {
      let paused = true;
      await mount((init) => {
        if (init.method === 'POST') { paused = false; return { status: 200, body: { ok: true, scheduler: { paused: false } } }; }
        return { status: 200, body: withScheduler(paused ? { paused: true, paused_by: 'user_admin', paused_reason: 'incident' } : {}) };
      });
      q('button[data-action="resume"]').click();
      await settle();
      expect(JSON.parse(calls.find((c) => c.init.method === 'POST').init.body)).toEqual({ action: 'resume' });
      expect(q('[data-role="state"]').textContent).toContain('Running');
      expect(q('[data-role="notice"]').textContent).toBe('Scheduled publishing is running.');
    });

    test("a refusal (the old scheduler is still on) is shown in the server's own plain words", async () => {
      await mount((init) => init.method === 'POST'
        ? { status: 409, body: { ok: false, error: 'refused', message: 'The old Netlify scheduler is still enabled. Turn it off first.' } }
        : { status: 200, body: withScheduler({ paused: true, paused_reason: 'x' }) });
      q('button[data-action="resume"]').click();
      await settle();
      expect(q('[data-role="notice"]').textContent).toContain('still enabled');
      expect(q('[data-role="state"]').textContent).toContain('Paused');
    });

    test('a failed change says so and the state shown is whatever the server reports', async () => {
      await mount((init) => init.method === 'POST' ? { status: 502, body: { ok: false } } : { status: 200, body: report() });
      q('button[data-action="pause-open"]').click();
      const input = q('input[data-field="pause-reason"]');
      input.value = 'incident'; input.dispatchEvent(new Event('input'));
      q('button[data-action="pause-confirm"]').click();
      await settle();
      expect(q('[data-role="notice"]').textContent).toBe('The change could not be made.');
      expect(q('[data-role="state"]').textContent).toContain('Running');
    });

    test("a failed change keeps its own message even when the reload after it also fails", async () => {
      await mount((init) => init.method === 'POST'
        ? { status: 409, body: { ok: false, error: 'refused', message: 'The old Netlify scheduler is still enabled. Turn it off first.' } }
        : (calls.length > 2 ? { status: 500, body: null } : { status: 200, body: withScheduler({ paused: true, paused_reason: 'x' }) }));
      q('button[data-action="resume"]').click();
      await settle();
      expect(q('[data-role="notice"]').textContent).toContain('still enabled');
      expect(q('[data-role="notice"]').textContent).not.toContain('Could not refresh');
      expect(q('[data-role="refresh-warning"]').textContent).toContain('may be out of date');
    });

    test('a confirmed pause is shown even when the reload after it fails', async () => {
      await mount((init) => {
        if (init.method === 'POST') return { status: 200, body: { ok: true, scheduler: { paused: true, paused_reason: 'MuAPI outage', paused_at: ago(0), legacy_netlify_worker_enabled: false } } };
        return calls.length > 1 ? { status: 500, body: null } : { status: 200, body: report() };
      });
      q('button[data-action="pause-open"]').click();
      const input = q('input[data-field="pause-reason"]');
      input.value = 'MuAPI outage'; input.dispatchEvent(new Event('input'));
      q('button[data-action="pause-confirm"]').click();
      await settle();
      expect(q('[data-role="state"]').textContent).toContain('Paused');
      expect(q('[data-role="state"]').textContent).toContain('MuAPI outage');
      expect(q('button[data-action="resume"]')).toBeTruthy();
      expect(q('[data-role="notice"]').textContent).toBe('Scheduled publishing is paused.');
      expect(q('[data-role="refresh-warning"]').textContent).toContain('may be out of date');
    });

    test('a confirmed resume is shown even when the reload after it fails', async () => {
      await mount((init) => {
        if (init.method === 'POST') return { status: 200, body: { ok: true, scheduler: { paused: false, paused_reason: null, paused_at: null } } };
        return calls.length > 1 ? { status: 500, body: null } : { status: 200, body: withScheduler({ paused: true, paused_by: 'user_admin', paused_reason: 'x' }) };
      });
      q('button[data-action="resume"]').click();
      await settle();
      expect(q('[data-role="state"]').textContent).toContain('Running');
      expect(q('button[data-action="pause-open"]')).toBeTruthy();
      expect(q('[data-role="notice"]').textContent).toBe('Scheduled publishing is running.');
    });

    test('the stale-counts warning goes away once a reload works, and the action result stays', async () => {
      let reloadWorks = false;
      await mount((init) => {
        if (init.method === 'POST') return { status: 200, body: { ok: true, scheduler: { paused: false, paused_reason: null, paused_at: null } } };
        return calls.length > 1 && !reloadWorks ? { status: 500, body: null } : { status: 200, body: withScheduler({ paused: true, paused_by: 'user_admin', paused_reason: 'x' }) };
      });
      q('button[data-action="resume"]').click();
      await settle();
      expect(q('[data-role="refresh-warning"]')).toBeTruthy();
      reloadWorks = true;
      q('button[data-action="refresh"]').click();
      await settle();
      expect(q('[data-role="refresh-warning"]')).toBeNull();
      expect(q('[data-role="notice"]').textContent).toBe('Scheduled publishing is running.');
    });

    test('the reason box has an accessible name', async () => {
      await mount({ status: 200, body: report() });
      q('button[data-action="pause-open"]').click();
      expect(q('input[data-field="pause-reason"]').getAttribute('aria-label')).toBe('Reason for pausing publishing');
    });

    test('the buttons cannot be pressed twice while a change is in flight', async () => {
      let release;
      const gate = new Promise((r) => { release = r; });
      const f = vi.fn(async (url, init = {}) => {
        if (init.method === 'POST') { await gate; return { ok: true, status: 200, json: async () => ({ ok: true }) }; }
        return { ok: true, status: 200, json: async () => withScheduler({ paused: true, paused_reason: 'x' }) };
      });
      page = AdminSchedulerPage({ fetchImpl: f, getToken: async () => 'tok', now: () => NOW, refreshMs: 0 });
      document.body.appendChild(page);
      await settle();
      q('button[data-action="resume"]').click();
      await flush();
      q('button[data-action="resume"]').click();
      release();
      await settle();
      expect(f.mock.calls.filter(([, i]) => i?.method === 'POST')).toHaveLength(1);
    });
  });

  describe('refreshing', () => {
    test('the refresh button reads again and keeps what is shown if it fails', async () => {
      let fail = false;
      await mount(() => (fail ? { status: 500, body: null } : { status: 200, body: report() }));
      fail = true;
      q('button[data-action="refresh"]').click();
      await settle();
      expect(page.textContent).toContain('Scheduler health');
      expect(q('[data-role="notice"]').textContent).toContain('Showing the last report');
    });

    test('a refresh that works again clears the refresh warning, but never a pause or resume result', async () => {
      let fail = false;
      await mount(() => (fail ? { status: 500, body: null } : { status: 200, body: report() }));
      fail = true;
      q('button[data-action="refresh"]').click();
      await settle();
      expect(q('[data-role="notice"]').textContent).toContain('Showing the last report');
      fail = false;
      q('button[data-action="refresh"]').click();
      await settle();
      expect(q('[data-role="notice"]')).toBeNull();
    });

    test('a later 403 replaces the page with the plain line', async () => {
      let denied = false;
      await mount(() => (denied ? { status: 403, body: { ok: false } } : { status: 200, body: report() }));
      denied = true;
      q('button[data-action="refresh"]').click();
      await settle();
      expect(page.textContent.trim()).toBe('This page is not available.');
    });
  });
});

describe('formatting', () => {
  test('ages', () => {
    expect(formatAge(null, NOW)).toBe('never');
    expect(formatAge('nonsense', NOW)).toBe('never');
    expect(formatAge(ago(5), NOW)).toBe('5 s ago');
    expect(formatAge(ago(300), NOW)).toBe('5 min ago');
    expect(formatAge(ago(7200), NOW)).toBe('2 h ago');
    expect(formatAge(ago(3 * 86400), NOW)).toBe('3 d ago');
    expect(formatAge(new Date(NOW.getTime() + 5000).toISOString(), NOW)).toBe('0 s ago');
  });
  test('durations', () => {
    expect(formatDuration(null)).toBe('-');
    expect(formatDuration(450)).toBe('450 ms');
    expect(formatDuration(1500)).toBe('1.5 s');
  });
});
