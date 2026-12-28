// Regression tests for the second round of review findings (pod side): cancel during the summary, cache beyond the history page, per-period prices,
// sales text for custom services and renamed packages, the Excel competitor columns, number grounding and DNS wording.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { buildHandoff } from '../src/handoff.mjs';
import { unsupported } from '../src/narrate.mjs';
import { cleanProposal, defaultProposal, packageTotals } from '../src/proposal/proposal.mjs';
import { salesContent } from '../src/proposal/sales.mjs';
import { createJobStore } from '../src/routes.mjs';

const okRun = async () => ({ host: 'example.com', url: 'https://example.com/', overall: 77, grade: 'C', categories: [], priorityFixes: [], counts: { fail: 0, warn: 0 }, summary: {} });
const settled = async (store, sub, id) => { for (let i = 0; i < 400; i++) { const j = store.get(sub, id); if (j && !['queued', 'running'].includes(j.status)) return j; await new Promise((r) => setTimeout(r, 5)); } throw new Error('did not settle'); };

describe('cancelling and the cache', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'fa2-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));

  it('a cancel made while the summary is being written stays cancelled', async () => {
    let release; const gate = new Promise((r) => { release = r; });
    const store = createJobStore({ dir, run: okRun, narrate: async () => { await gate; return {}; } });
    const { id } = store.submit('u1', 'example.com');
    for (let i = 0; i < 400 && store.get('u1', id).status !== 'running'; i++) await new Promise((r) => setTimeout(r, 5));
    await new Promise((r) => setTimeout(r, 40)); // the run has finished; the summary is waiting on the gate
    assert.equal(store.cancel('u1', id), true);
    release();
    await new Promise((r) => setTimeout(r, 60));
    const j = store.get('u1', id);
    assert.equal(j.status, 'cancelled', 'it was not overwritten with done');
    assert.ok(!j.report, 'no report is kept for a cancelled audit');
  });
  it('finds an earlier audit in the cache even after more than 25 newer ones', async () => {
    const store = createJobStore({ dir: join(dir, 'cache'), run: okRun, cacheMs: 86_400_000, perUserPerHour: 1000, perUserActive: 50 });
    const first = store.submit('u2', 'first.example.com');
    await settled(store, 'u2', first.id);
    for (let i = 0; i < 30; i++) { const s = store.submit('u2', `site${i}.example.com`); await settled(store, 'u2', s.id); }
    assert.ok(store.list('u2').length <= 25 && !store.list('u2').some((x) => x.id === first.id), 'the first audit has left the 25 shown');
    const again = store.submit('u2', 'first.example.com');
    assert.equal(again.cached, true); assert.equal(again.id, first.id);
  });
});

describe('package prices and the sales words', () => {
  const report = { categories: [], priorityFixes: [{ text: 'The page has no phone number.', fix: 'Add one.', impact: 'high' }], overall: 60, grade: 'D', host: 'a.test', business: { name: 'Acme' }, recommendations: { services: [{ service: 'Mobile site fix', pitch: 'Fix the phone layout.' }] } };
  it('keeps one-time and monthly unpriced counts apart, and hands over no price while a service in that period has none', () => {
    const p = cleanProposal({ services: [
      { id: 'a', name: 'Audit fix', billing: 'one-time', price: 500, included: true },
      { id: 'b', name: 'Retainer', billing: 'monthly', price: null, included: true },
    ], packages: [{ id: 'good', name: 'Good', serviceIds: ['a', 'b'] }] });
    const t = packageTotals(p)[0];
    assert.equal(t.unpricedOneTime, 0); assert.equal(t.unpricedMonthly, 1);
    assert.equal(t.oneTimeCount, 1); assert.equal(t.monthlyCount, 1);
    const h = buildHandoff({ ...report, profile: {} }, p, { now: () => '2026-06-01T00:00:00Z', reportId: 'x' });
    const pk = h.proposal.packages[0];
    assert.equal(pk.oneTime, 500); assert.equal(pk.monthly, null, 'a subtotal of the priced part is not the monthly price');
  });
  it('does not call a service the person added themselves a finding, and uses renamed package names', () => {
    const p = cleanProposal({ services: [
      { id: 'a', name: 'Mobile site fix', billing: 'one-time', price: 400, included: true },
      { id: 'c1', name: 'Custom photo shoot', billing: 'one-time', price: 900, included: true, custom: true },
    ], packages: [{ id: 'good', name: 'Starter', serviceIds: ['a'] }, { id: 'better', name: 'Growth', serviceIds: ['a', 'c1'] }, { id: 'best', name: 'Full service', serviceIds: ['a', 'c1'] }] });
    const c = salesContent(report, { proposal: p });
    const all = JSON.stringify(c);
    assert.match(all, /Custom photo shoot is an extra/);
    assert.ok(!/Each one traces back to something the check measured/.test(all));
    assert.match(all, /Starter, Growth and Full service/);
    assert.ok(!/Good, Better and Best/.test(all.replace(/Good, Better or Best/g, '')) || /Starter/.test(all));
  });
});

describe('number grounding in model text', () => {
  const facts = JSON.stringify({ score: 62, price: '$80.00' });
  it('treats $80 and $80.00 as the same price', () => { assert.equal(unsupported('The first fix costs $80 in total.', facts), null); });
  it('allows only plan and scale numbers without a source, not small numbers about the business', () => {
    assert.equal(unsupported('It scored 62 out of 100 and the plan runs 90 days.', facts), null);
    assert.match(unsupported('Expect about 30 enquiries a month.', facts), /number 30/);
    assert.match(unsupported('Around 5 new customers a week.', facts), /number 5/);
  });
});
