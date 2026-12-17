// The Excel workbook: a summary, the score by area, the fix list, every check, nearby competitors, and an ROI sheet whose cells are live formulas so
// the agency can change the numbers in front of a client. Built with exceljs from the shared export model. Every cell from the audited site is a
// plain text value, never a formula.
import ExcelJS from 'exceljs';
import '../ui/roi.js';
import { BRAND, distanceText, exportModel } from './model.mjs';

const { roi } = globalThis.PhantomRoi;
const argb = (hex) => `FF${hex}`;
const HEAD = { font: { bold: true, color: { argb: argb('000000') }, name: 'Calibri' }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(BRAND.lime) } }, alignment: { vertical: 'middle', wrapText: true } };
const WRAP = { vertical: 'top', wrapText: true };

function sheet(wb, name, columns, rows) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = columns.map(([header, width]) => ({ header, width }));
  ws.getRow(1).eachCell((c) => Object.assign(c, HEAD));
  rows.forEach((r) => { const row = ws.addRow(r); row.eachCell((c) => { c.alignment = WRAP; }); });
  return ws;
}

/** Returns a Buffer. The ROI sheet starts from the defaults; its inputs are the yellow cells. */
export async function xlsxBuffer(report, roiInputs) {
  const m = exportModel(report);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Phantom Reach';
  wb.created = new Date();

  const summary = sheet(wb, 'Summary', [['Item', 26], ['Value', 90]], [
    ['Site', m.host], ['Address', m.url], ['Audited', m.date],
    ['Score', m.overall === null ? 'not scored' : m.overall], ['Grade', `${m.grade || ''}${m.partial && m.grade ? ' (provisional)' : ''}`],
    ...(m.provisionalNote ? [['Note', m.provisionalNote]] : []),
    ['Problems', m.counts.fail], ['Improvements', m.counts.warn],
    ['In plain English', m.headline], ...(m.narrative ? [['Written summary', m.narrative]] : []),
    ...m.proposal.map((t, i) => [i === 0 ? 'Proposal outline' : '', t]),
  ]);
  summary.getColumn(1).font = { bold: true, name: 'Calibri' };

  sheet(wb, 'Score by area', [['Area', 34], ['Score', 10], ['Grade', 10]], m.areas.map((a) => [a.title, a.score, a.grade || '']))
    .addConditionalFormatting({ ref: 'B2:B60', rules: [{ type: 'dataBar', cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 100 }], color: { argb: argb(BRAND.lime) }, priority: 1 }] });

  sheet(wb, 'Fix these first', [['#', 5], ['Area', 22], ['Impact', 10], ['Problem', 60], ['How to fix', 60]], m.fixes.map((f, i) => [i + 1, f.area, f.impact, f.text, f.fix]));

  const checks = [];
  m.checks.forEach((c) => c.findings.forEach((f) => checks.push([c.title, c.score === null ? '' : c.score, f.severity, f.text, f.fix])));
  sheet(wb, 'Every check', [['Area', 28], ['Area score', 11], ['Result', 10], ['Finding', 70], ['How to fix', 60]], checks);

  if (m.opportunities.length) sheet(wb, 'Services', [['Service', 30], ['Priority', 10], ['What it fixes', 70], ['Seen on the site', 60]], m.opportunities.map((o) => [o.service, o.priority, o.pitch, o.evidence]));
  if (m.competitors.length) sheet(wb, `Nearby ${m.competitorKind}`.slice(0, 31), [['Business', 40], ['Distance', 12], ['Website', 40]], m.competitors.map((c) => [c.name, distanceText(c.distanceM), c.website || '']));

  // ROI: inputs in B3:B7 (yellow), everything else is a formula with the same maths as the report card.
  const r = roi(roiInputs);
  const ws = wb.addWorksheet('ROI estimate');
  ws.columns = [{ width: 46 }, { width: 18 }, { width: 70 }];
  ws.addRow(['ROI estimate (an illustration, not a measurement)']).font = { bold: true, size: 14, name: 'Calibri' };
  ws.addRow(['Change the yellow cells. Nothing here is measured from the audited site.']).font = { italic: true, color: { argb: argb('71717A') }, name: 'Calibri' };
  const inputs = [['Visitors a month', r.visitors, 'Check the business’s own analytics.'], ['Visitors who enquire now (%)', r.conversionPct, 'Calls, forms and bookings as a share of visitors.'], ['Improvement in that rate (%)', r.liftPct, 'A relative lift, for example 20 means 2% becomes 2.4%.'], ['Enquiries that become customers (%)', r.closePct, 'The business’s close rate.'], ['Average sale value', r.saleValue, 'What one customer is worth.']];
  inputs.forEach((x) => ws.addRow(x));
  for (let i = 3; i <= 7; i++) ws.getCell(`B${i}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb('FFF9C4') } };
  ws.addRow([]);
  const outputs = [
    ['Enquiries a month now', { formula: 'B3*B4/100', result: r.leadsNow }],
    ['Enquiries a month after', { formula: 'MIN(B3,B9*(1+B5/100))', result: r.leadsAfter }],
    ['Extra enquiries a month', { formula: 'B10-B9', result: r.extraLeads }],
    ['Extra customers a month', { formula: 'B11*B6/100', result: r.extraCustomers }],
    ['Extra revenue a month', { formula: 'B12*B7', result: r.monthly }],
    ['Extra revenue a year', { formula: 'B13*12', result: r.yearly }],
  ];
  outputs.forEach((x) => ws.addRow(x));
  for (let i = 9; i <= 14; i++) { ws.getCell(`A${i}`).font = { bold: i >= 13, name: 'Calibri' }; ws.getCell(`B${i}`).numFmt = i >= 13 ? '#,##0' : '#,##0.0'; }

  return Buffer.from(await wb.xlsx.writeBuffer());
}
