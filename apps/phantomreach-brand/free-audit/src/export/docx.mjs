// The Word report: a cover page with the score, the summary and proposal outline, what to fix first, the score by area, the first-screen pictures,
// nearby competitors and every check. Built with the `docx` library from the shared export model.
import { AlignmentType, BorderStyle, Document, HeadingLevel, ImageRun, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from 'docx';
import sharp from 'sharp';
import { BRAND, distanceText, exportModel, toneColor } from './model.mjs';

const FONT = 'Calibri';
const run = (text, o = {}) => new TextRun({ text: String(text), font: FONT, ...o });
const para = (text, o = {}) => new Paragraph({ spacing: { after: 100 }, ...o, children: Array.isArray(text) ? text : [run(text)] });
const h = (text, level = HeadingLevel.HEADING_2) => new Paragraph({ heading: level, spacing: { before: 280, after: 120 }, children: [run(text, { bold: true, color: '111111' })] });
const bullet = (text) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 60 }, children: Array.isArray(text) ? text : [run(text)] });
const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const hair = { style: BorderStyle.SINGLE, size: 4, color: 'D4D4D8' };
const cell = (kids, o = {}) => new TableCell({ margins: { top: 60, bottom: 60, left: 100, right: 100 }, borders: { top: none, left: none, right: none, bottom: hair }, ...o, children: kids });
const th = (text) => cell([para([run(text, { bold: true, size: 18, color: '52525B' })], { spacing: { after: 0 } })]);
const td = (text, o = {}) => cell([para([run(text, { size: 20, ...o })], { spacing: { after: 0 } })]);

async function picture(buf, widthPx) {
  const meta = await sharp(buf).metadata();
  const w = Math.min(widthPx, meta.width || widthPx);
  return new Paragraph({ spacing: { after: 120 }, children: [new ImageRun({ type: 'jpg', data: buf, transformation: { width: w, height: Math.round(w * ((meta.height || 1) / (meta.width || 1))) } })] });
}

