'use client';

/**
 * SmartSales AI practice library, second view: the 56 sales scenarios of the registry (src/data/smartsales/salesScenarios.js), grouped
 * by the eight stages of selling plus the SmartVideo Sales Playbook (nine categories). It lists, describes and hands one to Free Practice (or Local AI); it never starts a call itself and
 * never makes a request. The 25 industries stay in the view beside it: a scenario is played against one of them.
 */
import React, { useMemo, useState } from 'react';
import { INDUSTRIES } from '../../data/smartsales/industries.js';
import { SALES_SCENARIO_LIST, scenariosByCategory, type SalesScenarioDef } from '../../lib/smartsales/scenarios';

export interface ScenarioPracticeRequest { playbookId: string; industryId: string; difficulty: 'easy' | 'medium' | 'hard'; dealValue?: number }
const IND = INDUSTRIES as unknown as Array<{ id: string; name: string }>;
const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const unitSuffix = (u: 'one-time' | 'monthly' | 'annual') => (u === 'monthly' ? ' (per month)' : u === 'annual' ? ' (per year)' : '');
const field = 'w-full rounded-xl border border-ss-line bg-ss-surface px-3 py-2 text-sm focus:border-ss-action focus:outline-none';

export function SalesScenarioLibrary({ onPractice }: { onPractice?: (req: ScenarioPracticeRequest) => void }) {
  const [industryId, setIndustryId] = useState(IND[0].id);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [deal, setDeal] = useState<Record<string, number>>({});
  const [status, setStatus] = useState('');
  const groups = useMemo(() => scenariosByCategory(), []);
  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () => groups
      .filter((g) => category === 'all' || g.id === category)
      .map((g) => ({ ...g, scenarios: g.scenarios.filter((s) => !q || [s.name, s.description, s.objective, s.customerRole].some((t) => t.toLowerCase().includes(q))) }))
      .filter((g) => g.scenarios.length > 0),
    [groups, q, category],
  );
  const total = visible.reduce((n, g) => n + g.scenarios.length, 0);

  const start = (s: SalesScenarioDef) => {
    if (!onPractice) return;
    const value = s.dealValue ? deal[s.id] ?? s.dealValue.default : undefined;
    onPractice({ playbookId: s.id, industryId, difficulty, ...(value ? { dealValue: value } : {}) });
    setStatus(`Starting "${s.name}" with a ${IND.find((i) => i.id === industryId)?.name.toLowerCase()} customer on ${difficulty}.`);
  };

  return (
    <section aria-label="Sales scenarios" className="flex min-w-0 flex-col gap-4" data-smartsales-scenario-library>
      <p className="text-sm text-ss-ink2">Fifty-six sales situations: the eight stages of selling, from the first cold call to the renewal, plus the SmartVideo Sales Playbook with 14 priced offers. Pick the business you will be calling, choose a scenario and practise it. The customer answers what you actually say.</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <label htmlFor="sl-search" className="mb-1 block text-xs font-semibold text-ss-ink2">Search scenarios</label>
          <input id="sl-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Gatekeeper, renewal, price..." className={field} />
        </div>
        <div>
          <label htmlFor="sl-category" className="mb-1 block text-xs font-semibold text-ss-ink2">Stage of selling</label>
          <select id="sl-category" value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
            <option value="all">All nine categories</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="sl-difficulty" className="mb-1 block text-xs font-semibold text-ss-ink2">Difficulty</label>
          <select id="sl-difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')} className={field}>
            <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
          </select>
        </div>
        <div className="sm:col-span-4">
          <label htmlFor="sl-industry" className="mb-1 block text-xs font-semibold text-ss-ink2">The customer&apos;s business</label>
          <select id="sl-industry" value={industryId} onChange={(e) => setIndustryId(e.target.value)} className={field}>
            {IND.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </div>
      </div>
      <p className="text-xs text-ss-ink3" aria-live="polite" data-scenario-count>Showing {total} of {SALES_SCENARIO_LIST.length} scenarios.</p>
      {status ? <p role="status" className="text-sm font-semibold text-ss-brandtext">{status}</p> : null}
      {visible.length === 0 ? <p className="rounded-2xl border border-ss-line p-6 text-sm text-ss-ink2">No scenario matches that search.</p> : null}
      {visible.map((g) => (
        <section key={g.id} aria-label={g.label} className="flex flex-col gap-2" data-scenario-category={g.id}>
          <h3 className="ss-display text-xl font-bold">{g.label} <span className="text-sm font-semibold text-ss-ink3">({g.scenarios.length})</span></h3>
          <ul className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {g.scenarios.map((s) => {
              const current = s.dealValue ? deal[s.id] ?? s.dealValue.default : null;
              return (
                <li key={s.id} data-scenario-card data-scenario-id={s.id} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-ss-line bg-ss-surface p-4">
                  <h4 className="font-bold">{s.name}</h4>
                  <p className="text-sm text-ss-ink2">{s.description}</p>
                  <p className="text-xs text-ss-ink3"><strong className="text-ss-ink2">Objective:</strong> {s.objective}</p>
                  <p className="text-xs text-ss-ink3"><strong className="text-ss-ink2">You are talking to:</strong> {s.customerRole}</p>
                  {s.offer ? (
                    <details className="text-xs text-ss-ink3" data-testid="offer-details">
                      <summary className="cursor-pointer font-semibold text-ss-ink2">The offer: {s.offer.priceLabel}</summary>
                      <p className="mt-1"><strong className="text-ss-ink2">Includes:</strong> {s.offer.deliverables.join('; ')}.</p>
                      <p className="mt-1"><strong className="text-ss-ink2">Best fit:</strong> {s.offer.idealCustomer}</p>
                      <p className="mt-1">{s.offer.roi}</p>
                    </details>
                  ) : null}
                  {s.dealValue && current ? (
                    <label className="text-xs font-semibold text-ss-ink2">Training deal size{unitSuffix(s.dealValue.unit)}
                      <select value={current} onChange={(e) => setDeal((d) => ({ ...d, [s.id]: Number(e.target.value) }))} className={`${field} mt-1`}>
                        {s.dealValue.options.map((o) => <option key={o} value={o}>{money(o)}</option>)}
                      </select>
                    </label>
                  ) : null}
                  <button type="button" data-scenario-start disabled={!onPractice} onClick={() => start(s)} className="mt-auto self-start rounded-full bg-ss-action px-5 py-2.5 text-sm font-bold text-white hover:brightness-90 disabled:opacity-40">Practise this</button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="text-xs text-ss-ink3">Simulated training material. The customers, budgets and every price are made up for practice. They are not real prices, real businesses or guaranteed earnings.</p>
    </section>
  );
}

export default SalesScenarioLibrary;
