// Calendar helpers: time zones and daylight saving, grids, drag-and-drop time math, filters and per-status actions.

import { describe, test, expect } from 'vitest';
import {
  accountsIn, addDays, allowedActions, bucketByDay, bucketByHour, describeProblem, dropTime, filterPosts, formatMonthTitle,
  fromLocalInputValue, isMovable, monthGrid, searchText, shiftAnchor, toLocalInputValue, weekDays, zonedParts, zonedTimeToUtc,
} from '../lib/schedulerCalendar.js';

const BERLIN = 'Europe/Berlin';
const NY = 'America/New_York';
const TOKYO = 'Asia/Tokyo';

describe('time zone conversion', () => {
  test('a normal wall-clock time converts both ways', () => {
    const utc = zonedTimeToUtc({ year: 2026, month: 7, day: 1, hour: 9 }, BERLIN);
    expect(utc.toISOString()).toBe('2026-07-01T07:00:00.000Z'); // CEST = UTC+2
    expect(zonedParts(utc, BERLIN)).toMatchObject({ year: 2026, month: 7, day: 1, hour: 9, minute: 0 });
    expect(zonedTimeToUtc({ year: 2026, month: 1, day: 1, hour: 9 }, BERLIN).toISOString()).toBe('2026-01-01T08:00:00.000Z'); // CET = UTC+1
  });

  test('a time that does not exist (spring forward) moves to the first real time', () => {
    expect(zonedTimeToUtc({ year: 2026, month: 3, day: 29, hour: 2, minute: 30 }, BERLIN).toISOString()).toBe('2026-03-29T01:30:00.000Z'); // 03:30 CEST
    expect(zonedTimeToUtc({ year: 2026, month: 3, day: 8, hour: 2, minute: 30 }, NY).toISOString()).toBe('2026-03-08T07:30:00.000Z'); // 03:30 EDT
  });

  test('a time that happens twice (fall back) resolves to the earlier one', () => {
    expect(zonedTimeToUtc({ year: 2026, month: 10, day: 25, hour: 2, minute: 30 }, BERLIN).toISOString()).toBe('2026-10-25T00:30:00.000Z');
    expect(zonedTimeToUtc({ year: 2026, month: 11, day: 1, hour: 1, minute: 30 }, NY).toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });

  test('a zone without daylight saving is a constant offset', () => {
    expect(zonedTimeToUtc({ year: 2026, month: 6, day: 15, hour: 18 }, TOKYO).toISOString()).toBe('2026-06-15T09:00:00.000Z');
  });

  test('the same instant is on different dates in different zones', () => {
    const instant = new Date('2026-12-24T23:30:00Z');
    expect(zonedParts(instant, NY)).toMatchObject({ month: 12, day: 24, hour: 18 });
    expect(zonedParts(instant, TOKYO)).toMatchObject({ month: 12, day: 25, hour: 8 });
  });

  test('datetime-local values round trip in the display zone', () => {
    const utc = fromLocalInputValue('2026-12-24T23:45', NY);
    expect(utc.toISOString()).toBe('2026-12-25T04:45:00.000Z');
    expect(toLocalInputValue(utc, NY)).toBe('2026-12-24T23:45');
    expect(fromLocalInputValue('', NY)).toBeNull();
    expect(fromLocalInputValue('nonsense', NY)).toBeNull();
  });
});

describe('grids', () => {
  test('a month is six weeks starting on the chosen weekday', () => {
    const sunday = monthGrid(2026, 12, 0);
    expect(sunday).toHaveLength(6);
    expect(sunday[0].map((d) => d.key)).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(sunday[0][2].inMonth).toBe(true);
    expect(sunday[0][0].inMonth).toBe(false);
    const monday = monthGrid(2026, 12, 1);
    expect(monday[0][0].key).toBe('2026-11-30');
    expect(monday.flat()).toHaveLength(42);
  });

  test('February in a leap year and a month starting on the first column', () => {
    const feb = monthGrid(2028, 2, 0).flat();
    expect(feb.filter((d) => d.inMonth)).toHaveLength(29);
    expect(monthGrid(2026, 2, 0)[0][0].key).toBe('2026-02-01'); // 1 Feb 2026 is a Sunday
  });

  test('weekDays returns the week around a day', () => {
    expect(weekDays({ year: 2026, month: 12, day: 11 }, 0).map((d) => d.key)).toEqual(
      ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
    expect(weekDays({ year: 2026, month: 12, day: 6 }, 1)[0].key).toBe('2026-11-30');
  });

  test('shiftAnchor moves by month, week and day and clamps the day of month', () => {
    expect(shiftAnchor('month', { year: 2026, month: 1, day: 31 }, 1)).toEqual({ year: 2026, month: 2, day: 28 });
    expect(shiftAnchor('month', { year: 2026, month: 1, day: 15 }, -1)).toEqual({ year: 2025, month: 12, day: 15 });
    expect(shiftAnchor('week', { year: 2026, month: 12, day: 28 }, 1)).toEqual({ year: 2027, month: 1, day: 4 });
    expect(shiftAnchor('day', { year: 2026, month: 3, day: 1 }, -1)).toEqual({ year: 2026, month: 2, day: 28 });
    expect(addDays({ year: 2026, month: 12, day: 31 }, 1)).toEqual({ year: 2027, month: 1, day: 1 });
  });

  test('month title does not depend on the viewer time zone', () => {
    expect(formatMonthTitle({ year: 2026, month: 12, day: 1 }, 'en-US')).toBe('December 2026');
  });
});

const post = (over = {}) => ({
  id: 'p1', post_id: 'a', platform: 'youtube', account_id: 11, status: 'scheduled', error: null, error_code: null, result: null,
  run_at: '2026-12-11T09:00:00Z', payload: { title: 'Launch video', caption: 'Big news' }, media_url: 'https://cdn.example.com/clips/Launch%20Reel.mp4', ...over,
});

describe('placing posts on days', () => {
  test('a post lands on its date in the DISPLAY zone, not the viewer clock', () => {
    const late = post({ run_at: '2026-12-24T23:30:00Z' });
    expect([...bucketByDay([late], NY).keys()]).toEqual(['2026-12-24']);
    expect([...bucketByDay([late], TOKYO).keys()]).toEqual(['2026-12-25']);
  });

  test('days are bucketed earliest first and unparseable dates are skipped', () => {
    const map = bucketByDay([post({ id: 'b', run_at: '2026-12-11T15:00:00Z' }), post({ id: 'a' }), post({ id: 'x', run_at: 'nope' })], 'UTC');
    expect(map.get('2026-12-11').map((p) => p.id)).toEqual(['a', 'b']);
    expect(map.size).toBe(1);
  });

  test('bucketByHour groups by the local hour', () => {
    const map = bucketByHour([post({ run_at: '2026-12-11T09:05:00Z' }), post({ id: 'z', run_at: '2026-12-11T09:50:00Z' }), post({ id: 'y', run_at: '2026-12-11T20:00:00Z' })], 'UTC');
    expect(map.get(9).map((p) => p.id)).toEqual(['p1', 'z']);
    expect(map.get(20)).toHaveLength(1);
  });
});

describe('drag and drop time math', () => {
  test('dropping on another day keeps the wall-clock time in the display zone', () => {
    const moved = dropTime(post({ run_at: '2026-12-11T08:15:00Z' }), { year: 2026, month: 12, day: 20 }, BERLIN); // 09:15 CET
    expect(moved.toISOString()).toBe('2026-12-20T08:15:00.000Z');
  });

  test('across a daylight saving change the local time stays the same, the UTC time shifts', () => {
    // Saturday 09:00 CET (08:00Z) dropped on Sunday after the clocks went forward: still 09:00 local = 07:00Z
    const moved = dropTime(post({ run_at: '2026-03-28T08:00:00Z' }), { year: 2026, month: 3, day: 29 }, BERLIN);
    expect(moved.toISOString()).toBe('2026-03-29T07:00:00.000Z');
    expect(zonedParts(moved, BERLIN)).toMatchObject({ hour: 9, minute: 0 });
  });

  test('dropping on an hour changes only the hour and keeps the minutes', () => {
    const moved = dropTime(post({ run_at: '2026-12-11T09:25:00Z' }), { year: 2026, month: 12, day: 12 }, 'UTC', 15);
    expect(moved.toISOString()).toBe('2026-12-12T15:25:00.000Z');
  });

  test('dropping onto a time that does not exist moves forward instead of failing', () => {
    const moved = dropTime(post({ run_at: '2026-03-28T01:30:00Z' }), { year: 2026, month: 3, day: 29 }, BERLIN, 2);
    expect(zonedParts(moved, BERLIN).hour).toBe(3);
  });
});

describe('filters and search', () => {
  const other = 'https://cdn.example.com/other.mp4';
  const posts = [
    post({ id: 'a' }),
    post({ id: 'b', platform: 'tiktok', account_id: 22, status: 'published', payload: { title: 'Summer sale' }, media_url: other }),
    post({ id: 'c', platform: 'instagram', account_id: 33, status: 'failed', payload: { caption: 'Behind the scenes' }, media_url: other }),
    post({ id: 'd', status: 'cancelled', media_url: other }),
    post({ id: 'e', status: 'draft', account_id: 12, media_url: other }),
    post({ id: 'f', status: 'outcome_unknown', platform: 'facebook', account_id: 44, media_url: other }),
  ];
  const ids = (list) => list.map((p) => p.id);

  test('cancelled posts are hidden unless asked for', () => {
    expect(ids(filterPosts(posts, {}))).toEqual(['a', 'b', 'c', 'e', 'f']);
    expect(ids(filterPosts(posts, { showCancelled: true }))).toContain('d');
    expect(ids(filterPosts(posts, { status: 'cancelled' }))).toEqual(['d']);
  });

  test('filter by platform, account and status group', () => {
    expect(ids(filterPosts(posts, { platforms: new Set(['tiktok', 'instagram']) }))).toEqual(['b', 'c']);
    expect(ids(filterPosts(posts, { account: '12' }))).toEqual(['e']);
    expect(ids(filterPosts(posts, { status: 'attention' }))).toEqual(['c', 'f']);
    expect(ids(filterPosts(posts, { status: 'draft' }))).toEqual(['e']);
    expect(ids(filterPosts(posts, { status: 'pending' }))).toEqual(['a']);
  });

  test('search matches title, caption and the video file name, case-insensitively', () => {
    expect(ids(filterPosts(posts, { query: 'SUMMER' }))).toEqual(['b']);
    expect(ids(filterPosts(posts, { query: 'behind' }))).toEqual(['c']);
    expect(ids(filterPosts(posts, { query: 'launch reel' }))).toEqual(['a']);
    expect(ids(filterPosts(posts, { query: 'zzz' }))).toEqual([]);
    expect(searchText(post())).toContain('launch reel.mp4');
  });

  test('accountsIn lists each connected account once with its count', () => {
    expect(accountsIn(posts).find((a) => a.id === '11')).toMatchObject({ platform: 'youtube', count: 2 });
    expect(accountsIn([])).toEqual([]);
  });
});

describe('what each status allows', () => {
  test('a scheduled post can be edited, moved, sent now, copied and cancelled', () => {
    expect(allowedActions(post())).toEqual(['edit', 'reschedule', 'publish_now', 'duplicate', 'cancel']);
  });

  test('a draft is deleted rather than cancelled', () => {
    expect(allowedActions(post({ status: 'draft' }))).toEqual(['edit', 'reschedule', 'publish_now', 'duplicate', 'delete']);
  });

  test('without unattended-publishing permission nothing can be sent now', () => {
    expect(allowedActions(post(), { authorized: false })).not.toContain('publish_now');
  });

  test('a post that needs authorization offers reconnect, not publish now', () => {
    const a = allowedActions(post({ status: 'authorization_required' }));
    expect(a).toContain('reconnect');
    expect(a).not.toContain('publish_now');
    expect(a).not.toContain('reschedule');
  });

  test('a post being published can only be copied after it finishes: nothing while processing or submitted', () => {
    for (const s of ['processing', 'submitted', 'publishing']) expect(allowedActions(post({ status: s }))).toEqual([]);
  });

  test('published posts can be viewed and copied but not changed', () => {
    expect(allowedActions(post({ status: 'published' }))).toEqual(['view', 'duplicate']);
  });

  test('only failures MuAPI definitely refused can be retried', () => {
    expect(allowedActions(post({ status: 'failed', error_code: 'insufficient_credits' }))).toContain('retry');
    expect(allowedActions(post({ status: 'failed', error_code: 'rate_limited' }))).toContain('retry');
    expect(allowedActions(post({ status: 'failed', error_code: 'rejected' }))).not.toContain('retry');
    expect(allowedActions(post({ status: 'failed', error_code: 'insufficient_credits' }), { authorized: false })).not.toContain('retry');
  });

  test('an unknown outcome can only be resolved by the owner, never retried', () => {
    const a = allowedActions(post({ status: 'outcome_unknown' }));
    expect(a).toContain('resolve');
    for (const bad of ['retry', 'publish_now', 'reschedule', 'edit', 'cancel']) expect(a).not.toContain(bad);
  });

  test('cancelled posts allow nothing but a copy', () => {
    expect(allowedActions(post({ status: 'cancelled' }))).toEqual(['duplicate']);
  });

  test('only waiting posts can be dragged', () => {
    expect(isMovable(post())).toBe(true);
    expect(isMovable(post({ status: 'draft' }))).toBe(true);
    expect(isMovable(post({ status: 'retry_scheduled' }))).toBe(true);
    for (const s of ['processing', 'submitted', 'published', 'failed', 'cancelled', 'outcome_unknown', 'authorization_required']) {
      expect(isMovable(post({ status: s }))).toBe(false);
    }
  });
});

describe('problems are explained in plain language', () => {
  test('known codes have a title and a next step; nothing else is echoed', () => {
    const p = describeProblem(post({ status: 'failed', error_code: 'insufficient_credits', error: 'RAW provider text' }));
    expect(p.title).toMatch(/balance/i);
    expect(p.hint).toMatch(/retry/i);
    expect(JSON.stringify(p)).not.toContain('RAW');
  });

  test('an unknown outcome explains it is never re-sent automatically', () => {
    expect(describeProblem(post({ status: 'outcome_unknown', error_code: 'outcome_unknown' })).hint).toMatch(/never re-sent/i);
  });

  test('healthy posts have no problem; an unknown code falls back to the stored message', () => {
    expect(describeProblem(post())).toBeNull();
    expect(describeProblem(post({ status: 'failed', error_code: 'weird', error: 'Stored message' }))).toEqual({ title: 'Stored message', hint: '' });
  });
});
