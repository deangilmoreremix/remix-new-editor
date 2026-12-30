// The reports as an Excel workbook: a cover sheet, then one sheet per report with every section's tables and lists as cells, and its sources at the end. Text from the
// audited site is written as a plain string (never a formula). Charts are not drawn in Excel; the numbers behind each one are written as a table instead.
import { fitLogo } from '../logo.mjs';
import ExcelJS from 'exceljs';
import { KIND_LABEL } from './model.mjs';

const argb = (hex) => `FF${String(hex || '#d9ff00').replace('#', '').toUpperCase()}`;
const SHEET_BAD = /[\\/?*[\]:]/g;
const refText = (r) => (r && r.length ? r.map((n) => `[${n}]`).join('') : '');
const kindText = (k) => (k && KIND_LABEL[k] && k !== 'note' ? KIND_LABEL[k] : '');
const str = (v) => String(v == null ? '' : v);

function write(ws, rep, accent, wb = null, logo = null) {
  ws.columns = [{ width: 34 }, { width: 62 }, { width: 22 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
  if (wb && logo) { const f = fitLogo(logo, 200, 70); ws.addImage(wb.addImage({ buffer: logo.buf, extension: logo.ext }), { tl: { col: 2, row: 0 }, ext: { width: Math.round(f.w), height: Math.round(f.h) }, editAs: 'oneCell' }); }
  const title = ws.addRow([rep.title]); title.font = { bold: true, size: 16 }; ws.addRow([rep.subtitle]).font = { color: { argb: 'FF52525B' } };
  ws.addRow([]);
  const bold = (r) => { r.font = { bold: true }; };
  for (const s of rep.sections) {
    const h = ws.addRow([s.title]); h.font = { bold: true, size: 13 }; h.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: accent } };
    for (const b of s.blocks) {
      if (b.t === 'p' || b.t === 'callout') { const r = ws.addRow([b.text, kindText(b.kind), refText(b.refs)]); r.getCell(1).alignment = { wrapText: true, vertical: 'top' }; r.getCell(2).font = { italic: true, color: { argb: 'FF52525B' } }; }
      else if (b.t === 'list') b.items.forEach((i, n) => { const r = ws.addRow([`${b.ordered ? `${n + 1}. ` : '• '}${i.text}`, kindText(i.kind), refText(i.refs)]); r.getCell(1).alignment = { wrapText: true, vertical: 'top' }; r.getCell(2).font = { italic: true, color: { argb: 'FF52525B' } }; });
      else if (b.t === 'kv') b.rows.forEach((x) => { const r = ws.addRow([x.k, x.v, refText(x.refs)]); r.getCell(1).font = { bold: true }; r.getCell(2).alignment = { wrapText: true, vertical: 'top' }; if (x.state !== 'found') r.getCell(2).font = { italic: true, color: { argb: 'FF71717A' } }; });
      else if (b.t === 'table') {
        const hr = ws.addRow(b.head); hr.font = { bold: true, color: { argb: 'FF52525B' } }; hr.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F4F5' } }; });
        b.rows.forEach((x) => { const r = ws.addRow(x.map(str)); r.eachCell((c) => { c.alignment = { wrapText: true, vertical: 'top' }; }); });
        if (b.note) ws.addRow([b.note]).font = { italic: true, color: { argb: 'FF71717A' } };
      } else if (b.t === 'chart') {
        const hr = ws.addRow([`Chart: ${b.alt}`]); bold(hr);
        if (b.kind === 'gauge') ws.addRow(['Overall score', b.data.value === null ? 'not scored' : b.data.value, b.data.grade || '']);
        else if (b.kind === 'bars') (b.data.items || []).forEach((i) => ws.addRow([i.label, i.value === null || i.value === undefined ? 'not measured' : i.value]));
        else if (b.kind === 'compare') { const keyOf = (o) => o.host || o.name; const cols = new Map(); for (const r of b.data.rows) for (const o of r.others) if (!cols.has(keyOf(o))) cols.set(keyOf(o), o); /* competitors that share a display name stay separate columns */ const dup = (n) => [...cols.values()].filter((c) => c.name === n).length > 1; const heads = [...cols.entries()].map(([k, o]) => (dup(o.name) && o.host ? `${o.name} (${o.host})` : o.name)); ws.addRow(['Measure', 'You', ...heads]); b.data.rows.forEach((r) => ws.addRow([r.label, r.you, ...[...cols.keys()].map((k) => { const o = r.others.find((x) => keyOf(x) === k); return o && o.value !== null && o.value !== undefined ? o.value : 'not measured'; })])); }
      } else if (b.t === 'palette') ws.addRow(['Brand colours', b.colors.join(', ')]);
      else if (b.t === 'image') ws.addRow([`[Picture: ${b.caption}. It is in the Word, PowerPoint and web versions.]`]).font = { italic: true, color: { argb: 'FF71717A' } };
    }
    ws.addRow([]);
  }
}

/** which: a report id or 'all'. Returns a Buffer. */
export async function reportsXlsx(model, which) {
  const list = which === 'all' ? model.reports : model.reports.filter((r) => r.id === which);
  if (!list.length) return null;
  const m = model.meta; const ag = m.agency || {};
  const accent = argb(ag.accent || m.accent);
  const wb = new ExcelJS.Workbook();
  wb.creator = ag.name || 'SmartReports'; wb.created = new Date(`${m.date}T00:00:00Z`);
  if (which === 'all') {
    const ws = wb.addWorksheet('Cover'); ws.columns = [{ width: 30 }, { width: 80 }];
    if (m.logo) { const f = fitLogo(m.logo, 220, 80); ws.addImage(wb.addImage({ buffer: m.logo.buf, extension: m.logo.ext }), { tl: { col: 0, row: 0 }, ext: { width: Math.round(f.w), height: Math.round(f.h) }, editAs: 'oneCell' }); for (let i = 0; i < 5; i++) ws.addRow([]); }
    ws.addRow(['Marketing and website audit package']).font = { bold: true, size: 18 };
    [['Business', m.business], ['Website', m.url], ['Date', m.date], ['Overall score', m.score === null ? 'not scored' : `${m.score}/100 (grade ${m.grade}${m.partial ? ', provisional' : ''})`], ...(m.provisionalNote ? [['Note', m.provisionalNote]] : []), ...(ag.name ? [['Prepared by', ag.name]] : []), ...(ag.contact ? [['Contact', ag.contact]] : [])].forEach((r) => { const x = ws.addRow(r); x.getCell(1).font = { bold: true }; x.getCell(2).alignment = { wrapText: true }; });
    ws.addRow([]); ws.addRow(['Reports in this workbook']).font = { bold: true };
    list.forEach((r) => ws.addRow([r.title, r.subtitle]));
    ws.addRow([]); ws.addRow(['Verified = seen on the public website. Recommendation = a suggestion. Hypothetical = an illustration from numbers a person typed. Nothing here is a guarantee.']).font = { italic: true, color: { argb: 'FF71717A' } };
  }
  for (const rep of list) write(wb.addWorksheet(`${rep.number}. ${rep.short}`.replace(SHEET_BAD, ' ').slice(0, 31)), rep, accent, wb, which === 'all' ? null : m.logo);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
