'use client';

/**
 * SmartSales AI: the scenario picker. One <select> grouped by the nine sales categories (the 56-scenario registry in
 * src/data/smartsales/salesScenarios.js), the scenario's description and objective, and a deal-size choice where the scenario has one.
 * It never starts a call and never makes a request: Free Practice and Local AI both read what it chooses.
 * "Industry objection practice" (the empty choice) keeps the original industry x objection practice exactly as it was.
 */
import React from 'react';
import { scenariosByCategory, getSalesScenario } from '../../lib/smartsales/scenarios';

export const NO_SCENARIO = '';
const money = (n: number) => `$${n.toLocaleString('en-US')}`;

export interface ScenarioPickerProps {
  idPrefix: string;
  scenarioId: string;
  onScenarioChange: (id: string) => void;
  dealValue: number | null;
  onDealValueChange: (value: number | null) => void;
  selectClassName: string;
}

export function ScenarioPicker({ idPrefix, scenarioId, onScenarioChange, dealValue, onDealValueChange, selectClassName }: ScenarioPickerProps) {
  const groups = React.useMemo(() => scenariosByCategory(), []);
  const def = getSalesScenario(scenarioId);
  const dv = def?.dealValue || null;
  const current = dv ? (dealValue && dv.options.includes(dealValue) ? dealValue : dv.default) : null;
  return (
    <div className="sm:col-span-2" data-testid="scenario-picker">
      <label htmlFor={`${idPrefix}-scenario`} className="mb-1 block text-xs font-semibold text-ss-ink2">Sales scenario</label>
      <select
        id={`${idPrefix}-scenario`}
        value={scenarioId}
        onChange={(e) => { onScenarioChange(e.target.value); onDealValueChange(null); }}
        className={selectClassName}
      >
        <option value={NO_SCENARIO}>Industry objection practice (pick an objection)</option>
        {groups.map((g) => (
          <optgroup key={g.id} label={`${g.label} (${g.scenarios.length})`}>
            {g.scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </optgroup>
        ))}
      </select>
      {def ? (
        <div className="mt-3 rounded-lg border border-ss-line p-4 text-sm text-ss-ink2" data-testid="scenario-info">
          <p className="text-[15px] leading-relaxed">{def.description}</p>
          <p className="mt-2"><strong className="text-ss-ink">Your objective:</strong> {def.objective}</p>
          <p className="mt-1"><strong className="text-ss-ink">You will be talking to:</strong> {def.customerRole}.</p>
          {def.offer ? (
            <p className="mt-1" data-testid="scenario-offer"><strong className="text-ss-ink">The offer:</strong> {def.offer.short}, {def.offer.priceLabel}. {def.offer.roi}</p>
          ) : null}
          {dv && current ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-ss-ink2" id={`${idPrefix}-deal-label`}>Training deal size{dv.unit === 'monthly' ? ' (per month)' : dv.unit === 'annual' ? ' (per year)' : ''}</span>
              <div role="radiogroup" aria-labelledby={`${idPrefix}-deal-label`} className="flex flex-wrap gap-2">
                {dv.options.map((o) => (
                  <label key={o} className={`cursor-pointer rounded-full border px-3 py-1 text-sm font-semibold focus-within:outline focus-within:outline-2 focus-within:outline-ss-brand ${current === o ? 'border-ss-action bg-ss-action text-white' : 'border-ss-line text-ss-ink2'}`}>
                    <input type="radio" name={`${idPrefix}-deal`} value={o} checked={current === o} onChange={() => onDealValueChange(o)} className="sr-only" />
                    {money(o)}
                  </label>
                ))}
              </div>
            </div>
          ) : null}
          <p className="mt-3 text-xs text-ss-ink3">Simulated training material. The customer, the budget and every price are made up for practice. They are not real prices or guaranteed results.</p>
        </div>
      ) : null}
    </div>
  );
}
