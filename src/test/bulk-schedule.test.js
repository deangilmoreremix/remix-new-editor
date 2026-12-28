import { describe, it, expect, vi } from 'vitest';
import {
  assignRequestIds, bulkBaseId, isBatchFatal, MAX_BULK_ITEMS, planBulkSchedule, planDays, renderCaptionTemplate, reviewPlan,
  runBulkSchedule, summarizeResults, templateVariables, validatePlanOptions,
} from '../lib/bulkSchedule.js';
import { dayKey, dayOf } from '../lib/schedulerCalendar.js';

const NOW = new Date('2026-12-01T12:00:00Z');
const items = (n) => Array.from({ length: n }, (_, i) => ({ id: `v${i}`, title: `Video ${i}`, mediaUrl: `https://cdn.example.com/${i}.mp4`, vars: { name: `N${i}` } }));
const opts = (over = {}) => ({
  start: new Date('2026-12-02T00:00:00Z'), intervalMinutes: 60, dailyLimit: 3, windowStart: '09:00', windowEnd: '20:00', tz: 'UTC', now: NOW, ...over,
});
const dests = [{ platform: 'youtube', accountId: 1 }, { platform: 'facebook', accountId: 2 }];

describe('renderCaptionTemplate', () => {
  it('fills variables and drops unknown ones cleanly', () => {
    expect(renderCaptionTemplate('Hi {{name}}, a video for {{business}} !', { name: 'Ana', business: 'Acme' })).toBe('Hi Ana, a video for Acme!');
    expect(renderCaptionTemplate('Hello {{ name }} {{missing}}.', { name: 'Ana' })).toBe('Hello Ana.');
  });
  it('removes control characters and caps the length', () => {
    expect(renderCaptionTemplate('a\u0000b\u0007c', {})).toBe('abc');
    expect(renderCaptionTemplate('x'.repeat(9000), {}).length).toBe(5000);
  });
  it('does not run template syntax inside values', () => {
    expect(renderCaptionTemplate('{{a}}', { a: '{{b}}', b: 'oops' })).toBe('{{b}}');
  });
  it('lists the variables a template uses', () => {
    expect(templateVariables('{{a}} {{b}} {{a}}').sort()).toEqual(['a', 'b']);
  });
});

