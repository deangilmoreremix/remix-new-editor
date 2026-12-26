// The reports as a Word file: a cover page, then each report with its sections, charts (drawn as pictures from the same SVG), screenshots, tables and a numbered
// source list. Built with the `docx` library from the shared report model. Everything from the audited site is plain text in the file.
import { AlignmentType, BorderStyle, Document, Footer, HeadingLevel, ImageRun, Packer, PageNumber, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import { fitLogo } from '../logo.mjs';
import sharp from 'sharp';
import { chartSvg } from './charts.mjs';
import { KIND_LABEL } from './model.mjs';

const FONT = 'Calibri';
const run = (text, o = {}) => new TextRun({ text: String(text), font: FONT, ...o });
const para = (kids, o = {}) => new Paragraph({ spacing: { after: 100 }, ...o, children: Array.isArray(kids) ? kids : [run(kids)] });
const hair = { style: BorderStyle.SINGLE, size: 4, color: 'D4D4D8' };
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const cell = (kids, o = {}) => new TableCell({ margins: { top: 50, bottom: 50, left: 90, right: 90 }, borders: { top: none, left: none, right: none, bottom: hair }, ...o, children: kids });
const KIND_COLOR = { verified: '166534', recommendation: '3730A3', hypothetical: '92400E' };
const tagRuns = (kind) => (kind && KIND_LABEL[kind] && kind !== 'note' ? [run(`${KIND_LABEL[kind].toUpperCase()}  `, { bold: true, size: 15, color: KIND_COLOR[kind] || '52525B' })] : []);
const refText = (r) => (r && r.length ? `  ${r.map((n) => `[${n}]`).join('')}` : '');
const hex = (c) => String(c || '').replace('#', '').toUpperCase();

async function picture(buf, widthPx, type = 'png') {
  const meta = await sharp(buf).metadata();
  const w = Math.min(widthPx, meta.width || widthPx);
  return new Paragraph({ spacing: { after: 120 }, keepNext: true, children: [new ImageRun({ type, data: buf, transformation: { width: w, height: Math.round(w * ((meta.height || 1) / (meta.width || 1))) } })] });
}
const svgPng = (svg) => sharp(Buffer.from(svg), { density: 192 }).png().toBuffer();

async function blockToDocx(b, ctx) {
  switch (b.t) {
    case 'p': return [para([...tagRuns(b.kind), run(b.text, b.kind === 'note' ? { color: '52525B', size: 20 } : {}), run(refText(b.refs), { size: 16, color: '71717A' })])];
    case 'callout': return [para([run(b.text, { color: '52525B', size: 20 })], { shading: { type: ShadingType.CLEAR, fill: 'F4F4F5', color: 'auto' }, indent: { left: 120 } })];
    case 'list': return b.items.map((i, n) => new Paragraph({ ...(b.ordered ? { numbering: undefined } : { bullet: { level: 0 } }), spacing: { after: 60 }, children: [...(b.ordered ? [run(`${n + 1}.  `, { bold: true })] : []), ...tagRuns(i.kind), run(i.text), run(refText(i.refs), { size: 16, color: '71717A' })] }));
    case 'table': {
      // Wider columns for longer text, never narrower than a short label needs.
      const lens = b.head.map((h, i) => Math.max(h.length, 4, ...b.rows.map((r) => Math.min(String(r[i]).length, 70))));
      const sum = lens.reduce((x, y) => x + y, 0);
      const ws = lens.map((l) => Math.max(700, Math.round(9000 * l / sum)));
      const rows = [new TableRow({ tableHeader: true, cantSplit: true, children: b.head.map((h, i) => cell([para([run(h, { bold: true, size: 17, color: '52525B' })], { spacing: { after: 0 } })], { width: { size: ws[i], type: WidthType.DXA }, shading: { type: ShadingType.CLEAR, fill: 'F4F4F5', color: 'auto' } })) }),
        ...b.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((c, i) => cell([para([run(c, { size: 19 })], { spacing: { after: 0 } })], { width: { size: ws[i], type: WidthType.DXA } })) }))];
      const out = [new Table({ width: { size: ws.reduce((x, y) => x + y, 0), type: WidthType.DXA }, columnWidths: ws, rows })];
      out.push(para([run(b.note || ' ', { size: 16, color: '71717A', italics: true })], { spacing: { after: 140 } }));
      return out;
    }
    case 'kv': return b.rows.map((r) => para([run(`${r.k}:  `, { bold: true, color: '52525B' }), run(r.v, r.state === 'found' ? {} : { italics: true, color: '71717A' }), run(refText(r.refs), { size: 16, color: '71717A' })], { spacing: { after: 50 } }));
    case 'chart': { const png = await svgPng(chartSvg(b, 'light', null)); return [await picture(png, b.kind === 'gauge' ? 170 : 540), para([run(b.alt, { size: 16, color: '71717A', italics: true })])]; }
    case 'palette': return [para(b.colors.map((c) => run(`  ████  ${c}   `, { color: hex(c), font: 'Consolas', size: 20 }))), ...(b.fonts.length ? [para([run(`Fonts: ${b.fonts.join(', ')}`, { size: 20, color: '52525B' })])] : [])];
    case 'image': { const buf = ctx.images[b.name]; if (!buf) return []; return [await picture(buf, b.name.includes('mobile') ? 220 : 560, 'jpg'), para([run(b.caption, { size: 16, color: '71717A', italics: true })])]; }
    default: return [];
  }
}

