// @vitest-environment jsdom
// VO-10: "Not measured" is ONE rule on every surface (library cards, totals, results table and drawer, prospect rows, engagement report, CSV).
// All data below is SYNTHETIC. A measured zero shows 0; an unloaded or failed campaign shows "Not measured" and is never counted as 0.
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/lib/editor/publish/publishClient.js', () => ({
  fetchVideoStats: vi.fn(async (_c, id) => {
    if (id === 'v1') return [{ contactId: 'a', views: 2, plays: 1, completes: 0, ctaClicks: 3, leads: 1, progress: 40 }];
    if (id === 'v3') return []; // loaded, nobody opened: a measured zero
    throw new Error('network'); // v2 failed to load: not measured
  }),
}));
vi.mock('../../src/lib/hybrid-supabase.js', () => {
  const rows = [{ id: 'v1', title: 'Loaded', updated_at: '2026-12-01', campaign: { name: 'Loaded', contacts: 3 } }, { id: 'v2', title: 'Failed', updated_at: '2026-12-02', campaign: { name: 'Failed', contacts: 5 } }, { id: 'v3', title: 'Empty', updated_at: '2026-12-03', campaign: { name: 'Empty', contacts: 1 } }];
  const q = { select: () => q, eq: () => q, order: () => q, limit: async () => ({ data: rows, error: null }) };
  return { supabase: { supabase: { from: () => q }, refreshUserHeader: async () => {} } };
});

import { OutreachStudio } from '../../src/components/OutreachStudio.js';
import { saveToLibrary } from '../../src/lib/outreach/draft.js';
import { isMeasured, measuredText, summarizeLoaded, combineMeasured, NOT_MEASURED } from '../../src/lib/outreach/campaignStats.js';
import { renderProspectTable } from '../../src/components/outreach/ProspectTable.js';
import { reportRows, reportCsv, reportTotals, mapEngagement, countText } from '../../src/lib/outreach/engagementReport.js';
import { recomputeEngagement } from '../../src/lib/outreach/engagementReconcile.js';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('the shared rule', () => {
  it('measured means a finite number (0 included); null, undefined, "", NaN, booleans are not measured', () => {
    expect([0, '0', 5].map(isMeasured)).toEqual([true, true, true]);
    expect([null, undefined, '', NaN, 'x', true].map(isMeasured)).toEqual([false, false, false, false, false, false]);
    expect(measuredText(0)).toBe('0'); expect(measuredText(null)).toBe(NOT_MEASURED); expect(NOT_MEASURED).toBe('Not measured');
  });
  it('summarizeLoaded: unloaded/failed stats are null, a loaded empty list is a real zero summary', () => {
    expect(summarizeLoaded(undefined)).toBeNull(); expect(summarizeLoaded(null)).toBeNull();
    expect(summarizeLoaded([])).toMatchObject({ watched: 0, clicks: 0 });
  });
  it('combineMeasured skips unmeasured campaigns and says how many were measured; none measured gives null, not 0', () => {
    const a = summarizeLoaded([{ contactId: 'a', views: 1, plays: 1, ctaClicks: 2 }]);
    const c = combineMeasured([a, null, summarizeLoaded([])]);
    expect(c).toMatchObject({ watched: 1, clicks: 2, measuredCampaigns: 2, totalCampaigns: 3 });
    const none = combineMeasured([null, undefined]);
    expect(none).toMatchObject({ watched: null, clicks: null, opened: null, measuredCampaigns: 0, totalCampaigns: 2, reach: null });
  });
});

describe('Campaigns step in the mounted studio: library cards, totals and results table', () => {
  beforeEach(() => {
    document.body.innerHTML = ''; localStorage.clear();
    globalThis.window.Clerk = { user: { id: 'u1' } };
    for (const [id, n] of [['v1', 'Loaded'], ['v2', 'Failed'], ['v3', 'Empty']]) saveToLibrary({ name: n, contacts: [{ id: 'c' }], campaign: { id, links: [] } }, localStorage, Date.now() - (id === 'v1' ? 3 : id === 'v2' ? 2 : 1));
  });
  it('shows Not measured for the failed campaign and 0 for the loaded empty one, in the cards, the totals and the table', async () => {
    const root = OutreachStudio(); document.body.appendChild(root);
    await tick(100); await tick(100); // the Videos home is the first step; it loads the campaigns when shown
    const card = (id) => root.querySelector(`[data-library-item="${id}"]`).textContent;
    expect(card('v2')).toContain(NOT_MEASURED); expect(card('v2')).not.toMatch(/\b0 watched|\b0 click/);
    expect(card('v3')).toMatch(/0 watched/); expect(card('v3')).not.toContain(NOT_MEASURED);
    expect(card('v1')).toMatch(/1 watched/);
    const total = (l) => root.querySelector(`[data-outreach-total="${l}"]`);
    expect(total('Watched')?.textContent ?? '').toMatch(/^1/);          // only the measured campaigns are summed; v2 is not a 0 in the sum
    expect(total('Button clicks')?.textContent ?? '').toMatch(/^3/);
    expect(root.querySelector('[data-outreach-total]').parentElement.textContent).toMatch(/2 of 3 campaigns measured/);
    const rowsText = root.textContent;
    expect(rowsText).toContain(NOT_MEASURED);
  });
});

