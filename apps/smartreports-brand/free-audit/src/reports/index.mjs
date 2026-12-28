// One entry point for every format of the reports, so the route, the tests and the combined package all build files the same way.
import { reportsDocx } from './docx.mjs';
import { reportsHtml, HTML_CSP } from './html.mjs';
import { buildReports, REPORT_IDS, REPORTS } from './model.mjs';
import { reportsPptx } from './pptx.mjs';
import { reportsXlsx } from './xlsx.mjs';

export { buildReports, REPORT_IDS, REPORTS, HTML_CSP };
export const FORMATS = {
  html: { type: 'text/html; charset=utf-8', ext: 'html' },
  docx: { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx' },
  pptx: { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ext: 'pptx' },
  xlsx: { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: 'xlsx' },
};
const slug = (s) => String(s || 'site').toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'site';

/** Renders one report (or 'all') in one format. Returns { buf, type, name } or null for an unknown report or format. */
export async function renderReports(model, which, format, images = {}) {
  if (!model || !FORMATS[format] || (which !== 'all' && !REPORT_IDS.includes(which))) return null;
  let buf;
  if (format === 'html') { const html = reportsHtml(model, which, images); buf = html === null ? null : Buffer.from(html, 'utf8'); }
  else if (format === 'docx') buf = await reportsDocx(model, which, images);
  else if (format === 'pptx') buf = await reportsPptx(model, which, images);
  else buf = await reportsXlsx(model, which);
  if (!buf) return null;
  return { buf, type: FORMATS[format].type, name: `smartreports-${slug(model.meta.host)}-${which === 'all' ? 'package' : which}.${FORMATS[format].ext}` };
}