/** images: { 'desktop-fold.jpg': Buffer, 'annotated-desktop-fold.jpg': Buffer, ... } (whatever the audit saved). Returns a Buffer. */
export async function docxBuffer(report, images = {}) {
  const m = exportModel(report);
  const kids = [];

  kids.push(new Paragraph({ spacing: { before: 600, after: 60 }, children: [run('WEBSITE AUDIT', { bold: true, size: 20, color: '52525B', characterSpacing: 40 })] }));
  kids.push(new Paragraph({ spacing: { after: 60 }, children: [run(m.host, { bold: true, size: 56, color: '111111' })] }));
  kids.push(para([run(`${m.url}  ·  ${m.date}`, { color: '52525B', size: 20 })]));
  kids.push(new Paragraph({ spacing: { before: 200, after: 200 }, shading: { type: ShadingType.CLEAR, fill: BRAND.lime, color: 'auto' }, children: [
    run(m.overall === null ? '  No score  ' : `  ${m.overall} / 100  `, { bold: true, size: 44, color: '000000' }),
    run(m.overall === null ? '' : `  Grade ${m.grade}${m.partial ? ' (provisional)' : ''}  `, { bold: true, size: 28, color: '000000' }),
  ] }));
  if (m.provisionalNote) kids.push(para([run(m.provisionalNote, { bold: true, color: '92400E', size: 20 })]));
  kids.push(para(`${m.counts.fail} problems and ${m.counts.warn} improvements found.`));

  kids.push(h('In plain English'));
  kids.push(para(m.headline));
  if (m.narrative) {
    m.narrative.split(/\n{2,}/).forEach((t) => kids.push(para(t, { indent: { left: 240 } })));
    kids.push(para([run(`${m.narrativeSource || 'Written by a model'}, from the scores and findings. Check it before you send it on.`, { italics: true, color: '71717A', size: 18 })]));
  }
  if (m.strengths.length) { kids.push(h('Strong', HeadingLevel.HEADING_3)); m.strengths.forEach((x) => kids.push(bullet(`${x.title} (${x.score})`))); }
  if (m.weaknesses.length) { kids.push(h('Weak', HeadingLevel.HEADING_3)); m.weaknesses.forEach((x) => kids.push(bullet(`${x.title} (${x.score})`))); }

  if (m.fixes.length) {
    kids.push(h('Fix these first'));
    m.fixes.forEach((f, i) => kids.push(new Paragraph({ spacing: { after: 90 }, children: [run(`${i + 1}.  `, { bold: true }), run(`${f.area}: `, { bold: true }), run(f.text), ...(f.fix ? [run(`  How to fix: ${f.fix}`, { color: '52525B', italics: true })] : [])] })));
  }
  if (m.quickWins.length) { kids.push(h('Quick wins', HeadingLevel.HEADING_3)); m.quickWins.forEach((x) => kids.push(bullet([run(`${x.area}: `, { bold: true }), run(x.fix)]))); }

  if (m.opportunities.length) {
    kids.push(h('Services this points to'));
    m.opportunities.forEach((o) => {
      kids.push(new Paragraph({ spacing: { after: 20 }, children: [run(o.service, { bold: true }), run(`   ${o.priority === 'high' ? 'HIGH' : 'MEDIUM'} PRIORITY`, { size: 16, color: o.priority === 'high' ? BRAND.bad : BRAND.ok, bold: true })] }));
      kids.push(para(o.pitch, { spacing: { after: o.evidence ? 20 : 120 } }));
      if (o.evidence) kids.push(para([run(`Seen on the site: ${o.evidence}`, { size: 18, color: '71717A' })]));
    });
  }
  if (m.proposal.length) { kids.push(h('Proposal outline')); m.proposal.forEach((t, i) => kids.push(new Paragraph({ spacing: { after: 70 }, children: [run(`${i + 1}.  `, { bold: true }), run(t)] }))); }

  kids.push(h('Score by area'));
  kids.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [
    new TableRow({ tableHeader: true, children: [th('Area'), th('Score'), th('Grade')] }),
    ...m.areas.map((a) => new TableRow({ children: [td(a.title), td(String(a.score), { bold: true, color: toneColor(a.score) }), td(a.grade || '')] })),
  ] }));

  const shots = [['annotated-desktop-fold.jpg', 'desktop-fold.jpg', 'Desktop, first screen', 560], ['annotated-mobile-fold.jpg', 'mobile-fold.jpg', 'Phone, first screen', 220]];
  const present = shots.map(([a, p, label, w]) => [images[a] || images[p], label, w, Boolean(images[a])]).filter((x) => x[0]);
  if (present.length) {
    kids.push(h('How it looks'));
    for (const [buf, label, w, annotated] of present) {
      kids.push(para([run(`${label}${annotated ? ' (problems numbered)' : ''}`, { bold: true, size: 20 })]));
      kids.push(await picture(buf, w));
    }
  }

  if (m.competitors.length) {
    kids.push(h(`Nearby ${m.competitorKind}`));
    kids.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [
      new TableRow({ tableHeader: true, children: [th('Business'), th('Distance'), th('Website')] }),
      ...m.competitors.map((c) => new TableRow({ children: [td(c.name), td(distanceText(c.distanceM)), td(c.website || '–', { color: '52525B' })] })),
    ] }));
    kids.push(para([run('Map data © OpenStreetMap contributors (ODbL). Coverage varies, so treat this as a sample.', { size: 16, color: '71717A', italics: true })]));
  }

  kids.push(h('Every check'));
  for (const c of m.checks) {
    kids.push(new Paragraph({ keepNext: true, spacing: { before: 160, after: 60 }, children: [run(c.title, { bold: true, size: 24 }), run(c.score === null ? '   not scored' : `   ${c.score} · ${c.grade}`, { color: toneColor(c.score), bold: true, size: 20 })] }));
    c.findings.forEach((f) => kids.push(new Paragraph({ bullet: { level: 0 }, spacing: { after: 40 }, children: [run(`${({ pass: 'Pass', warn: 'Improve', fail: 'Problem', info: 'Note' })[f.severity] || 'Note'}: `, { bold: true, size: 20 }), run(f.text, { size: 20 }), ...(f.fix ? [run(`  How to fix: ${f.fix}`, { size: 18, color: '52525B', italics: true })] : [])] })));
  }

  if (m.notes.length) { kids.push(h('How to read this')); m.notes.forEach((n) => kids.push(para([run(n, { size: 18, color: '52525B' })]))); }
  kids.push(para([run('Made with Phantom Reach. No API keys were used for the site checks.', { size: 16, color: '71717A' })], { alignment: AlignmentType.LEFT }));

  const doc = new Document({
    creator: 'Phantom Reach', title: `Website audit: ${m.host}`, description: 'Website audit report',
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [{ properties: { page: { margin: { top: 1000, bottom: 1000, left: 1100, right: 1100 } } }, children: kids }],
  });
  return Packer.toBuffer(doc);
}
