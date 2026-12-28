// The return-on-investment illustration. It is arithmetic on numbers a person types, nothing else: no figure is looked up, assumed or filled in, and an input
// that is missing leaves the calculation incomplete instead of being replaced by a guess. Every result is hypothetical; the page and the files say so.
//
// Inputs (all optional until the calculation needs them):
//   visitors     visitors to the website in a month            (a count)
//   currentRate  share of visitors who become a lead now        (percent, 0 to 100)
//   targetRate   share the person wants to illustrate           (percent, 0 to 100)
//   closeRate    share of leads who become a sale               (percent, 0 to 100)
//   saleValue    average value of one sale                      (money)
//   margin       gross margin on a sale                         (percent, 0 to 100)
//   investment   what the marketing costs                       (money)
//   period       'month' (the investment is paid every month) or 'once' (paid once, then the benefit is counted over a year)

export const ROI_FIELDS = [
  { id: 'visitors', label: 'Monthly website visitors', unit: 'count', max: 1e9, help: 'From the business’s own analytics. Not measured by this audit.' },
  { id: 'currentRate', label: 'Current lead conversion rate (%)', unit: 'percent', max: 100, help: 'Share of visitors who become an enquiry now.' },
  { id: 'targetRate', label: 'Target lead conversion rate (%)', unit: 'percent', max: 100, help: 'The rate to illustrate. It is a scenario, not a prediction.' },
  { id: 'closeRate', label: 'Sales closing rate (%)', unit: 'percent', max: 100, help: 'Share of enquiries that become a paying customer.' },
  { id: 'saleValue', label: 'Average transaction value', unit: 'money', max: 1e9, help: 'What one sale is worth, before costs.' },
  { id: 'margin', label: 'Gross margin (%)', unit: 'percent', max: 100, help: 'The share of a sale left after the direct cost of delivering it.' },
  { id: 'investment', label: 'Marketing investment', unit: 'money', max: 1e9, help: 'What the proposed marketing costs.' },
];
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD'];
const REQUIRED = ['visitors', 'currentRate', 'targetRate', 'closeRate', 'saleValue', 'margin', 'investment'];

/** One input, as a finite non-negative number within its range, or null when it was left empty or is not a number. */
export function cleanRoiInput(field, value) {
  const f = ROI_FIELDS.find((x) => x.id === field);
  if (!f || value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const cleaned = typeof value === 'number' ? value : String(value).replace(/[, ]/g, '');
  if (cleaned === '') return null; // an empty or blank box is missing, not zero
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0 || n > f.max) return null;
  return Math.round(n * 1e4) / 1e4;
}

export function cleanRoi(input) {
  const x = input && typeof input === 'object' ? input : {};
  const out = {};
  for (const f of ROI_FIELDS) out[f.id] = cleanRoiInput(f.id, x[f.id]);
  out.period = x.period === 'once' ? 'once' : 'month';
  out.currency = CURRENCIES.includes(x.currency) ? x.currency : 'USD';
  return out;
}

const r2 = (n) => Math.round(n * 100) / 100;

/**
 * The illustration. Returns { status: 'empty' | 'incomplete' | 'ready', missing: [field ids], warnings: [text], inputs, results }.
 * results (only when ready): additionalLeads, additionalSales, monthlyRevenue, annualRevenue, monthlyGross, annualGross, annualInvestment, annualNet, roiPercent|null,
 * breakEvenSales (sales a month, or in the first year for a one-off), breakEvenLeads, breakEvenRate (the conversion rate that would just cover the cost), breakEvenMonths|null.
 */
