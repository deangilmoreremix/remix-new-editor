// The reports as a PowerPoint deck: a cover, then for each report a title slide and slides for its sections. Long lists and tables are split over several
// slides so nothing runs off the page. Dark slides with the lime accent (the SmartVideo look); charts are drawn as pictures from the same SVG as the other formats.
import { fitLogo } from '../logo.mjs';
import PptxGenJS from 'pptxgenjs';
import sharp from 'sharp';
import { chartSvg } from './charts.mjs';
import { BRAND } from '../export/model.mjs';
import { KIND_LABEL } from './model.mjs';

const W = 13.333; const FONT = 'Calibri';
const txt = (slide, text, o) => slide.addText(Array.isArray(text) ? text : String(text), { fontFace: FONT, color: BRAND.text, ...o });
const hex6 = (c) => String(c || '').replace('#', '').toUpperCase();
const KIND_COLOR = { verified: BRAND.good, recommendation: '818CF8', hypothetical: BRAND.ok };
const tagRun = (kind) => (kind && KIND_LABEL[kind] && kind !== 'note' ? [{ text: `${KIND_LABEL[kind].toUpperCase()}  `, options: { bold: true, fontSize: 10, color: KIND_COLOR[kind] || BRAND.muted } }] : []);
const refText = (r) => (r && r.length ? `  ${r.map((n) => `[${n}]`).join('')}` : '');
const png = (svg) => sharp(Buffer.from(svg), { density: 192 }).png().toBuffer();

function frame(pptx, accent, title, sub) {
  const s = pptx.addSlide();
  s.background = { color: BRAND.dark };
  s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.12, h: 7.5, fill: { color: accent }, line: { color: accent, width: 0 } });
  if (title) txt(s, title, { x: 0.6, y: 0.3, w: W - 1.2, h: 0.65, fontSize: 26, bold: true, fit: 'shrink' });
  if (sub) txt(s, sub, { x: 0.6, y: 0.92, w: W - 1.2, h: 0.3, fontSize: 12, color: BRAND.muted });
  return s;
}
const footer = (s, text) => txt(s, text, { x: 0.6, y: 7.1, w: W - 1.2, h: 0.28, fontSize: 9, color: BRAND.muted });

// Budget in inches of the 5.7 available under the title.
const BUDGET = 5.6;
const lines = (t, per) => Math.max(1, Math.ceil(String(t).length / per));
function cost(b) {
  switch (b.t) {
    case 'p': case 'callout': return lines(b.text, 120) * 0.27 + 0.12;
    case 'list': return b.items.reduce((n, i) => n + lines(i.text, 112) * 0.27 + 0.06, 0);
    case 'kv': return b.rows.reduce((n, r) => n + Math.max(lines(r.v, 85) * 0.27, 0.3) + 0.04, 0);
    case 'table': return 0.34 + b.rows.reduce((n, r) => n + Math.max(...r.map((c, i) => lines(c, Math.floor(120 / b.head.length) + (i === 0 ? 0 : 0)) * 0.22), 1) * 1 + 0.1, 0);
    case 'chart': return b.kind === 'gauge' ? 2.6 : b.kind === 'bars' ? Math.min(5.4, 0.8 + (b.data.items || []).length * 0.3) : 3.4;
    case 'image': return b.name.includes('mobile') ? 4.2 : 3.6;
    case 'palette': return 0.9;
    default: return 0.3;
  }
}
/** Cut a block that is too big for one slide into pieces that each fit. */
function pieces(b) {
  if (b.t === 'list') { const out = []; let cur = []; let c = 0; for (const i of b.items) { const k = lines(i.text, 112) * 0.27 + 0.06; if (cur.length && c + k > BUDGET - 0.3) { out.push({ ...b, items: cur }); cur = []; c = 0; } cur.push(i); c += k; } if (cur.length) out.push({ ...b, items: cur }); return out; }
  if (b.t === 'table') { const out = []; let cur = []; let c = 0.34; for (const r of b.rows) { const k = Math.max(...r.map((x) => lines(x, Math.floor(120 / b.head.length)) * 0.22), 1) + 0.1; if (cur.length && c + k > BUDGET - 0.5) { out.push({ ...b, rows: cur, note: undefined }); cur = []; c = 0.34; } cur.push(r); c += k; } if (cur.length) out.push({ ...b, rows: cur }); return out; }
  if (b.t === 'kv') { const out = []; let cur = []; let c = 0; for (const r of b.rows) { const k = Math.max(lines(r.v, 85) * 0.27, 0.3) + 0.04; if (cur.length && c + k > BUDGET - 0.3) { out.push({ ...b, rows: cur }); cur = []; c = 0; } cur.push(r); c += k; } if (cur.length) out.push({ ...b, rows: cur }); return out; }
  return [b];
}
function paginate(blocks) {
  const slides = []; let cur = []; let used = 0;
  for (const piece of blocks.flatMap(pieces)) {
    const c = cost(piece);
    if (cur.length && used + c > BUDGET) { slides.push(cur); cur = []; used = 0; }
    cur.push(piece); used += c;
  }
  if (cur.length) slides.push(cur);
  return slides;
}

