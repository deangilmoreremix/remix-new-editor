// The reports as a web page: responsive on screen, clean on paper (the print button, or the browser's own, saves a PDF). One self-contained file: styles inline,
// pictures embedded, charts drawn as SVG. The only script is one fixed line for the print button, allowed by its hash; the page's policy refuses everything else.
import { createHash } from 'node:crypto';
import { chartSvg } from './charts.mjs';
import { KIND_LABEL, REPORTS } from './model.mjs';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const PRINT_SCRIPT = "document.getElementById('print').addEventListener('click',function(){window.print()});";
export const SCRIPT_HASH = `sha256-${createHash('sha256').update(PRINT_SCRIPT).digest('base64')}`;
/** The agency logo as a small picture on the cover, from bytes this service re-encoded itself. It is a data: address (the page's own policy allows only those), and its words are escaped. */
const logoHtml = (m) => (m.logo ? `<img class="agency-logo" alt="${esc(`${(m.agency && m.agency.name) || 'Agency'} logo`)}" width="${m.logo.width}" height="${m.logo.height}" src="data:${m.logo.type};base64,${m.logo.buf.toString('base64')}">` : '');

const META_CSP = `default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src '${SCRIPT_HASH}'; base-uri 'none'; form-action 'none'`;
// As a response header it can also refuse to be framed (a <meta> tag cannot say that).
export const HTML_CSP = `${META_CSP}; frame-ancestors 'none'`;

const refs = (r) => (r && r.length ? ` <sup class="ref">${r.map((n) => `[${n}]`).join('')}</sup>` : '');
const tag = (kind) => (kind && KIND_LABEL[kind] && kind !== 'note' ? `<span class="tag ${esc(kind)}">${esc(KIND_LABEL[kind])}</span> ` : '');
const dataUri = (buf) => `data:image/jpeg;base64,${buf.toString('base64')}`;

function block(b, ctx) {
  switch (b.t) {
    case 'p': return `<p class="${esc(b.kind || '')}">${tag(b.kind)}${esc(b.text)}${refs(b.refs)}</p>`;
    case 'callout': return `<p class="callout">${esc(b.text)}</p>`;
    case 'list': { const tagName = b.ordered ? 'ol' : 'ul'; return `<${tagName}>${b.items.map((i) => `<li>${tag(i.kind)}${esc(i.text)}${refs(i.refs)}</li>`).join('')}</${tagName}>`; }
    case 'table': return `<div class="tw"><table><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}`;
    case 'kv': return `<dl>${b.rows.map((r) => `<div class="kv ${esc(r.state || '')}"><dt>${esc(r.k)}</dt><dd>${esc(r.v)}${refs(r.refs)}</dd></div>`).join('')}</dl>`;
    case 'chart': return `<figure class="chart ${esc(b.kind)}" role="group" aria-label="${esc(b.alt)}">${chartSvg(b, 'light', ctx.accent)}<figcaption>${esc(b.alt)}</figcaption></figure>`;
    case 'palette': return `<div class="pal">${b.colors.map((c) => `<span class="sw"><i style="background:${esc(c)}"></i>${esc(c)}</span>`).join('')}${b.fonts.length ? `<span class="fonts">Fonts: ${esc(b.fonts.join(', '))}</span>` : ''}</div>`;
    case 'image': { const buf = ctx.images[b.name]; return buf ? `<figure class="shot"><img alt="${esc(b.caption)}" src="${dataUri(buf)}"><figcaption>${esc(b.caption)}</figcaption></figure>` : ''; }
    default: return '';
  }
}

function reportHtml(rep, ctx, idPrefix = '') {
  const id = (s) => `${idPrefix}${rep.id}-${s}`;
  return `<article class="report" id="${esc(idPrefix + rep.id)}">
<header class="rh"><p class="eyebrow">Report ${rep.number}</p><h2>${esc(rep.title)}</h2><p class="sub">${esc(rep.subtitle)}</p></header>
${rep.sections.map((s) => `<section id="${esc(id(s.id))}"><h3>${esc(s.title)}</h3>${s.blocks.map((b) => block(b, ctx)).join('\n')}</section>`).join('\n')}
</article>`;
}

