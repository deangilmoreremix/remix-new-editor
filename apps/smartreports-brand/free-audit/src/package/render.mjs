// Turns the marketing package into files an agency can hand over: a Word proposal, email HTML, CSV calendars, picture cards, a brand kit, a QR code, a
// standalone audit page and a ZIP of them all. Every piece of text is escaped for the format it goes into, and nothing here fetches anything.
import { AlignmentType, Document, HeadingLevel, Packer, Paragraph, ShadingType, TextRun } from 'docx';
import JSZip from 'jszip';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { BRAND } from '../export/model.mjs';
import { buildPackage } from './content.mjs';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const csvCell = (v) => { let t = String(v ?? '').replace(/\r?\n/g, ' '); if (/^[=+\-@\t]/.test(t)) t = `'${t}`; return /[",]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const csv = (rows) => `${rows.map((r) => r.map(csvCell).join(',')).join('\n')}\n`;
const slug = (s) => String(s || 'site').toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'site';
const hexOk = (h) => (/^#[0-9a-f]{6}$/i.test(String(h)) ? String(h) : null);

/** Greedy word wrap for the picture cards, by character count. */
function wrap(text, max, lines) {
  const out = []; let cur = '';
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    if ((cur + ' ' + w).trim().length > max) { if (cur) out.push(cur); cur = w; } else cur = `${cur} ${w}`.trim();
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; out[lines - 1] = `${out[lines - 1].replace(/…$/, '').slice(0, max - 1)}…`; }
  return out;
}
const tspans = (lines, x, y, size, gap) => lines.map((l, i) => `<tspan x="${x}" y="${y + i * gap}" font-size="${size}">${esc(l)}</tspan>`).join('');

/** A picture card in the SmartVideo look, drawn as SVG (fixed layout; all text escaped and cut to length). */
export function cardSvg(pkg, report, { width = 1080, height = 1080, kind = 'score' } = {}) {
  const accent = hexOk(report.palette && report.palette[0] && report.palette[0].hex) || `#${BRAND.lime}`;
  const name = wrap(pkg.business.name, width > 1200 ? 34 : 22, 2);
  const score = Number.isFinite(report.overall) ? Math.round(report.overall) : null;
  const fixes = pkg.evidence.slice(0, 3).map((e) => wrap(e.text, width > 1200 ? 70 : 38, 2));
  const big = Math.round(width * 0.18);
  const pad = Math.round(width * 0.07);
  const body = fixes.map((l, i) => `<text fill="#FAFAFA" font-family="Inter, Arial, sans-serif" font-weight="600">${tspans(l, pad + 44, Math.round(height * 0.6) + i * Math.round(height * 0.11), Math.round(width * 0.027), Math.round(width * 0.034))}</text><circle cx="${pad + 14}" cy="${Math.round(height * 0.6) - 9 + i * Math.round(height * 0.11)}" r="12" fill="${accent}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#${BRAND.dark}"/>
<rect x="${pad}" y="${pad}" width="${Math.round(width * 0.11)}" height="10" rx="5" fill="${accent}"/>
<text fill="#A1A1AA" font-family="Inter, Arial, sans-serif" font-weight="700" letter-spacing="3">${tspans([kind === 'thumb' ? 'FREE WEBSITE CHECK' : 'WEBSITE AND MARKETING CHECK'], pad, pad + Math.round(height * 0.07), Math.round(width * 0.02), 30)}</text>
<text fill="#FAFAFA" font-family="Inter, Arial, sans-serif" font-weight="800">${tspans(name, pad, Math.round(height * 0.26), Math.round(width * 0.06), Math.round(width * 0.07))}</text>
<text fill="${accent}" font-family="Inter, Arial, sans-serif" font-weight="800" font-size="${big}" x="${pad}" y="${Math.round(height * 0.47)}">${score === null ? '–' : score}<tspan font-size="${Math.round(big * 0.34)}" fill="#A1A1AA" dx="10">/100${report.grade ? `  grade ${esc(report.grade)}` : ''}</tspan></text>
<text fill="#A1A1AA" font-family="Inter, Arial, sans-serif" font-weight="600" font-size="${Math.round(width * 0.024)}" x="${pad}" y="${Math.round(height * 0.54)}">${report.partial ? 'Provisional score · fix these first' : 'Fix these first'}</text>${body}
<text fill="#71717A" font-family="Inter, Arial, sans-serif" font-size="${Math.round(width * 0.02)}" x="${pad}" y="${height - pad}">${esc(pkg.business.host)}  ·  made with SmartReports</text></svg>`;
}

/** The brand kit: the colours and fonts the site's own CSS uses most, as one picture and as data. */
export function brandKit(pkg, report) {
  const palette = (report.palette || []).map((p) => hexOk(p.hex)).filter(Boolean).slice(0, 6);
  const fonts = ((report.categories.find((c) => c.id === 'brand') || { data: {} }).data.fonts || []).map((f) => String(f.name || '').slice(0, 40)).filter(Boolean).slice(0, 3);
  const sw = palette.map((h, i) => `<rect x="${40 + i * 140}" y="90" width="120" height="120" rx="14" fill="${h}"/><text x="${40 + i * 140}" y="240" font-family="monospace" font-size="18" fill="#FAFAFA">${esc(h)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="320" viewBox="0 0 900 320"><rect width="100%" height="100%" fill="#${BRAND.dark}"/><text x="40" y="52" font-family="Arial, sans-serif" font-size="26" font-weight="700" fill="#FAFAFA">${esc(pkg.business.name)} brand kit</text>${palette.length ? sw : '<text x="40" y="120" font-family="Arial, sans-serif" font-size="18" fill="#A1A1AA">No brand colours were found in the site’s CSS.</text>'}<text x="40" y="290" font-family="Arial, sans-serif" font-size="18" fill="#A1A1AA">${esc(fonts.length ? `Fonts: ${fonts.join(', ')}` : 'No named fonts found')}</text></svg>`;
  return { svg, data: { business: pkg.business.name, palette, fonts, logo: ((report.categories.find((c) => c.id === 'brand') || { data: {} }).data.logo) || null } };
}

/** A standalone page for the client: score, top fixes and the call to action. No script, no outside files; every value is escaped. */
export function landingHtml(pkg) {
  const l = pkg.landing;
  const fixes = l.fixes.map((f) => `<li><strong>${esc(f.area)}</strong> ${esc(f.text)}${f.fix ? `<br><span>${esc(f.fix)}</span>` : ''}</li>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${esc(l.headline)}</title>
<style>body{margin:0;background:#050505;color:#fafafa;font:16px/1.5 Inter,Arial,sans-serif}main{max-width:720px;margin:0 auto;padding:40px 20px}h1{font-size:32px;margin:0 0 8px}p{color:#a1a1aa}.score{display:inline-block;background:#d9ff00;color:#000;font-weight:800;font-size:48px;padding:6px 20px;border-radius:12px}ol{padding-left:20px}li{margin:14px 0}li span{color:#a1a1aa}.cta{display:block;margin-top:32px;background:#d9ff00;color:#000;font-weight:700;padding:14px 20px;border-radius:10px;text-align:center}small{color:#71717a}</style></head><body><main>
<h1>${esc(l.headline)}</h1><p>${esc(l.subhead)}</p><div class="score">${l.score === null ? '–' : esc(l.score)}<small style="color:#000;font-size:18px"> / 100 ${esc(l.grade)}</small></div>
<h2>Fix these first</h2><ol>${fixes}</ol><span class="cta">${esc(l.cta)}</span>
<p><small>Automated checks of the public website, ${esc(pkg.business.url)}. Suggestions, not guarantees. Made with SmartReports.</small></p></main></body></html>`;
}

const emailHtml = (e, pkg) => `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="600" style="max-width:600px;background:#ffffff;border-radius:10px"><tr><td style="padding:28px;color:#111111;font-size:16px;line-height:1.55"><p style="margin:0 0 6px;color:#71717a;font-size:13px">${esc(e.subject)}</p>${String(e.body).split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}<p style="margin:20px 0 0;color:#71717a;font-size:12px">About ${esc(pkg.business.host)}. Edit before sending. Add your own unsubscribe link and address if you send this to a list.</p></td></tr></table></td></tr></table></body></html>`;

const P = (text, o = {}) => new Paragraph({ spacing: { after: 100 }, ...o, children: [new TextRun({ text: String(text), font: 'Calibri', ...(o.run || {}) })] });
const H = (text, level = HeadingLevel.HEADING_2) => new Paragraph({ heading: level, spacing: { before: 260, after: 100 }, children: [new TextRun({ text, font: 'Calibri', bold: true, color: '111111' })] });
const B = (text) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 50 }, children: [new TextRun({ text: String(text), font: 'Calibri' })] });

/** The Word proposal: summary, findings, SWOT, 90-day plan, packages, illustrative ROI, assumptions and next steps. */
export async function proposalDocx(pkg, report) {
  const k = [];
  const pr = pkg.proposal;
  k.push(new Paragraph({ spacing: { before: 400, after: 80 }, children: [new TextRun({ text: pr.title, bold: true, size: 44, font: 'Calibri', color: '111111' })] }));
  k.push(new Paragraph({ spacing: { after: 160 }, shading: { type: ShadingType.CLEAR, fill: BRAND.lime, color: 'auto' }, children: [new TextRun({ text: Number.isFinite(report.overall) ? `  ${Math.round(report.overall)} / 100  grade ${report.grade || ''}  ` : '  No score  ', bold: true, size: 36, font: 'Calibri', color: '000000' })] }));
  k.push(P(pr.intro));
  if (report.partial) k.push(P('Provisional score: some checks could not be measured, so the score is worked out from the checks that did run.'));
  k.push(H('What we found'));
  pkg.evidence.slice(0, 8).forEach((e) => k.push(B(`${e.area}: ${e.text}${e.fix ? ` Fix: ${e.fix}` : ''}`)));
  k.push(H('Strengths, weaknesses, opportunities and risks'));
  for (const [t, key] of [['Strengths', 'strengths'], ['Weaknesses', 'weaknesses'], ['Opportunities', 'opportunities'], ['Risks', 'threats']]) {
    k.push(H(t, HeadingLevel.HEADING_3)); pkg.swot[key].forEach((x) => k.push(B(`${x.text}${x.basis === 'recommendation' ? ' (suggestion)' : ''}`)));
  }
  k.push(H('The plan'));
  pr.timeline.forEach((t) => { k.push(H(t.label, HeadingLevel.HEADING_3)); t.items.forEach((i) => k.push(B(i))); });
  k.push(H('Ways to work together'));
  pr.packages.forEach((p) => { k.push(H(`${p.name} (${p.cadence})`, HeadingLevel.HEADING_3)); k.push(P(p.summary)); p.includes.forEach((i) => k.push(B(i))); k.push(P(`Price: ${p.price}`, { run: { italics: true, color: '71717A' } })); });
  k.push(H('What this could be worth (an illustration)'));
  const r = pkg.roi;
  k.push(P(`If ${r.inputs.visitors} visitors a month convert at ${r.inputs.conversionPct}%, a ${r.inputs.liftPct}% improvement means about ${r.extraLeads.toFixed(1)} more enquiries a month. At a ${r.inputs.closePct}% close rate and an average sale of ${r.inputs.saleValue}, that is about ${r.extraCustomers.toFixed(1)} more customers and ${Math.round(r.monthly)} a month.`));
  k.push(P(r.note, { run: { italics: true, color: '71717A' } }));
  k.push(H('Assumptions')); pr.assumptions.forEach((a) => k.push(B(a)));
  k.push(H('Next steps')); pr.nextSteps.forEach((a) => k.push(B(a)));
  k.push(P('Made with SmartReports. Suggestions are for you to review and edit.', { run: { size: 16, color: '71717A' }, alignment: AlignmentType.LEFT }));
  return Packer.toBuffer(new Document({ creator: 'SmartReports', title: pr.title, sections: [{ properties: { page: { margin: { top: 1000, bottom: 1000, left: 1100, right: 1100 } } }, children: k }] }));
}

const md = (pkg) => ({
  'video-scripts.md': `# Video scripts for ${pkg.business.name}\n\n${pkg.videoScripts.map((v) => `## ${v.title} (about ${v.seconds} seconds)\n\n${v.lines.map((l) => `- ${l}`).join('\n')}\n`).join('\n')}\nThese are suggestions to edit, not claims about the business.\n`,
  'sales-scripts.md': `# Sales scripts\n\n## Elevator pitch\n\n${pkg.sales.elevator}\n\n## Discovery questions\n\n${pkg.sales.discovery.map((q) => `- ${q}`).join('\n')}\n\n## Objections\n\n${pkg.sales.objections.map((o) => `**${o.objection}**\n\n${o.reply}\n`).join('\n')}`,
});

/** Builds every file of the package. Returns { files: { path: Buffer|string }, counts }. */
export async function packageFiles(report, roiInputs) {
  const pkg = buildPackage(report, roiInputs);
  if (!pkg) return null;
  const files = {};
  files['README.txt'] = `SmartReports marketing package for ${pkg.business.host}\n\nEverything here was made from the automated audit of the public website. “Finding” items were measured; “recommendation” items are suggestions to review and edit before they reach a client. No private analytics, rankings or revenue were used, and no figure is invented.\n`;
  files['package.json'] = `${JSON.stringify(pkg, null, 2)}\n`;
  files['proposal.docx'] = await proposalDocx(pkg, report);
  files['content-calendar.csv'] = csv([['Day', 'Channel', 'Theme', 'Post idea', 'Hashtags'], ...pkg.social.map((s) => [s.day, s.channel, s.theme, s.text, s.hashtags.join(' ')])]);
  files['blog-ideas.csv'] = csv([['Title', 'Type', 'Main keyword'], ...pkg.blog.map((b) => [b.title, b.kind, b.keyword])]);
  Object.assign(files, md(pkg));
  const mail = [['outreach', pkg.emails.outreach], ...pkg.emails.followUps.map((e, i) => [`follow-up-${i + 1}-day-${e.delayDays}`, e]), ['reactivation', pkg.emails.reactivation], ...pkg.emails.nurture.map((e, i) => [`nurture-${i + 1}-day-${e.delayDays}`, e]), ['booking-confirmation', pkg.emails.booking]];
  for (const [n, e] of mail) { files[`emails/${n}.html`] = emailHtml(e, pkg); files[`emails/${n}.txt`] = `Subject: ${e.subject}\n\n${e.body}\n`; }
  files['audit-page.html'] = landingHtml(pkg);
  const kit = brandKit(pkg, report);
  files['brand-kit.svg'] = kit.svg; files['brand-kit.json'] = `${JSON.stringify(kit.data, null, 2)}\n`;
  files['graphics/score-card-square.svg'] = cardSvg(pkg, report); files['graphics/score-card-thumbnail.svg'] = cardSvg(pkg, report, { width: 1280, height: 720, kind: 'thumb' });
  files['graphics/score-card-square.png'] = await sharp(Buffer.from(files['graphics/score-card-square.svg'])).png().toBuffer();
  files['graphics/score-card-thumbnail.png'] = await sharp(Buffer.from(files['graphics/score-card-thumbnail.svg'])).png().toBuffer();
  if (/^https?:\/\//i.test(pkg.business.url)) files['graphics/qr-website.png'] = await QRCode.toBuffer(pkg.business.url, { width: 400, margin: 2, errorCorrectionLevel: 'M' });
  return { pkg, files };
}

/** The same files as one ZIP. Names inside are fixed by this code, never taken from the audited site. */
export async function packageZip(report, roiInputs) {
  const built = await packageFiles(report, roiInputs);
  if (!built) return null;
  const zip = new JSZip();
  const root = `smartreports-${slug(built.pkg.business.host)}`;
  for (const [path, data] of Object.entries(built.files)) zip.file(`${root}/${path}`, data);
  return { buf: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } }), name: `${root}.zip`, count: Object.keys(built.files).length, pkg: built.pkg };
}