describe('planBulkSchedule', () => {
  it('spaces posts by the interval inside the daily window', () => {
    const plan = planBulkSchedule({ items: items(3), ...opts() });
    expect(plan.map((p) => p.runAt.toISOString())).toEqual(['2026-12-02T09:00:00.000Z', '2026-12-02T10:00:00.000Z', '2026-12-02T11:00:00.000Z']);
  });
  it('respects the daily limit and moves on to the next day', () => {
    const plan = planBulkSchedule({ items: items(7), ...opts({ dailyLimit: 3 }) });
    const days = planDays(plan, 'UTC');
    expect(days).toEqual([{ key: '2026-12-02', count: 3 }, { key: '2026-12-03', count: 3 }, { key: '2026-12-04', count: 1 }]);
  });
  it('never places a post after the window closes', () => {
    const plan = planBulkSchedule({ items: items(6), ...opts({ dailyLimit: 50, intervalMinutes: 120, windowEnd: '12:00' }) });
    // 09:00, 11:00 then the window is over: the rest start again at 09:00 the next day
    expect(plan.map((p) => p.runAt.toISOString().slice(0, 16))).toEqual([
      '2026-12-02T09:00', '2026-12-02T11:00', '2026-12-03T09:00', '2026-12-03T11:00', '2026-12-04T09:00', '2026-12-04T11:00',
    ]);
  });
  it('never starts earlier than a minute from now', () => {
    const plan = planBulkSchedule({ items: items(1), ...opts({ start: new Date('2026-11-30T00:00:00Z'), windowStart: '00:00', windowEnd: '23:59' }) });
    expect(plan[0].runAt.getTime()).toBeGreaterThanOrEqual(NOW.getTime() + 60_000);
  });
  it('uses the chosen time zone (New York 09:00 is 14:00 UTC in winter)', () => {
    const plan = planBulkSchedule({ items: items(1), ...opts({ tz: 'America/New_York', start: new Date('2026-12-02T05:00:00Z') }) });
    expect(plan[0].runAt.toISOString()).toBe('2026-12-02T14:00:00.000Z');
  });
  it('keeps the wall-clock time across daylight saving changes', () => {
    // 2027-03-14 clocks spring forward in New York: 09:00 is 13:00 UTC afterwards, 14:00 UTC before
    const plan = planBulkSchedule({
      items: items(4), now: new Date('2027-03-10T12:00:00Z'),
      ...opts({ now: new Date('2027-03-10T12:00:00Z'), start: new Date('2027-03-12T05:00:00Z'), dailyLimit: 1, tz: 'America/New_York' }),
    });
    expect(plan.map((p) => p.runAt.toISOString())).toEqual([
      '2027-03-12T14:00:00.000Z', '2027-03-13T14:00:00.000Z', '2027-03-14T13:00:00.000Z', '2027-03-15T13:00:00.000Z',
    ]);
  });
  it('marks items that would land beyond 90 days and still plans the rest', () => {
    const plan = planBulkSchedule({ items: items(200), ...opts({ dailyLimit: 1, windowStart: '09:00', windowEnd: '09:30' }) });
    const placed = plan.filter((p) => p.runAt);
    const beyond = plan.filter((p) => p.error === 'beyond_90_days');
    expect(placed.length).toBeGreaterThan(80);
    expect(beyond.length).toBeGreaterThan(0);
    expect(placed.length + beyond.length).toBe(200);
    for (const p of placed) expect(p.runAt.getTime() - NOW.getTime()).toBeLessThanOrEqual(90 * 86400_000);
  });
  it('keeps the order of the items given', () => {
    const plan = planBulkSchedule({ items: items(5), ...opts() });
    expect(plan.map((p) => p.item.id)).toEqual(['v0', 'v1', 'v2', 'v3', 'v4']);
    for (let i = 1; i < plan.length; i += 1) expect(plan[i].runAt.getTime()).toBeGreaterThan(plan[i - 1].runAt.getTime());
  });
  it('plans 10, 50 and 100 videos with every day under the limit and every gap at least the interval', () => {
    for (const n of [10, 50, 100]) {
      const plan = planBulkSchedule({ items: items(n), ...opts({ dailyLimit: 5, intervalMinutes: 30 }) });
      expect(plan.every((p) => p.runAt)).toBe(true);
      for (const d of planDays(plan, 'UTC')) expect(d.count).toBeLessThanOrEqual(5);
      for (let i = 1; i < plan.length; i += 1) expect(plan[i].runAt - plan[i - 1].runAt).toBeGreaterThanOrEqual(30 * 60_000);
      expect(dayKey(dayOf(plan[0].runAt, 'UTC'))).toBe('2026-12-02');
    }
  });
});

describe('validatePlanOptions', () => {
  const good = { intervalMinutes: 30, dailyLimit: 3, windowStart: '09:00', windowEnd: '20:00', tz: 'UTC', start: new Date() };
  it('accepts sensible options', () => expect(validatePlanOptions(good)).toBeNull());
  it('refuses a too short interval, a bad limit, a bad window or zone', () => {
    expect(validatePlanOptions({ ...good, intervalMinutes: 1 })).toMatch(/at least 5 minutes/);
    expect(validatePlanOptions({ ...good, dailyLimit: 0 })).toMatch(/Daily limit/);
    expect(validatePlanOptions({ ...good, dailyLimit: 51 })).toMatch(/Daily limit/);
    expect(validatePlanOptions({ ...good, windowStart: '20:00', windowEnd: '09:00' })).toMatch(/end after/);
    expect(validatePlanOptions({ ...good, windowStart: 'nine' })).toMatch(/hours and minutes/);
    expect(validatePlanOptions({ ...good, tz: 'Not/AZone' })).toMatch(/time zone/);
    expect(validatePlanOptions({ ...good, start: new Date('x') })).toMatch(/start date/);
  });
  it('planBulkSchedule throws instead of planning with bad options', () => {
    expect(() => planBulkSchedule({ items: items(1), ...opts({ intervalMinutes: 1 }) })).toThrow(/at least 5 minutes/);
  });
});