describe('prospect engagement rows', () => {
  const links = [{ contactId: 'a', name: 'Ann', link: 'https://x/a' }];
  const mount = (stats) => { const n = renderProspectTable({ links, contacts: [{ id: 'a' }], stats }); document.body.replaceChildren(n); return document.querySelector('[data-outreach-watch]'); };
  it('stats not loaded: Not measured; loaded with no row for the prospect: a measured 0%; loaded row: its percentage', () => {
    expect(mount(null).textContent).toBe(NOT_MEASURED);
    expect(mount(Object.create(null)).textContent).toBe('0%');
    expect(mount({ a: { progress: 40, plays: 1 } }).textContent).toBe('40%');
  });
  it('a contact id like constructor or __proto__ is not read from the object prototype', () => {
    const n = renderProspectTable({ links: [{ contactId: 'constructor', name: 'C', link: 'x' }, { contactId: '__proto__', name: 'P', link: 'x' }], contacts: [], stats: {} });
    document.body.replaceChildren(n);
    expect([...document.querySelectorAll('[data-outreach-status]')].map((x) => x.getAttribute('data-outreach-status'))).toEqual(['generated', 'generated']);
  });
});

describe('CSV round trip: blank = not measured, 0 = measured zero', () => {
  const parse = (csv) => csv.trim().split('\r\n').map((l) => l.split(','));
  it('a missing column exports blank, a measured 0 exports 0, and the two read back differently', () => {
    const eng = mapEngagement([{ contact_id: 'a', sessions: 2, plays: 0, pauses: null, max_progress: null, watch_seconds: 0, cta_clicks: 0, leads: 0, thumbnail_clicks: 0 }]);
    const rows = reportRows(eng, [{ contactId: 'a', name: 'Ann' }, { contactId: 'z', name: 'Zed' }], {});
    const [head, ann, zed] = parse(reportCsv(rows));
    const at = (r, h) => r[head.findIndex((x) => x.startsWith(h))];
    expect(at(ann, 'Pauses')).toBe('');            // not measured: blank
    expect(at(ann, 'Furthest point')).toBe('');
    expect(at(ann, 'Plays')).toBe('0');            // measured zero
    expect(at(ann, 'Button clicks')).toBe('0');
    expect(at(zed, 'Sessions')).toBe('0');         // loaded report, no row: measured zero
    expect(reportCsv(rows)).not.toContain('Not measured,');
  });
  it('the totals line a column nobody reported as Not measured, not 0', () => {
    const rows = reportRows(mapEngagement([{ contact_id: 'a', sessions: 1, plays: 1, pauses: null }]), [{ contactId: 'a' }], {});
    const t = reportTotals(rows);
    expect(t.pauses).toBeNull(); expect(countText(t.pauses)).toBe(NOT_MEASURED); expect(t.opened).toBe(1);
  });
});

describe('prototype-free maps keyed by data', () => {
  it('reconcile handles session ids like __proto__ and constructor', () => {
    const range = { from: '2026-12-01', to: '2026-12-31' };
    const raw = {
      sessions: [{ id: '__proto__', contact_id: 'a', played: true, max_progress: 0.5, watch_seconds: 3, started_at: '2026-12-02T10:00:00Z' }, { id: 'constructor', contact_id: 'a', played: false, max_progress: 0, watch_seconds: 0, started_at: '2026-12-03T10:00:00Z' }],
      events: [{ session_id: '__proto__', type: 'pause' }, { session_id: 'constructor', type: 'cta_click' }, { session_id: 'toString', type: 'pause' }], clicks: [],
    };
    const a = mapEngagement(recomputeEngagement(raw, range)).find((r) => r.contactId === 'a');
    expect(a).toMatchObject({ sessions: 2, pauses: 1, ctaClicks: 1 });
  });
  it('a contact named constructor is not read from the prototype in the report rows', () => {
    const rows = reportRows([], [{ contactId: 'constructor', name: 'C' }], {});
    expect(rows[0].business).toBe('');
  });
});
