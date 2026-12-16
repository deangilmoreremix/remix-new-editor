import { describe, it, expect } from 'vitest';
import { mapEngagement, mapThumbnails, reportRows, filterReport, reportTotals, compareCampaigns, compareThumbnails, reportCsv, rangeFor, MIN_SAMPLE } from '../engagementReport.js';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const eng = mapEngagement([
  { contact_id: 'a', sessions: 3, unique_viewers: 1, returning_sessions: 2, plays: 3, pauses: 4, replays: 1, completes: 1, cta_clicks: 1, leads: 0, thumbnail_clicks: 2, max_progress: 100, watch_seconds: 61.4, last_seen: '2026-12-16T11:00:00Z' },
  { contact_id: 'b', sessions: 1, unique_viewers: 0, plays: 0, thumbnail_clicks: 1 },
  { contact_id: null, sessions: 5 },
]);
const links = [{ contactId: 'a', name: 'Ann' }, { contactId: 'b', name: '=cmd|x' }, { contactId: 'c', name: 'Cy' }];
const contacts = { a: { company: 'Acme Dental', email: 'ann@acme.test' }, b: { company: 'Beta' } };

describe('mapping', () => {
  it('maps RPC rows, clamps progress and keeps unnamed visits out of the prospect rows', () => {
    expect(eng[0]).toMatchObject({ contactId: 'a', pauses: 4, replays: 1, thumbnailClicks: 2, progress: 100, watchSeconds: 61 });
    expect(mapEngagement(null)).toEqual([]);
    expect(mapEngagement([{ contact_id: 'z', max_progress: 900 }])[0].progress).toBe(100);
    expect(mapThumbnails([{ variant: 'A', clicks: '3', played: 2 }])[0]).toMatchObject({ variant: 'A', clicks: 3, played: 2 });
  });
  it('rangeFor gives inclusive UTC days', () => {
    expect(rangeFor('7d', new Date('2026-12-16T23:30:00Z'))).toEqual({ from: '2026-12-10', to: '2026-12-16' });
    expect(rangeFor('nonsense', new Date('2026-12-16T00:00:00Z')).from).toBe('2026-11-17');
  });
});

describe('report rows', () => {
  const rows = reportRows(eng, links, contacts, { now: NOW });
  it('one row per prospect with real numbers, a rule-based score and its reasons', () => {
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ name: 'Ann', business: 'Acme Dental', plays: 3, pauses: 4, replays: 1, uniqueViewers: 1 });
    expect(rows[0].reasons).toContain('Watched to the end');
    expect(rows[2]).toMatchObject({ sessions: 0, score: 0, reasons: ['No activity recorded yet'] });
  });
  it('filters by business or name text and by activity', () => {
    expect(filterReport(rows, { query: 'acme' }).map((r) => r.contactId)).toEqual(['a']);
    expect(filterReport(rows, { query: 'CY' }).map((r) => r.contactId)).toEqual(['c']);
    expect(filterReport(rows, { onlyActive: true }).map((r) => r.contactId)).toEqual(['a', 'b']);
  });
  it('totals match the rows shown and rates need a real denominator', () => {
    const t = reportTotals(rows);
    expect(t).toMatchObject({ prospects: 3, opened: 2, watched: 1, thumbnailClicks: 3, pauses: 4, replays: 1 });
    expect(t.watchedRate).toBe(50);
    expect(reportTotals([]).watchedRate).toBeNull();
  });
  it('exports exactly the rows given and neutralises formula cells', () => {
    const csv = reportCsv(filterReport(rows, { query: 'acme' }));
    expect(csv.split('\r\n').filter(Boolean)).toHaveLength(2);
    expect(reportCsv(rows)).toContain("'=cmd|x");
    expect(csv).toContain('Watched to the end');
  });
});

describe('comparisons', () => {
  const sum = (o) => ({ opened: 0, watched: 0, finished: 0, clicks: 0, leads: 0, avgProgress: 0, ...o });
  it('names a campaign leader only when two campaigns have a real sample', () => {
    const small = compareCampaigns([{ id: 'x', name: 'X', contacts: 5, summary: sum({ opened: 4, watched: 4 }) }, { id: 'y', name: 'Y', contacts: 5, summary: sum({ opened: 2, watched: 0 }) }]);
    expect(small.leader).toBeNull();
    expect(small.note).toMatch(/winner is named only/);
    const big = compareCampaigns([{ id: 'x', name: 'X', contacts: 40, summary: sum({ opened: 20, watched: 10 }) }, { id: 'y', name: 'Y', contacts: 40, summary: sum({ opened: MIN_SAMPLE, watched: 8 }) }]);
    expect(big.leader).toBe('y');
    expect(big.rows[0]).toMatchObject({ openRate: 50, watchedRate: 50 });
    expect(compareCampaigns([{ id: 'x', summary: sum({}) }]).note).toMatch(/at least two/);
  });
  it('compares thumbnail designs by what the clicking sessions did, with the same sample rule', () => {
    expect(compareThumbnails([]).note).toMatch(/No thumbnail clicks/);
    const none = compareThumbnails([{ variant: 'A', clicks: 3, played: 3, completed: 1, ctaSessions: 0 }, { variant: 'B', clicks: 2, played: 0, completed: 0, ctaSessions: 0 }]);
    expect(none.leader).toBeNull();
    const t = compareThumbnails([{ variant: 'A', clicks: 12, played: 6, completed: 3, ctaSessions: 2 }, { variant: 'B', clicks: 10, played: 8, completed: 4, ctaSessions: 1 }]);
    expect(t.leader).toBe('B');
    expect(t.rows[0]).toMatchObject({ playedRate: 50, finishedRate: 50 });
  });
});
