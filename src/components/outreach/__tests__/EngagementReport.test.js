// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { createEngagementReport } from '../EngagementReport.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const card = (title, sub) => { const c = el('section'); c.append(el('h2', '', title), el('p', '', sub || '')); return c; };
const sum = (o) => ({ opened: 0, watched: 0, finished: 0, clicks: 0, leads: 0, avgProgress: 0, ...o });
const NOW = new Date('2026-12-16T12:00:00Z');

function setup(load, extra = {}) {
  const download = vi.fn();
  const report = createEngagementReport({
    ui: { el, button, card }, now: () => NOW, download,
    getCampaigns: () => [{ id: 'v1', name: 'Dentists', contacts: 2, summary: sum({ opened: 2, watched: 1 }) }, { id: 'v2', name: 'Roofers', contacts: 3, summary: sum({ opened: 1 }) }],
    getPeople: () => ({ links: [{ contactId: 'a', name: 'Ann' }, { contactId: 'b', name: '=evil' }], contacts: { a: { company: 'Acme' }, b: { company: 'Beta' } } }),
    load, ...extra,
  });
  document.body.replaceChildren(report.render());
  return { report, download };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const rows = [
  { contact_id: 'a', sessions: 2, unique_viewers: 1, plays: 2, pauses: 3, replays: 1, completes: 1, cta_clicks: 1, thumbnail_clicks: 2, max_progress: 100, watch_seconds: 30, last_seen: '2026-12-16T10:00:00Z' },
  { contact_id: 'b', sessions: 0 },
];

describe('EngagementReport', () => {
  it('loads for the chosen range, shows real numbers, filters and exports exactly what is shown', async () => {
    const load = vi.fn().mockResolvedValue({ engagement: rows, thumbnails: [{ variant: 'A', clicks: 2, played: 2, completed: 1, cta_sessions: 1, avg_progress: 90 }] });
    const { download } = setup(load);
    document.querySelector('[data-report-load]').click();
    await tick();
    expect(load).toHaveBeenCalledWith('v1', { from: '2026-11-17', to: '2026-12-16' });
    const table = document.querySelector('[data-report-table]');
    expect(table.textContent).toContain('Ann');
    expect(table.textContent).toContain('Watched to the end');
    expect(document.querySelector('[data-report-thumbnails]').textContent).toContain('A');
    expect(document.querySelector('[data-report-thumbnails]').textContent).toMatch(/winner is named only/);

    const q = document.querySelector('[data-report-query]');
    q.value = 'acme'; q.dispatchEvent(new Event('input'));
    expect(document.querySelector('[data-report-table]').textContent).not.toContain('=evil');
    document.querySelector('[data-report-export]').click();
    const [name, csv] = download.mock.calls[0];
    expect(name).toBe('engagement-v1-30d.csv');
    expect(csv.split('\r\n').filter(Boolean)).toHaveLength(2);
  });

  it('says so when the database update is not installed, instead of showing zeros', async () => {
    setup(vi.fn().mockResolvedValue({ engagement: null, thumbnails: null }));
    document.querySelector('[data-report-load]').click();
    await tick();
    expect(document.body.textContent).toMatch(/database update that has not been applied/);
    expect(document.querySelector('[data-report-table]')).toBeNull();
  });

  it('shows a load failure and keeps the campaign comparison available', async () => {
    setup(vi.fn().mockRejectedValue(new Error('network down')));
    document.querySelector('[data-report-load]').click();
    await tick();
    expect(document.body.textContent).toContain('network down');
    expect(document.querySelector('[data-report-campaign-table]').textContent).toContain('Roofers');
  });

  it('has a friendly empty state with no campaigns', () => {
    const r = createEngagementReport({ ui: { el, button, card }, getCampaigns: () => [], getPeople: () => ({ links: [], contacts: {} }), load: vi.fn() });
    expect(r.render().textContent).toMatch(/No campaigns yet/);
  });
});