describe('request ids and duplicate prevention', () => {
  const plan = planBulkSchedule({ items: items(2), ...opts() });
  it('is stable for the same video and destinations, whatever their order', () => {
    expect(bulkBaseId(items(1)[0], dests)).toBe(bulkBaseId(items(1)[0], [...dests].reverse()));
    expect(bulkBaseId(items(1)[0], dests)).toMatch(/^bulk_[a-z0-9]+$/);
    expect(bulkBaseId(items(1)[0], dests).length).toBeLessThanOrEqual(80);
  });
  it('differs for another video or another account', () => {
    const [a, b] = items(2);
    expect(bulkBaseId(a, dests)).not.toBe(bulkBaseId(b, dests));
    expect(bulkBaseId(a, dests)).not.toBe(bulkBaseId(a, [{ platform: 'youtube', accountId: 9 }]));
  });
  it('gives the same id on a repeat, so pressing the button twice cannot create a second post', () => {
    const one = assignRequestIds(plan, dests, []);
    const two = assignRequestIds(plan, dests, []);
    expect(one.map((p) => p.requestId)).toEqual(two.map((p) => p.requestId));
    expect(one.every((p) => !p.skip)).toBe(true);
  });
  it('skips a video that is already scheduled or published for those accounts', () => {
    for (const status of ['scheduled', 'published', 'draft', 'submitted', 'outcome_unknown']) {
      const existing = [{ client_request_id: bulkBaseId(plan[0].item, dests), status }];
      const out = assignRequestIds(plan, dests, existing);
      expect(out[0].skip).toBe('already_scheduled');
      expect(out[1].skip).toBeNull();
    }
  });
  it('allows queueing again after the earlier post was cancelled or failed, under a new id', () => {
    const base = bulkBaseId(plan[0].item, dests);
    const out = assignRequestIds(plan, dests, [{ client_request_id: base, status: 'cancelled' }]);
    expect(out[0].skip).toBeNull();
    expect(out[0].requestId).toBe(`${base}_r1`);
    const again = assignRequestIds(plan, dests, [
      { client_request_id: base, status: 'cancelled' }, { client_request_id: `${base}_r1`, status: 'failed' },
    ]);
    expect(again[0].requestId).toBe(`${base}_r2`);
  });
  it('a later cancelled copy does not hide an earlier live one', () => {
    const base = bulkBaseId(plan[0].item, dests);
    const out = assignRequestIds(plan, dests, [{ client_request_id: base, status: 'published' }, { client_request_id: `${base}_r1`, status: 'cancelled' }]);
    expect(out[0].skip).toBe('already_scheduled');
  });
  it('ignores rows that are not bulk posts', () => {
    const out = assignRequestIds(plan, dests, [{ client_request_id: 'req_abc', status: 'scheduled' }, { client_request_id: null, status: 'scheduled' }]);
    expect(out.every((p) => !p.skip)).toBe(true);
  });
});

describe('reviewPlan', () => {
  const ok = assignRequestIds(planBulkSchedule({ items: items(3), ...opts() }), dests, []);
  it('accepts a normal batch', () => {
    const r = reviewPlan(ok, dests, { pending: 0 });
    expect(r).toMatchObject({ ok: true, sendable: 3, targets: 6, errors: [] });
  });
  it('refuses a batch that would pass the pending limit', () => {
    const r = reviewPlan(ok, dests, { pending: 96 });
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatch(/100 unsent posts/);
  });
  it('refuses no accounts and nothing to send', () => {
    expect(reviewPlan(ok, [], {}).errors.join(' ')).toMatch(/connected account/);
    expect(reviewPlan(ok.map((p) => ({ ...p, skip: 'already_scheduled' })), dests, {}).errors.join(' ')).toMatch(/Nothing in this batch/);
  });
  it('warns about skipped and unplaced videos without blocking', () => {
    const mixed = [{ ...ok[0], skip: 'already_scheduled' }, ok[1], { ...ok[2], runAt: null, error: 'beyond_90_days' }];
    const r = reviewPlan(mixed, dests, {});
    expect(r.ok).toBe(true);
    expect(r.warnings).toHaveLength(2);
    expect(r.sendable).toBe(1);
  });
  it('refuses more videos than one batch may hold', () => {
    const big = Array.from({ length: MAX_BULK_ITEMS + 1 }, (_, i) => ({ item: { id: `x${i}` }, runAt: new Date(NOW.getTime() + (i + 2) * 60_000), skip: null }));
    expect(reviewPlan(big, [dests[0]], {}).errors.join(' ')).toMatch(/at most 100 videos/);
  });
});