export function calcRoi(raw) {
  const inputs = cleanRoi(raw);
  const missing = REQUIRED.filter((k) => inputs[k] === null);
  if (missing.length === REQUIRED.length) return { status: 'empty', missing, warnings: [], inputs, results: null };
  if (missing.length) return { status: 'incomplete', missing, warnings: [], inputs, results: null };
  const { visitors, currentRate, targetRate, closeRate, saleValue, margin, investment, period } = inputs;
  const warnings = [];
  if (targetRate < currentRate) warnings.push('The target rate is lower than the current rate, so the illustration shows a loss.');
  if (saleValue === 0 || margin === 0 || closeRate === 0) warnings.push('A sale value, margin or closing rate of zero means no gross contribution, so the cost cannot be recovered in this scenario.');
  // Full precision all the way through; each figure is rounded to cents only for display, so small sales counts are not distorted by rounding early.
  const leadsRaw = (visitors * (targetRate - currentRate)) / 100;
  const salesRaw = (leadsRaw * closeRate) / 100;
  const revenueRaw = salesRaw * saleValue;
  const grossRaw = (revenueRaw * margin) / 100;
  const additionalLeads = r2(leadsRaw);
  const additionalSales = r2(salesRaw);
  const monthlyRevenue = r2(revenueRaw);
  const annualRevenue = r2(revenueRaw * 12);
  const monthlyGross = r2(grossRaw);
  const annualGross = r2(grossRaw * 12);
  const annualInvestment = r2(period === 'once' ? investment : investment * 12);
  const annualNet = r2(grossRaw * 12 - (period === 'once' ? investment : investment * 12));
  const roiPercent = annualInvestment > 0 ? r2((annualNet / annualInvestment) * 100) : null;
  // What it would take to just cover the cost. A month for a monthly fee; the first year for a one-off.
  const grossPerSale = (saleValue * margin) / 100;
  const costToCover = period === 'once' ? investment * 1 : investment;
  const monthsCounted = period === 'once' ? 12 : 1;
  const breakEvenSales = grossPerSale > 0 ? r2(costToCover / grossPerSale) : null;
  const perMonth = breakEvenSales === null ? null : r2(breakEvenSales / monthsCounted);
  const breakEvenLeads = perMonth !== null && closeRate > 0 ? r2(perMonth / (closeRate / 100)) : null;
  const breakEvenRate = breakEvenLeads !== null && visitors > 0 ? r2(currentRate + (breakEvenLeads / visitors) * 100) : null;
  const breakEvenMonths = period === 'once' && grossRaw > 0 ? r2(investment / grossRaw) : null;
  if (breakEvenRate !== null && breakEvenRate > 100) warnings.push('Covering the cost would need a conversion rate above one hundred percent, which is not possible with these numbers.');
  return { status: 'ready', missing: [], warnings, inputs, results: { additionalLeads, additionalSales, monthlyRevenue, annualRevenue, monthlyGross, annualGross, annualInvestment, annualNet, roiPercent, breakEvenSales: perMonth, breakEvenLeads, breakEvenRate, breakEvenMonths } };
}

export const money = (n, cur = 'USD') => {
  if (!Number.isFinite(n)) return '–';
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: CURRENCIES.includes(cur) ? cur : 'USD', minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n); } catch { return String(n); }
};
const num = (n) => (Number.isFinite(n) ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n) : '–');

/** The assumptions and results as plain rows for a table: [label, value, kind]. Every row is hypothetical or an assumption the person typed. */
export function roiRows(calc) {
  const c = calc.inputs.currency;
  const I = calc.inputs;
  const assumptions = [
    ['Monthly website visitors', num(I.visitors)], ['Current lead conversion rate', `${num(I.currentRate)}%`], ['Target lead conversion rate', `${num(I.targetRate)}%`],
    ['Sales closing rate', `${num(I.closeRate)}%`], ['Average transaction value', money(I.saleValue, c)], ['Gross margin', `${num(I.margin)}%`],
    [I.period === 'once' ? 'Marketing investment (one-off)' : 'Marketing investment (every month)', money(I.investment, c)],
  ];
  if (calc.status !== 'ready') return { assumptions, results: [] };
  const R = calc.results;
  const results = [
    ['Additional potential leads each month', num(R.additionalLeads)], ['Additional potential sales each month', num(R.additionalSales)],
    ['Hypothetical extra revenue each month', money(R.monthlyRevenue, c)], ['Hypothetical extra revenue each year', money(R.annualRevenue, c)],
    ['Estimated gross contribution each year', money(R.annualGross, c)], ['Marketing investment in the first year', money(R.annualInvestment, c)],
    ['Illustrative net contribution in the first year', money(R.annualNet, c)], ['Illustrative return on investment', R.roiPercent === null ? 'Not calculated (no investment entered)' : `${num(R.roiPercent)}%`],
    [I.period === 'once' ? 'Sales needed each month to recover the cost within a year' : 'Sales needed each month to cover the monthly cost', R.breakEvenSales === null ? 'Not possible with these numbers' : num(R.breakEvenSales)],
    ['Leads needed each month to break even', R.breakEvenLeads === null ? 'Not possible with these numbers' : num(R.breakEvenLeads)],
    ['Conversion rate needed to break even', R.breakEvenRate === null ? 'Not possible with these numbers' : `${num(R.breakEvenRate)}%`],
  ];
  if (R.breakEvenMonths !== null) results.push(['Months of extra gross contribution to recover the one-off cost', num(R.breakEvenMonths)]);
  return { assumptions, results };
}