const H = (text, level = HeadingLevel.HEADING_2, o = {}) => new Paragraph({ heading: level, spacing: { before: 280, after: 120 }, ...o, children: [run(text, { bold: true, color: '111111' })] });

/** which: a report id or 'all'. images: { name: Buffer }. Returns a Buffer. */
export async function reportsDocx(model, which, images = {}) {
  const list = which === 'all' ? model.reports : model.reports.filter((r) => r.id === which);
  if (!list.length) return null;
  const m = model.meta; const ag = m.agency || {};
  const accent = hex((ag.accent || m.accent || '#d9ff00'));
  const ctx = { images };
  const kids = [];
  if (m.logo) { const f = fitLogo(m.logo, 220, 80); kids.push(new Paragraph({ spacing: { before: 200, after: 120 }, children: [new ImageRun({ type: m.logo.ext === 'png' ? 'png' : 'jpg', data: m.logo.buf, transformation: { width: Math.round(f.w), height: Math.round(f.h) }, altText: { name: 'Agency logo', title: 'Agency logo', description: `${ag.name || 'Agency'} logo` } })] })); }
  kids.push(new Paragraph({ spacing: { before: m.logo ? 400 : 800, after: 80 }, children: [run(which === 'all' ? 'MARKETING AND WEBSITE AUDIT PACKAGE' : `REPORT ${list[0].number}`, { bold: true, size: 20, color: '52525B', characterSpacing: 40 })] }));
  kids.push(new Paragraph({ spacing: { after: 80 }, children: [run(which === 'all' ? m.business : list[0].title, { bold: true, size: 56, color: '111111' })] }));
  kids.push(para([run(`${which === 'all' ? '' : `${m.business}  ·  `}${m.url}  ·  ${m.date}`, { color: '52525B', size: 20 })]));
  kids.push(new Paragraph({ spacing: { before: 240, after: 200 }, shading: { type: ShadingType.CLEAR, fill: accent, color: 'auto' }, children: [run(m.score === null ? '  No score  ' : `  ${m.score} / 100  `, { bold: true, size: 44, color: '000000' }), run(m.score === null ? '' : `  Grade ${m.grade}${m.partial ? ' (provisional)' : ''}  `, { bold: true, size: 28, color: '000000' })] }));
  if (m.provisionalNote) kids.push(para([run(m.provisionalNote, { bold: true, color: '92400E', size: 20 })]));
  if (which === 'all') { kids.push(H('In this package', HeadingLevel.HEADING_2)); list.forEach((r) => kids.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: [run(`${r.title}  `, { bold: true }), run(r.subtitle, { color: '52525B', size: 20 })] }))); }
  if (ag.name || ag.contact) {
    kids.push(new Paragraph({ spacing: { before: 600, after: 40 }, children: [run('PREPARED BY', { bold: true, size: 16, color: '52525B', characterSpacing: 30 })] }));
    if (ag.name) kids.push(para([run(ag.name, { bold: true, size: 28 })], { spacing: { after: 20 } }));
    if (ag.tagline) kids.push(para([run(ag.tagline, { color: '52525B' })], { spacing: { after: 20 } }));
    if (ag.contact) kids.push(para([run(ag.contact, { color: '52525B' })]));
  }
  kids.push(para([run('“Verified” means the audit saw it on the public website. “Recommendation” is a suggestion. “Hypothetical” is an illustration from numbers a person typed. None of it is a guarantee.', { size: 18, color: '71717A', italics: true })], { spacing: { before: 400 } }));

  for (const rep of list) {
    kids.push(new Paragraph({ pageBreakBefore: true, spacing: { after: 40 }, children: [run(`REPORT ${rep.number}`, { bold: true, size: 16, color: '52525B', characterSpacing: 30 })] }));
    kids.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { after: 60 }, children: [run(rep.title, { bold: true, size: 40, color: '111111' })] }));
    kids.push(para([run(rep.subtitle, { color: '52525B' })]));
    for (const s of rep.sections) {
      kids.push(H(s.title));
      for (const b of s.blocks) kids.push(...(await blockToDocx(b, ctx)));
    }
  }
  const doc = new Document({
    creator: ag.name || 'SmartReports', title: which === 'all' ? `Audit package: ${m.business}` : `${list[0].title}: ${m.business}`, description: 'SmartReports',
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [{ properties: { page: { margin: { top: 1000, bottom: 1000, left: 1100, right: 1100 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [run(`${ag.name ? `${ag.name}  ·  ` : ''}${m.business}  ·  page `, { size: 16, color: '71717A' }), new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 16, color: '71717A' })] })] }) },
      children: kids }],
  });
  return Packer.toBuffer(doc);
}