describe('runBulkSchedule', () => {
  const planned = () => assignRequestIds(planBulkSchedule({ items: items(5), ...opts({ dailyLimit: 10 }) }), dests, []);
  it('creates posts one at a time, in order, and reports progress', async () => {
    const order = [];
    let running = 0;
    let maxRunning = 0;
    const progress = [];
    const results = await runBulkSchedule(planned(), async (e) => {
      running += 1; maxRunning = Math.max(maxRunning, running);
      order.push(e.item.id);
      await Promise.resolve();
      running -= 1;
      return {};
    }, { onProgress: (p) => progress.push(p.done) });
    expect(order).toEqual(['v0', 'v1', 'v2', 'v3', 'v4']);
    expect(maxRunning).toBe(1);
    expect(progress).toEqual([1, 2, 3, 4, 5]);
    expect(summarizeResults(results)).toMatchObject({ scheduled: 5, failed: 0, total: 5 });
  });
  it('keeps going after a post-specific failure (partial failure)', async () => {
    const create = vi.fn(async (e) => { if (e.item.id === 'v2') throw new Error('The video could not be read.'); return {}; });
    const results = await runBulkSchedule(planned(), create);
    expect(create).toHaveBeenCalledTimes(5);
    expect(results.map((r) => r.status)).toEqual(['scheduled', 'scheduled', 'failed', 'scheduled', 'scheduled']);
    expect(results[2].error).toMatch(/could not be read/);
  });
  it('stops on a failure that would repeat for every post', async () => {
    const create = vi.fn(async (e) => { if (e.item.id === 'v1') throw new Error('Please sign in to schedule posts.'); return {}; });
    const results = await runBulkSchedule(planned(), create);
    expect(create).toHaveBeenCalledTimes(2);
    expect(results.map((r) => r.status)).toEqual(['scheduled', 'failed', 'not_attempted', 'not_attempted', 'not_attempted']);
  });
  it('reports a repeated post as a duplicate, not as new', async () => {
    const results = await runBulkSchedule(planned(), async () => ({ duplicate: true }));
    expect(summarizeResults(results)).toMatchObject({ duplicate: 5, scheduled: 0 });
  });
  it('never sends skipped or unplaced entries', async () => {
    const p = planned();
    p[0] = { ...p[0], skip: 'already_scheduled' };
    p[1] = { ...p[1], runAt: null, error: 'beyond_90_days' };
    const create = vi.fn(async () => ({}));
    const results = await runBulkSchedule(p, create);
    expect(create).toHaveBeenCalledTimes(3);
    expect(results.slice(0, 2).map((r) => r.status)).toEqual(['skipped', 'skipped']);
  });
  it('can be cancelled between posts', async () => {
    let n = 0;
    const results = await runBulkSchedule(planned(), async () => { n += 1; return {}; }, { shouldStop: () => n >= 2 });
    expect(results.map((r) => r.status)).toEqual(['scheduled', 'scheduled', 'not_attempted', 'not_attempted', 'not_attempted']);
  });
  it('handles batches of 10, 50 and 100 with a failure rate and counts everything', async () => {
    for (const n of [10, 50, 100]) {
      const p = assignRequestIds(planBulkSchedule({ items: items(n), ...opts({ dailyLimit: 50, intervalMinutes: 5, windowEnd: '23:00' }) }), [dests[0]], []);
      const created = new Set();
      const results = await runBulkSchedule(p, async (e) => {
        if (Number(e.item.id.slice(1)) % 7 === 3) throw new Error('could not read');
        created.add(e.requestId);
        return {};
      });
      const s = summarizeResults(results);
      expect(s.total).toBe(n);
      expect(s.scheduled + s.failed).toBe(n);
      expect(created.size).toBe(s.scheduled); // no id was created twice
    }
  });
});

describe('isBatchFatal', () => {
  it('recognizes errors that repeat for every post', () => {
    for (const m of ['Please sign in to schedule posts.', 'Scheduling is part of SmartVideo AI. Upgrade your plan to schedule posts.',
      'You have too many pending scheduled posts.', 'Add your Muapi key in Settings so the post can be published', 'Allow automatic publishing first.']) {
      expect(isBatchFatal(new Error(m))).toBe(true);
    }
    expect(isBatchFatal(new Error('The video could not be read.'))).toBe(false);
  });
});