const CSS = `*{box-sizing:border-box}body{margin:0;background:#f4f4f5;color:#18181b;font:16px/1.55 Inter,Arial,Helvetica,sans-serif}main{max-width:900px;margin:0 auto;padding:24px 16px 64px}
.cover{background:#fff;border-radius:16px;padding:40px 32px;margin-bottom:24px;border-top:10px solid var(--accent,#d9ff00)}.cover h1{margin:6px 0 4px;font-size:34px;line-height:1.15;overflow-wrap:anywhere}.eyebrow{font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#52525b;margin:0;font-weight:700}
.cover .meta{color:#52525b;margin:4px 0 0;overflow-wrap:anywhere}.cover .agency-logo{display:block;max-width:240px;max-height:80px;width:auto;height:auto;margin:0 0 18px;object-fit:contain}.cover .by{margin-top:28px;padding-top:16px;border-top:1px solid #e4e4e7}.cover .by strong{display:block;font-size:18px}.cover .gauge{float:right;margin:0 0 8px 16px}
.toc{background:#fff;border-radius:16px;padding:20px 28px;margin-bottom:24px}.toc ol{margin:8px 0 0;padding-left:22px}.toc a{color:#18181b}
.report{background:#fff;border-radius:16px;padding:28px 32px;margin-bottom:24px}.rh{border-bottom:1px solid #e4e4e7;margin-bottom:8px}.rh h2{margin:4px 0;font-size:26px;line-height:1.2}.sub{margin:0 0 16px;color:#52525b}
h3{font-size:18px;margin:28px 0 8px}p{margin:8px 0;overflow-wrap:anywhere}li{margin:5px 0;overflow-wrap:anywhere}ul,ol{padding-left:22px}.note,.callout,.note-p{color:#52525b;font-size:14px}.callout{background:#f4f4f5;border-left:4px solid #a1a1aa;padding:8px 12px;border-radius:4px}
.tag{display:inline-block;font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:1px 6px;border-radius:999px;margin-right:4px;vertical-align:1px}.tag.verified{background:#dcfce7;color:#14532d}.tag.recommendation{background:#e0e7ff;color:#312e81}.tag.hypothetical{background:#fef3c7;color:#78350f}.tag.model{background:#fae8ff;color:#701a75}
.ref{color:#52525b;font-size:11px}dl{margin:8px 0}.kv{display:grid;grid-template-columns:minmax(120px,200px) 1fr;gap:12px;padding:7px 0;border-bottom:1px solid #e4e4e7}.kv dt{color:#52525b;font-weight:600}.kv dd{margin:0;overflow-wrap:anywhere}.kv.not_found dd,.kv.unavailable dd{color:#71717a;font-style:italic}
.tw{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px;margin:8px 0}th,td{text-align:left;padding:7px 10px;border-bottom:1px solid #e4e4e7;vertical-align:top;overflow-wrap:break-word}th{background:#f4f4f5;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#52525b;white-space:nowrap}
figure{margin:12px 0}figcaption{color:#52525b;font-size:13px}.chart svg{max-width:100%;height:auto}.shot img{max-width:100%;height:auto;border:1px solid #e4e4e7;border-radius:8px}.pal{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:8px 0}.sw{display:inline-flex;align-items:center;gap:6px;font:13px monospace}.sw i{width:28px;height:28px;border-radius:6px;border:1px solid #d4d4d8;display:inline-block}
.bar{position:sticky;top:0;background:#18181b;color:#fff;padding:10px 16px;display:flex;gap:12px;align-items:center;justify-content:space-between;z-index:2}.bar button{background:#d9ff00;color:#000;border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer}
.foot{color:#71717a;font-size:12px;text-align:center;margin-top:24px}
@page{margin:16mm}@media print{body{background:#fff;font-size:11pt}main{max-width:none;padding:0}.bar{display:none}.cover,.toc,.report{border-radius:0;box-shadow:none;padding:0;margin:0 0 8mm}.report{break-before:page}.cover{display:flex;flex-direction:column;justify-content:center;min-height:225mm;break-after:page;border-top-width:8px}.cover h1{font-size:32pt}.cover .eyebrow{font-size:10pt}.cover .meta{font-size:12pt}.cover .gauge{float:none;margin:0 0 10mm;order:-1}.cover.pkg{min-height:150mm;break-after:avoid}.toc{break-after:page;padding:6mm 0 0}.toc li{margin:0 0 3mm}h3{break-after:avoid}table,figure,li,.kv{break-inside:avoid}.tw{overflow:visible}a{color:inherit;text-decoration:none}}
@media (max-width:560px){.report,.cover,.toc{padding:20px 16px}.cover h1{font-size:26px}.kv{grid-template-columns:1fr;gap:2px}.cover .gauge{float:none}}`;

