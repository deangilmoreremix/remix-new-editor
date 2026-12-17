// The PowerPoint deck: title with the score, in plain English, fix these first, score by area, how it looks, services and proposal, nearby
// competitors. Dark slides with the lime accent, built with pptxgenjs from the shared export model.
import PptxGenJS from 'pptxgenjs';
import sharp from 'sharp';
import { BRAND, distanceText, exportModel, toneColor } from './model.mjs';

const W = 13.333;
const FONT = 'Calibri';
// Text runs ([{ text, options }]) go through as they are; anything else is a plain string.
const txt = (slide, text, o) => slide.addText(Array.isArray(text) ? text : String(text), { fontFace: FONT, color: BRAND.text, ...o });

function frame(pptx, title) {
  const s = pptx.addSlide();
  s.background = { color: BRAND.dark };
  s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.12, h: 7.5, fill: { color: BRAND.lime }, line: { color: BRAND.lime, width: 0 } });
  if (title) txt(s, title, { x: 0.6, y: 0.35, w: W - 1.2, h: 0.7, fontSize: 28, bold: true });
  return s;
}

async function image(slide, buf, box) {
  const m = await sharp(buf).metadata();
  const ratio = (m.width || 1) / (m.height || 1);
  let w = box.w; let h = w / ratio;
  if (h > box.h) { h = box.h; w = h * ratio; }
  slide.addImage({ data: `image/jpeg;base64,${buf.toString('base64')}`, x: box.x + (box.w - w) / 2, y: box.y, w, h });
}

