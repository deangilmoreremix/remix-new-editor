// @vitest-environment jsdom
// VO-10 slice D2: analytics honesty. All data below is SYNTHETIC (hand-written rows and events), not production data.
import { describe, it, expect } from 'vitest';
import { createEngagementReport } from '../../src/components/outreach/EngagementReport.js';
import { mapEngagement, mapThumbnails, reportRows, reportTotals, reportCsv, compareCampaigns, campaignsForReport, rateText, countText } from '../../src/lib/outreach/engagementReport.js';
import { recomputeEngagement, reconcileEngagement } from '../../src/lib/outreach/engagementReconcile.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const card = (title, sub) => { const c = el('section'); c.append(el('h2', '', title), el('p', '', sub || '')); return c; };
const NOW = new Date('2026-12-16T12:00:00Z');
const tick = () => new Promise((r) => setTimeout(r, 0));
const sum = { opened: 1, watched: 1, finished: 0, clicks: 0, leads: 0, avgProgress: 0 };

async function show(load) {
  const report = createEngagementReport({ ui: { el, button, card }, now: () => NOW, download: () => {},
    getCampaigns: () => [{ id: 'v1', name: 'Dentists', contacts: 3, summary: sum }],
    getPeople: () => ({ links: [{ contactId: 'a', name: 'Ann' }, { contactId: 'b', name: 'Bob' }, { contactId: 'c', name: 'Cy' }], contacts: {} }), load });
  document.body.replaceChildren(report.render());
  document.querySelector('[data-report-load]').click();
  await tick();
  return document.querySelector('[data-outreach-report]');
}
const cells = (name) => [...[...document.querySelectorAll('[data-report-table] tbody tr')].find((tr) => tr.textContent.includes(name)).children].map((c) => c.textContent);
const heads = () => [...document.querySelectorAll('[data-report-table] th')].map((c) => c.textContent);
const col = (name, head) => cells(name)[heads().indexOf(head)];

describe('report model: not measured vs 0', () => {
  it('keeps a missing column null and a real 0 as 0', () => {
    const [r] = mapEngagement([{ contact_id: 'a', sessions: 2, plays: 0, pauses: null }]);
    expect(r.sessions).toBe(2); expect(r.plays).toBe(0); expect(r.pauses).toBeNull(); expect(r.leads).toBeNull();
    expect(mapThumbnails(null)).toBeNull();
    expect(mapThumbnails([])).toEqual([]);
  });
  it('totals are null when nothing measured them, 0 when measured as zero', () => {
    const rows = reportRows(mapEngagement([{ contact_id: 'a', sessions: 1, plays: 0 }]), [{ contactId: 'a' }], {});
    const t = reportTotals(rows);
    expect(t.watched).toBe(0); expect(t.pauses).toBeNull(); expect(t.leads).toBeNull();
  });
  it('a conversion rate shows its denominator and never turns an empty or unknown denominator into 0%', () => {
    expect(rateText(null, 0, 0)).toBe('— (0 of 0)');
    expect(rateText(50, 1, 2)).toBe('50% (1 of 2)');
    expect(rateText(null, null, 3)).toBe('not measured');
    expect(reportTotals([]).watchedRate).toBeNull();
    expect(countText(null)).toBe('—'); expect(countText(0)).toBe('0');
    const cmp = compareCampaigns([{ id: 'x', contacts: 0, summary: { opened: 0, watched: 0, finished: 0, clicks: 0, leads: 0 } }]);
    expect(cmp.rows[0].watchedRate).toBeNull(); expect(cmp.rows[0].openRate).toBeNull();
  });
  it('plays with no recorded watch seconds is "not measured", not 0 seconds; CSV leaves it blank', () => {
    const rows = reportRows(mapEngagement([{ contact_id: 'a', sessions: 1, plays: 1, watch_seconds: 0 }, { contact_id: 'b', sessions: 1, plays: 1, watch_seconds: 42 }]), [{ contactId: 'a', name: 'A' }, { contactId: 'b', name: 'B' }], {});
    expect(rows[0].watchSeconds).toBeNull(); expect(rows[1].watchSeconds).toBe(42);
    const lines = reportCsv(rows).split('\r\n');
    expect(lines[1].split(',')[10]).toBe(''); expect(lines[2].split(',')[10]).toBe('42');
  });
});

