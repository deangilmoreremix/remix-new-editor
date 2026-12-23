// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../editor/addons/leadClient.js', async (orig) => ({ ...(await orig()), fetchLeadRows: async () => ({ ok: true, error: null, rows: [
  { id: 1, createdAt: '2026-12-01T10:00:00Z', kind: 'lead-form', source: {}, data: { EMAIL: 'a@gmail.com', BUDGET: 'Under 1k' } },
  { id: 2, createdAt: '2026-12-02T10:00:00Z', kind: 'lead-form', source: {}, data: { EMAIL: 'b@acme.io', BUDGET: 'Over 5k' } },
] }) }));
import { leadsPanel, scoreRows, arrangeRows, csvRecord, leadTableRows } from '../../../components/landingPages/leadsPanel.js';

const rules = [{ id: 'b', type: 'answer_is', field: 'Budget', value: 'Over 5k', points: 20 }, { id: 'e', type: 'business_email', points: 15 }];
const leadRows = [
  { id: 1, createdAt: '2026-12-01T10:00:00Z', kind: 'lead-form', source: {}, data: { EMAIL: 'a@gmail.com', BUDGET: 'Under 1k' } },
  { id: 2, createdAt: '2026-12-02T10:00:00Z', kind: 'lead-form', source: {}, data: { EMAIL: 'b@acme.io', BUDGET: 'Over 5k' } },
];

function fakeClient() {
  const tables = {
    landing_page_form_settings: { settings: { scoreRules: rules } },
  };
  const chain = (name) => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: tables[name] || null, error: null }), order: async () => ({ data: [], error: null }), then: (r) => r({ data: [], error: null }) }) }),
  });
  return { from: chain, rpc: async () => ({ data: [{ views: 10 }], error: null }) };
}

describe('leads panel scoring', () => {
  it('scores, sorts, filters and exports', () => {
    const rows = scoreRows(leadTableRows(leadRows.map((r) => ({ ...r })), new Map()), rules);
    expect(rows.map((r) => r.score)).toEqual([0, 35]);
    expect(arrangeRows(rows, { sort: 'score' }).map((r) => r.id)).toEqual([2, 1]);
    expect(arrangeRows(rows, { minScore: 20 }).map((r) => r.id)).toEqual([2]);
    const rec = csvRecord(rows[1]);
    expect(rec['Score from your rules']).toBe(35);
    expect(rec['Rules that fired']).toContain('business domain');
  });
  it('renders score and reasons per lead and sorts by score', async () => {
    const panel = leadsPanel({ page: { id: 'p1', published: true }, getClient: async () => fakeClient(), toast: () => {} });
    document.body.appendChild(panel);
    await new Promise((r) => setTimeout(r, 50));
    expect(panel.textContent).toContain('Score from your rules');
    const scores = [...panel.querySelectorAll('td[data-score]')].map((n) => n.textContent);
    expect(scores).toEqual(['0', '35']);
    const why = [...panel.querySelectorAll('td[data-reasons]')].map((n) => n.textContent);
    expect(why[0]).toBe('No rule fired');
    expect(why[1]).toContain('Budget is');
    expect(why[1]).toContain('business domain');
    const sort = panel.querySelector('select[aria-label="Sort leads"]');
    sort.value = 'score'; sort.dispatchEvent(new Event('change'));
    expect([...panel.querySelectorAll('td[data-score]')].map((n) => n.textContent)).toEqual(['35', '0']);
    const min = panel.querySelector('input[aria-label="Minimum score"]');
    min.value = '20'; min.dispatchEvent(new Event('input'));
    expect(panel.querySelectorAll('td[data-score]')).toHaveLength(1);
  });
});
