// The part of Report 6 that comes from the person's own proposal: packages with their prices, the services in detail, optional monthly services, the return
// illustration and the timeline. It builds the same plain blocks as the rest of the reports, using the helpers it is handed, and reads nothing but the proposal.
import { packageTotals } from './proposal.mjs';
import { calcRoi, money, roiRows } from './roi.mjs';
import { ROI_FIELDS } from './roi.mjs';

const BLANK = '[set by you]';

export function proposalSections(proposal, h) {
  const { p, list, table, callout } = h;
  const cur = (proposal.roi && proposal.roi.currency) || 'USD';
  const S = [];
  const totals = packageTotals(proposal);
  const cell = (n, unpriced, count) => (!count ? '–' : unpriced ? `${n > 0 ? `${money(n, cur)} + ` : ''}${BLANK}` : money(n, cur));
  const rows = totals.map((t) => {
    const pk = proposal.packages.find((x) => x.id === t.id);
    const inc = [...t.services.map((s) => s.name), ...t.extras].join('; ') || 'Nothing chosen yet';
    const oneUnpriced = t.services.filter((s) => s.billing === 'one-time' && s.price === null).length;
    const monUnpriced = t.services.filter((s) => s.billing === 'monthly' && s.price === null).length;
    const oneCount = t.services.filter((s) => s.billing === 'one-time').length;
    const monCount = t.services.filter((s) => s.billing === 'monthly').length;
    return [t.name, `${pk && pk.summary ? `${pk.summary} ` : ''}Includes: ${inc}`, cell(t.oneTime, oneUnpriced, oneCount), monCount ? `${cell(t.monthly, monUnpriced, monCount)} a month` : '–'];
  });
  S.push({ id: 'packages', title: 'Service package options', blocks: [table(['Package', 'What is included', 'One-time price', 'Monthly price'], rows, `Prices are set by the person who prepared this proposal. “${BLANK}” means a price has not been entered yet.`)] });
  const included = proposal.services.filter((s) => s.included);
  if (included.length) {
    S.push({ id: 'services', title: 'The services in detail', blocks: [table(['Service', 'What it covers', 'Deliverables', 'Billing', 'Price'], included.map((s) => [s.name, s.description || '–', s.deliverables.join('; ') || '–', s.billing === 'monthly' ? 'Monthly' : 'One-time', s.price === null ? BLANK : `${money(s.price, cur)}${s.billing === 'monthly' ? ' a month' : ''}`])), p('Services marked as recommendations come from the audit’s findings. Descriptions, deliverables and prices are the proposal writer’s own.', 'note')] });
  }
  const monthly = included.filter((s) => s.billing === 'monthly');
  if (monthly.length) {
    S.push({ id: 'monthly', title: 'Optional monthly marketing services', blocks: [list(monthly.map((s) => ({ text: `${s.name}: ${s.price === null ? BLANK : `${money(s.price, cur)} a month`}${s.description ? `. ${s.description}` : ''}`, kind: 'recommendation' })))] });
  }
  const calc = calcRoi(proposal.roi);
  const roi = [];
  if (calc.status === 'ready') {
    const { assumptions, results } = roiRows(calc);
    roi.push(callout('Hypothetical. These figures come from the numbers listed below, which were typed in by the person preparing this proposal. They are an illustration, not a forecast, and results are not guaranteed.', 'hypothetical'));
    roi.push(table(['Assumption', 'Value'], assumptions, 'These are the assumptions. Change any of them and the illustration changes.'));
    roi.push(p('Illustrative results from those assumptions', 'hypothetical'));
    roi.push(table(['Result', 'Value'], results));
    for (const w of calc.warnings) roi.push(p(w, 'note'));
  } else if (calc.status === 'incomplete') {
    const need = calc.missing.map((m) => (ROI_FIELDS.find((f) => f.id === m) || {}).label || m);
    roi.push(callout(`The return illustration is not shown yet. Still needed: ${need.join('; ')}.`, 'note'));
  } else {
    roi.push(callout('No return scenario has been entered. Add the client’s visitors, conversion rates, closing rate, sale value, margin and the marketing investment to see an illustration. Anything shown would be hypothetical, from numbers you type, and is not a promise.', 'note'));
  }
  S.push({ id: 'roi', title: 'Illustrative return on investment', blocks: roi });
  return S;
}