async function drawBlocks(pptx, s, blocks, ctx) {
  let y = 1.35;
  for (const b of blocks) {
    const c = cost(b);
    if (b.t === 'p') txt(s, [...tagRun(b.kind), { text: b.text, options: { color: b.kind === 'note' ? BRAND.muted : BRAND.text } }, { text: refText(b.refs), options: { fontSize: 10, color: BRAND.muted } }], { x: 0.6, y, w: W - 1.2, h: c - 0.05, fontSize: 15, valign: 'top', fit: 'shrink' });
    else if (b.t === 'callout') { s.addShape(pptx.ShapeType.rect, { x: 0.6, y, w: W - 1.2, h: c - 0.05, fill: { color: BRAND.card }, line: { color: BRAND.line, width: 1 } }); txt(s, b.text, { x: 0.75, y, w: W - 1.5, h: c - 0.05, fontSize: 13, color: BRAND.muted, valign: 'middle', fit: 'shrink' }); }
    else if (b.t === 'list') {
      const runs = b.items.flatMap((i, n) => {
        const item = [...(b.ordered ? [{ text: `${n + 1}.  `, options: { bold: true } }] : []), ...tagRun(i.kind), { text: i.text, options: {} }, { text: refText(i.refs), options: { fontSize: 10, color: BRAND.muted, breakLine: true } }];
        if (!b.ordered) item[0] = { ...item[0], options: { ...item[0].options, bullet: true } };
        return item;
      });
      txt(s, runs, { x: 0.6, y, w: W - 1.2, h: c, fontSize: 14, valign: 'top', fit: 'shrink', paraSpaceAfter: 4 });
    }
    else if (b.t === 'kv') txt(s, b.rows.flatMap((r) => [{ text: `${r.k}:  `, options: { bold: true, color: BRAND.muted } }, { text: r.v, options: { color: r.state === 'found' ? BRAND.text : BRAND.muted, italic: r.state !== 'found' } }, { text: refText(r.refs), options: { fontSize: 10, color: BRAND.muted, breakLine: true } }]), { x: 0.6, y, w: W - 1.2, h: c, fontSize: 14, valign: 'top', fit: 'shrink', paraSpaceAfter: 4 });
    else if (b.t === 'table') {
      const colW = (() => { const total = W - 1.2; const lens = b.head.map((h, i) => Math.max(h.length, ...b.rows.map((r) => Math.min(String(r[i]).length, 60)), 4)); const sum = lens.reduce((a, x) => a + x, 0); return lens.map((l) => Math.max(0.8, total * l / sum)); })();
      const scale = (W - 1.2) / colW.reduce((a, x) => a + x, 0);
      const rows = [b.head.map((h) => ({ text: h, options: { bold: true, color: BRAND.muted, fill: { color: BRAND.card }, fontSize: 11 } })), ...b.rows.map((r) => r.map((c2) => ({ text: String(c2), options: { color: BRAND.text, fontSize: 11 } })))];
      s.addTable(rows, { x: 0.6, y, w: W - 1.2, colW: colW.map((x) => x * scale), fontFace: FONT, border: { type: 'solid', pt: 0.5, color: BRAND.line }, valign: 'top', margin: [0.04, 0.06, 0.04, 0.06] });
      if (b.note) txt(s, b.note, { x: 0.6, y: Math.min(6.85, y + c), w: W - 1.2, h: 0.25, fontSize: 9, color: BRAND.muted, italic: true });
    } else if (b.t === 'chart') {
      const buf = await png(chartSvg(b, 'dark', null)); const meta = await sharp(buf).metadata();
      const maxH = b.kind === 'gauge' ? 2.5 : b.kind === 'bars' ? cost(b) - 0.1 : 3.3; const maxW = b.kind === 'gauge' ? 2.5 : W - 1.2;
      let w = maxW; let h = w * (meta.height / meta.width); if (h > maxH) { h = maxH; w = h * (meta.width / meta.height); }
      s.addImage({ data: `image/png;base64,${buf.toString('base64')}`, x: 0.6, y, w, h });
    } else if (b.t === 'image') {
      const buf = ctx.images[b.name]; if (buf) { const meta = await sharp(buf).metadata(); const maxH = b.name.includes('mobile') ? 4.0 : 3.4; let h = maxH; let w = h * (meta.width / meta.height); if (w > W - 1.2) { w = W - 1.2; h = w * (meta.height / meta.width); } s.addImage({ data: `image/jpeg;base64,${buf.toString('base64')}`, x: 0.6, y, w, h }); txt(s, b.caption, { x: 0.6, y: y + h + 0.02, w: W - 1.2, h: 0.25, fontSize: 9, color: BRAND.muted, italic: true }); }
    } else if (b.t === 'palette') {
      b.colors.slice(0, 8).forEach((col, i) => { s.addShape(pptx.ShapeType.rect, { x: 0.6 + i * 1.5, y, w: 0.5, h: 0.5, fill: { color: hex6(col) }, line: { color: BRAND.line, width: 1 } }); txt(s, col, { x: 1.15 + i * 1.5, y, w: 0.95, h: 0.5, fontSize: 11, color: BRAND.muted, valign: 'middle' }); });
      if (b.fonts.length) txt(s, `Fonts: ${b.fonts.join(', ')}`, { x: 0.6, y: y + 0.55, w: 8, h: 0.3, fontSize: 12, color: BRAND.muted });
    }
    y += c;
  }
}