/** which: one report id, or 'all' for the combined package. images: { name: Buffer }. Returns a complete HTML document (string). */
export function reportsHtml(model, which, images = {}) {
  const list = which === 'all' ? model.reports : model.reports.filter((r) => r.id === which);
  if (!list.length) return null;
  const m = model.meta;
  const accent = (m.agency && m.agency.accent) || m.accent || '#d9ff00';
  const ctx = { images, accent: null };
  const title = which === 'all' ? `Marketing and website audit package: ${m.business}` : `${list[0].title}: ${m.business}`;
  const gauge = chartSvg({ kind: 'gauge', data: { value: m.score, grade: m.grade } }, 'light', null);
  const ag = m.agency || {};
  const cover = `<section class="cover${which === 'all' ? ' pkg' : ''}" style="--accent:${esc(accent)}"><div class="gauge">${gauge}</div>
<p class="eyebrow">${esc(which === 'all' ? 'Marketing and website audit package' : `Report ${list[0].number}`)}</p><h1>${esc(which === 'all' ? m.business : list[0].title)}</h1>
<p class="meta">${esc(which === 'all' ? '' : `${m.business}  ·  `)}${esc(m.url)}  ·  ${esc(m.date)}</p>${m.provisionalNote ? `<p class="callout">${esc(m.provisionalNote)}</p>` : ''}
${logoHtml(m)}${ag.name || ag.contact ? `<div class="by"><p class="eyebrow">Prepared by</p>${ag.name ? `<strong>${esc(ag.name)}</strong>` : ''}${ag.tagline ? `<span>${esc(ag.tagline)}</span><br>` : ''}${ag.contact ? `<span>${esc(ag.contact)}</span>` : ''}</div>` : ''}</section>`;
  const toc = which === 'all' ? `<nav class="toc" aria-label="Contents"><p class="eyebrow">In this package</p><ol>${list.map((r) => `<li><a href="#${esc(r.id)}">${esc(r.title)}</a> <span class="note">${esc(r.subtitle)}</span></li>`).join('')}</ol></nav>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${esc(META_CSP)}"><meta name="robots" content="noindex"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<div class="bar"><span>${esc(title)}</span><button id="print" type="button">Print / save as PDF</button></div>
<main>${cover}${toc}
${list.map((r) => reportHtml(r, ctx)).join('\n')}
<p class="foot">${ag.name ? `${esc(ag.name)}  ·  ` : ''}Made with SmartReports. Verified findings were seen on the public website on the date shown; recommendations and hypothetical figures are labelled and are not guarantees.</p></main>
<script>${PRINT_SCRIPT}</script></body></html>`;
}
export { REPORTS };