/** images: { 'desktop-fold.jpg': Buffer, 'annotated-desktop-fold.jpg': Buffer, ... }. Returns a Buffer. */
export async function pptxBuffer(report, images = {}) {
  const m = exportModel(report);
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = `Website audit: ${m.host}`;
  pptx.author = 'Phantom Reach';

  // 1. Title
  let s = frame(pptx);
  txt(s, 'WEBSITE AUDIT', { x: 0.6, y: 1.3, w: 8, h: 0.4, fontSize: 14, color: BRAND.muted, charSpacing: 4 });
  txt(s, m.host, { x: 0.6, y: 1.8, w: 8.6, h: 1.2, fontSize: 44, bold: true, fit: 'shrink' });
  txt(s, `${m.url}  ·  ${m.date}`, { x: 0.6, y: 3.1, w: 8.6, h: 0.4, fontSize: 14, color: BRAND.muted });
  txt(s, `${m.counts.fail} problems and ${m.counts.warn} improvements found`, { x: 0.6, y: 3.7, w: 8.6, h: 0.5, fontSize: 18 });
  s.addShape(pptx.ShapeType.ellipse, { x: 9.6, y: 1.7, w: 3, h: 3, fill: { color: BRAND.card }, line: { color: toneColor(m.overall), width: 8 } });
  txt(s, m.overall === null ? '–' : String(m.overall), { x: 9.6, y: 2.2, w: 3, h: 1.3, fontSize: 66, bold: true, align: 'center', color: toneColor(m.overall) });
  txt(s, m.overall === null ? 'not scored' : `Grade ${m.grade}${m.partial ? ' (provisional)' : ''}`, { x: 9.6, y: 3.5, w: 3, h: 0.5, fontSize: 18, align: 'center', color: BRAND.muted });
  if (m.provisionalNote) txt(s, m.provisionalNote, { x: 9.2, y: 4.9, w: 3.8, h: 0.9, fontSize: 12, align: 'center', color: BRAND.ok, valign: 'top', fit: 'shrink' });

  // 2. In plain English
  s = frame(pptx, 'In plain English');
  txt(s, m.narrative ? m.narrative.split(/\n{2,}/)[0] : m.headline, { x: 0.6, y: 1.2, w: W - 1.2, h: 1.6, fontSize: 20, valign: 'top', fit: 'shrink' });
  const list = (items, x, label, color) => {
    txt(s, label, { x, y: 3.1, w: 5.6, h: 0.4, fontSize: 14, bold: true, color });
    txt(s, items.length ? items.map((i) => ({ text: `${i.title}  ${i.score}`, options: { bullet: true, breakLine: true } })) : [{ text: 'None', options: { color: BRAND.muted } }], { x, y: 3.55, w: 5.6, h: 2.6, fontSize: 16, valign: 'top' });
  };
  list(m.strengths, 0.6, 'STRONG', BRAND.good);
  list(m.weaknesses, 6.8, 'WEAK', BRAND.bad);
  if (m.narrative) txt(s, `${m.narrativeSource || 'Written by a model'}, from the scores and findings.`, { x: 0.6, y: 6.8, w: 9, h: 0.3, fontSize: 11, color: BRAND.muted, italic: true });

  // 3. Fix these first
  if (m.fixes.length) {
    s = frame(pptx, 'Fix these first');
    txt(s, m.fixes.slice(0, 6).map((f, i) => ({ text: `${i + 1}.  ${f.area}: ${f.text}${f.fix ? `  —  ${f.fix}` : ''}`, options: { breakLine: true, paraSpaceAfter: 8 } })), { x: 0.6, y: 1.2, w: W - 1.2, h: 5.6, fontSize: 15, valign: 'top', fit: 'shrink' });
  }

  // 4. Score by area
  if (m.areas.length) {
    s = frame(pptx, 'Score by area');
    const rows = m.areas.slice(0, 14);
    const step = Math.min(0.42, 5.6 / rows.length);
    rows.forEach((a, i) => {
      const y = 1.3 + i * step;
      txt(s, a.title, { x: 0.6, y, w: 3.6, h: step * 0.9, fontSize: 13, valign: 'middle' });
      s.addShape(pptx.ShapeType.rect, { x: 4.3, y: y + step * 0.2, w: 7.6, h: step * 0.5, fill: { color: BRAND.line }, line: { color: BRAND.line, width: 0 } });
      s.addShape(pptx.ShapeType.rect, { x: 4.3, y: y + step * 0.2, w: Math.max(0.05, 7.6 * a.score / 100), h: step * 0.5, fill: { color: toneColor(a.score) }, line: { color: toneColor(a.score), width: 0 } });
      txt(s, String(a.score), { x: 12.0, y, w: 0.8, h: step * 0.9, fontSize: 13, bold: true, valign: 'middle', align: 'right' });
    });
  }

  // 5. How it looks
  const desk = images['annotated-desktop-fold.jpg'] || images['desktop-fold.jpg'];
  const phone = images['annotated-mobile-fold.jpg'] || images['mobile-fold.jpg'];
  if (desk || phone) {
    s = frame(pptx, 'How it looks');
    if (desk) { await image(s, desk, { x: 0.6, y: 1.3, w: phone ? 8.2 : 12, h: 5.3 }); txt(s, `Desktop, first screen${images['annotated-desktop-fold.jpg'] ? ' (problems numbered)' : ''}`, { x: 0.6, y: 6.75, w: 8, h: 0.3, fontSize: 11, color: BRAND.muted }); }
    if (phone) { await image(s, phone, { x: 9.3, y: 1.3, w: 3.4, h: 5.3 }); txt(s, 'Phone, first screen', { x: 9.3, y: 6.75, w: 3.4, h: 0.3, fontSize: 11, color: BRAND.muted }); }
  }

  // 6. Services and proposal
  if (m.opportunities.length) {
    s = frame(pptx, 'Services this points to');
    txt(s, m.opportunities.slice(0, 5).map((o) => [
      { text: `${o.service}  (${o.priority})`, options: { bold: true, breakLine: true, fontSize: 16 } },
      { text: o.pitch, options: { breakLine: true, fontSize: 13, color: BRAND.muted, paraSpaceAfter: 10 } },
    ]).flat(), { x: 0.6, y: 1.2, w: W - 1.2, h: 5.7, valign: 'top', fit: 'shrink' });
  }
  if (m.proposal.length) {
    s = frame(pptx, 'Proposal outline');
    txt(s, m.proposal.map((t, i) => ({ text: `${i + 1}.  ${t}`, options: { breakLine: true, paraSpaceAfter: 8 } })), { x: 0.6, y: 1.2, w: W - 1.2, h: 5.6, fontSize: 15, valign: 'top', fit: 'shrink' });
  }

  // 7. Competitors
  if (m.competitors.length) {
    s = frame(pptx, `Nearby ${m.competitorKind}`);
    const head = ['Business', 'Distance', 'Website'].map((t) => ({ text: t, options: { bold: true, color: BRAND.muted, fill: { color: BRAND.card } } }));
    s.addTable([head, ...m.competitors.map((c) => [{ text: c.name }, { text: distanceText(c.distanceM) }, { text: c.website || '–', options: { color: BRAND.muted } }])], {
      x: 0.6, y: 1.3, w: W - 1.2, colW: [5.5, 1.7, 4.4], fontFace: FONT, fontSize: 14, color: BRAND.text, border: { type: 'solid', color: BRAND.line, pt: 0.5 }, fill: { color: BRAND.dark },
    });
    txt(s, 'Map data © OpenStreetMap contributors (ODbL). Coverage varies, so treat this as a sample.', { x: 0.6, y: 6.8, w: 10, h: 0.3, fontSize: 11, color: BRAND.muted, italic: true });
  }

  return Buffer.from(await pptx.write({ outputType: 'nodebuffer' }));
}