/** which: a report id or 'all'. images: { name: Buffer }. Returns a Buffer. */
export async function reportsPptx(model, which, images = {}) {
  const list = which === 'all' ? model.reports : model.reports.filter((r) => r.id === which);
  if (!list.length) return null;
  const m = model.meta; const ag = m.agency || {};
  const accent = hex6(ag.accent || m.accent || '#d9ff00');
  const ctx = { images };
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; pptx.title = which === 'all' ? `Audit package: ${m.business}` : `${list[0].title}: ${m.business}`; pptx.author = ag.name || 'SmartReports';
  const foot = `${ag.name ? `${ag.name}  ·  ` : ''}${m.business}  ·  ${m.date}`;

  let s = frame(pptx, accent);
  txt(s, which === 'all' ? 'MARKETING AND WEBSITE AUDIT PACKAGE' : `REPORT ${list[0].number}`, { x: 0.6, y: 1.2, w: 9, h: 0.4, fontSize: 14, color: BRAND.muted, charSpacing: 4 });
  txt(s, which === 'all' ? m.business : list[0].title, { x: 0.6, y: 1.7, w: 8.6, h: 1.4, fontSize: 42, bold: true, fit: 'shrink', valign: 'top' });
  txt(s, `${which === 'all' ? '' : `${m.business}  ·  `}${m.url}  ·  ${m.date}`, { x: 0.6, y: 3.25, w: 8.6, h: 0.4, fontSize: 14, color: BRAND.muted });
  s.addImage({ data: `image/png;base64,${(await png(chartSvg({ kind: 'gauge', data: { value: m.score, grade: m.grade } }, 'dark', null))).toString('base64')}`, x: 9.7, y: 1.5, w: 3, h: 3 });
  if (m.logo) { const f = fitLogo(m.logo, 2.6, 0.75); s.addImage({ data: `${m.logo.type};base64,${m.logo.buf.toString('base64')}`, x: 0.6 + 0, y: 0.35, w: f.w, h: f.h, altText: `${ag.name || 'Agency'} logo` }); }
  if (m.provisionalNote) txt(s, m.provisionalNote, { x: 9.2, y: 4.7, w: 3.8, h: 0.9, fontSize: 12, align: 'center', color: BRAND.ok, valign: 'top', fit: 'shrink' });
  if (ag.name || ag.contact) txt(s, [{ text: 'PREPARED BY\n', options: { fontSize: 11, color: BRAND.muted, bold: true } }, ...(ag.name ? [{ text: `${ag.name}\n`, options: { fontSize: 20, bold: true } }] : []), ...(ag.tagline ? [{ text: `${ag.tagline}\n`, options: { fontSize: 13, color: BRAND.muted } }] : []), ...(ag.contact ? [{ text: ag.contact, options: { fontSize: 13, color: BRAND.muted } }] : [])], { x: 0.6, y: 4.5, w: 8, h: 1.6, valign: 'top' });
  footer(s, 'Verified = seen on the public site. Recommendation = a suggestion. Hypothetical = an illustration from numbers a person typed. Nothing here is a guarantee.');

  if (which === 'all') {
    s = frame(pptx, accent, 'In this package');
    txt(s, list.flatMap((r) => [{ text: `${r.title}  `, options: { bold: true } }, { text: r.subtitle, options: { color: BRAND.muted, breakLine: true } }]), { x: 0.6, y: 1.3, w: W - 1.2, h: 5, fontSize: 16, valign: 'top', paraSpaceAfter: 8 });
    footer(s, foot);
  }
  for (const rep of list) {
    s = frame(pptx, accent);
    txt(s, `REPORT ${rep.number}`, { x: 0.6, y: 2.4, w: 8, h: 0.4, fontSize: 14, color: BRAND.muted, charSpacing: 4 });
    txt(s, rep.title, { x: 0.6, y: 2.9, w: W - 1.5, h: 1.1, fontSize: 38, bold: true, fit: 'shrink', valign: 'top' });
    txt(s, rep.subtitle, { x: 0.6, y: 4.1, w: W - 1.5, h: 0.6, fontSize: 16, color: BRAND.muted });
    footer(s, foot);
    for (const sec of rep.sections) {
      const pages = paginate(sec.blocks);
      for (let i = 0; i < pages.length; i++) {
        s = frame(pptx, accent, i ? `${sec.title} (cont.)` : sec.title, rep.title);
        await drawBlocks(pptx, s, pages[i], ctx);
        footer(s, foot);
      }
    }
  }
  return Buffer.from(await pptx.write({ outputType: 'nodebuffer' }));
}