describe('EngagementReport render (real component): null vs 0 vs missing', () => {
  it('shows a dash for a null field, 0 for a real zero, and watch time per prospect', async () => {
    await show(async () => ({ engagement: [
      { contact_id: 'a', sessions: 2, unique_viewers: 1, plays: 2, pauses: null, replays: 0, completes: 1, cta_clicks: 0, leads: 0, thumbnail_clicks: 0, max_progress: 80, watch_seconds: 37 },
    ], thumbnails: [] }));
    expect(col('Ann', 'Pauses')).toBe('—');      // null: not measured
    expect(col('Ann', 'Replays')).toBe('0');     // real zero
    expect(col('Ann', 'Watch time')).toBe('37s');
    expect(col('Bob', 'Sessions')).toBe('0');    // loaded report, no row: nothing recorded in range
    expect(col('Ann', 'Form submissions')).toBe('0');
    expect(document.querySelector('[data-report-legend]').textContent).toMatch(/not measured/);
    expect(document.querySelector('[data-report-legend]').textContent).toMatch(/not bookings/);
  });
  it('labels button clicks as clicks, never as bookings or leads', async () => {
    const box = await show(async () => ({ engagement: [{ contact_id: 'a', sessions: 1, plays: 1, cta_clicks: 3, leads: 0 }], thumbnails: [] }));
    expect(heads()).toContain('Button clicks'); expect(heads().join('|')).not.toMatch(/Booking|Booked/);
    expect(box.textContent).toMatch(/3 button clicks \(not bookings\)/);
  });
  it('shows rates with the denominator and a dash when there is no denominator', async () => {
    const box = await show(async () => ({ engagement: [{ contact_id: 'a', sessions: 2, plays: 1 }, { contact_id: 'b', sessions: 1, plays: 0 }, { contact_id: 'c', sessions: 0, plays: 0 }], thumbnails: [] }));
    expect(box.textContent).toContain('50% (1 of 2) of opened');
    const none = await show(async () => ({ engagement: [], thumbnails: [] }));
    expect(none.textContent).toContain('— (0 of 0) of opened'); expect(none.textContent).not.toMatch(/played \(0%/);
  });
  it('thumbnails: null = not measured; [] = a measured zero; rows show denominators', async () => {
    let box = await show(async () => ({ engagement: [], thumbnails: null }));
    expect(box.querySelector('[data-report-thumbnails]').textContent).toMatch(/not measured/);
    expect(box.querySelector('[data-report-thumbnails]').textContent).not.toMatch(/No thumbnail clicks recorded/);
    box = await show(async () => ({ engagement: [], thumbnails: [] }));
    expect(box.querySelector('[data-report-thumbnails]').textContent).toMatch(/No thumbnail clicks recorded yet \(this is a measured 0\)/);
    box = await show(async () => ({ engagement: [], thumbnails: [{ variant: 'A', clicks: 4, played: 2, completed: 1, cta_sessions: 0, avg_progress: 50 }] }));
    expect(box.querySelector('[data-report-thumbnails]').textContent).toContain('50% (2 of 4)');
    expect(box.querySelector('[data-report-thumbnails]').textContent).toContain('0% (0 of 4)'); // real 0 of a real 4
  });
});

describe('campaigns whose stats are not loaded (OutreachStudio getCampaigns): not measured, never zeros', () => {
  const rows = [{ id: 'v1', title: 'Loaded', campaign: { contacts: 3 } }, { id: 'v2', title: 'Not loaded', campaign: { contacts: 5 } }, { id: 'v3', title: 'Failed', campaign: { contacts: 2 } }, { id: 'v4', title: 'Loaded empty', campaign: { contacts: 1 } }];
  const stats = { v1: [{ contactId: 'a' }], v3: null, v4: [] };
  const summarize = (r) => ({ opened: r.length, watched: 0, finished: 0, clicks: 0, leads: 0, avgProgress: 0 });
  it('passes no summary for a campaign that was not loaded or failed to load, and a real summary (even all-zero) for a loaded one', () => {
    const list = campaignsForReport(rows, stats, summarize);
    expect(list.map((c) => c.summary === null)).toEqual([false, true, true, false]);
    expect(list[3].summary).toMatchObject({ opened: 0 }); // a loaded empty campaign is a measured zero
    expect(list[1]).toMatchObject({ id: 'v2', name: 'Not loaded', contacts: 5 });
  });
  it('compareCampaigns keeps them as unmeasured rows (null counts and rates), not zero rows', () => {
    const cmp = compareCampaigns(campaignsForReport(rows, stats, summarize));
    expect(cmp.rows).toHaveLength(4);
    const nl = cmp.rows.find((r) => r.id === 'v2');
    expect(nl).toMatchObject({ measured: false, opened: null, watched: null, clicks: null, leads: null, watchedRate: null, openRate: null });
    expect(cmp.rows.find((r) => r.id === 'v4')).toMatchObject({ measured: true, opened: 0, clicks: 0 });
  });
  it('the Compare campaigns table says "not measured" for them and shows a real 0 for a loaded campaign', async () => {
    const report = createEngagementReport({ ui: { el, button, card }, now: () => NOW, download: () => {}, getCampaigns: () => campaignsForReport(rows, stats, summarize),
      getPeople: () => ({ links: [], contacts: {} }), load: async () => ({ engagement: [], thumbnails: [] }) });
    document.body.replaceChildren(report.render());
    document.querySelector('[data-report-load]').click();
    await tick();
    const tr = (name) => [...document.querySelectorAll('[data-report-campaign-table] tbody tr')].find((x) => x.textContent.includes(name));
    const unloaded = [...tr('Not loaded').children].map((c) => c.textContent);
    expect(unloaded.slice(2, 8)).toEqual(['not measured', 'not measured', 'not measured', 'not measured', 'not measured', 'not measured']);
    expect(unloaded[8]).toBe('Numbers not loaded');
    expect(unloaded.slice(2, 8).join('|')).not.toMatch(/0/);
    const loaded = [...tr('Loaded empty').children].map((c) => c.textContent);
    expect(loaded[2]).toBe('0'); expect(loaded[3]).toBe('0'); expect(loaded[6]).toBe('0');
  });
});

describe('reconcile: report recomputed from raw events (SYNTHETIC events, not production data)', () => {
  const range = { from: '2026-12-01', to: '2026-12-16' };
  const raw = {
    sessions: [
      { id: 's1', contact_id: 'a', viewer_hash: 'v1', is_return: false, played: true, completed: true, max_progress: 1, watch_seconds: 30, started_at: '2026-12-02T10:00:00Z', last_event_at: '2026-12-02T10:01:00Z' },
      { id: 's2', contact_id: 'a', viewer_hash: 'v1', is_return: true, played: true, completed: false, max_progress: 0.5, watch_seconds: 12.4, started_at: '2026-12-05T10:00:00Z', last_event_at: '2026-12-05T10:02:00Z' },
      { id: 's3', contact_id: 'b', viewer_hash: null, is_return: false, played: false, completed: false, max_progress: 0, watch_seconds: 0, started_at: '2026-12-06T10:00:00Z', last_event_at: '2026-12-06T10:00:05Z' },
      { id: 's4', contact_id: 'a', viewer_hash: 'v2', is_return: false, played: true, completed: true, max_progress: 1, watch_seconds: 99, started_at: '2026-11-01T10:00:00Z', last_event_at: '2026-11-01T10:00:09Z' }, // outside range
    ],
    events: [{ session_id: 's1', type: 'pause' }, { session_id: 's1', type: 'pause' }, { session_id: 's1', type: 'replay' }, { session_id: 's2', type: 'cta_click' }, { session_id: 's2', type: 'call_click' }, { session_id: 's2', type: 'lead_submit' }, { session_id: 's4', type: 'cta_click' }],
    clicks: [{ contact_id: 'a', created_at: '2026-12-02T09:59:00Z' }, { contact_id: 'c', created_at: '2026-12-03T09:00:00Z' }],
  };
  const links = [{ contactId: 'a', name: 'A' }, { contactId: 'b', name: 'B' }, { contactId: 'c', name: 'C' }, { contactId: 'd', name: 'D' }];

  it('recomputes the exact counts from raw rows', () => {
    const a = mapEngagement(recomputeEngagement(raw, range)).find((r) => r.contactId === 'a');
    expect(a).toMatchObject({ sessions: 2, uniqueViewers: 1, returningSessions: 1, plays: 2, pauses: 2, replays: 1, completes: 1, ctaClicks: 2, leads: 1, thumbnailClicks: 1, progress: 100, watchSeconds: 42 });
  });
  it('matches the report built from the same events, and flags a tampered number', () => {
    const report = reportRows(mapEngagement(recomputeEngagement(raw, range)), links, {});
    expect(reconcileEngagement(report, raw, range)).toEqual({ ok: true, diffs: [] });
    const bad = report.map((r) => (r.contactId === 'a' ? { ...r, ctaClicks: 5 } : r));
    const res = reconcileEngagement(bad, raw, range);
    expect(res.ok).toBe(false); expect(res.diffs).toEqual([{ contactId: 'a', field: 'ctaClicks', reported: 5, recomputed: 2 }]);
  });
});
