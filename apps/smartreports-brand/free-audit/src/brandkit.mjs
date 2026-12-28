// A brand kit for one audited business, made only from what the audit found on its website: logo address, the colours and fonts its own CSS uses most, its
// description and main headline, and its share picture. It is labelled "detected from the site" everywhere. It is NOT a brand guideline the business
// published, nothing is guessed to fill a gap (a missing item is listed as not found), and the files make no request to any service when they are made.
// The web page shows the logo and pictures from the business's own addresses, so a browser opening it loads those from the business's site.

const cut = (s, n) => { const t = String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** A web address only if it is http or https and has no sign-in details in it; anything else (data:, javascript:, a path) is dropped. */
const webUrl = (u) => { try { const x = new URL(String(u ?? '').trim()); return (x.protocol === 'https:' || x.protocol === 'http:') && !x.username && !x.password ? x.href.slice(0, 500) : null; } catch { return null; } };
const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h ?? '').trim()); return m ? `#${m[1].toLowerCase()}` : null; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Relative luminance and the readable text colour for a swatch, as WCAG defines them. */
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const field = (f) => (f && f.availability === 'found' && f.value !== null && f.value !== undefined ? f : null);

/** The kit as plain data. Returns null for something that is not a finished audit report. */
export function buildBrandKit(report) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.categories)) return null;
  const pr = report.profile || {}; const id = pr.identity || {}; const media = pr.media || {}; const mk = pr.marketing || {};
  const brand = ((report.categories.find((c) => c.id === 'brand') || {}).data) || {};
  const name = cut((field(id.name) || {}).value || (report.business && report.business.name) || report.host, 100);
  const logoF = field(media.logo); const logo = logoF ? webUrl(logoF.value) : null;
  const colors = (field(media.brandColors) ? media.brandColors.value : (report.palette || []).map((p) => p && p.hex)).map(hex).filter(Boolean);
  const unique = [...new Set(colors)].slice(0, 8).map((h) => ({ hex: h, rgb: rgb(h).join(', '), onWhite: Math.round(contrast(h, '#ffffff') * 10) / 10, onBlack: Math.round(contrast(h, '#000000') * 10) / 10 }));
  const neutrals = [...new Set((Array.isArray(brand.neutrals) ? brand.neutrals : []).map((n) => hex(n && n.hex ? n.hex : n)).filter(Boolean))].slice(0, 4);
  const fonts = (field(media.fonts) ? media.fonts.value : []).map((f) => cut(f, 40)).filter(Boolean).slice(0, 4);
  const photos = (field(media.photos) ? [].concat(media.photos.value) : []).map((p) => webUrl(p && p.url ? p.url : p)).filter(Boolean).slice(0, 6);
  const share = field(media.shareImage) ? webUrl(media.shareImage.value) : null;
  const description = field(id.description) ? cut(id.description.value, 300) : null;
  const heads = field(mk.headlines) ? [].concat(mk.headlines.value) : [];
  const lead = heads.find((x) => x && x.level === 'h1') || heads[0];
  const headline = lead ? cut(lead.text ? lead.text : lead, 120) : null;
  const src = (f) => (f ? { source: webUrl(f.source) || cut(f.source, 120) || null, collectedAt: f.collectedAt || null } : null);
  const missing = [!logo && 'logo', !unique.length && 'colours', !fonts.length && 'fonts', !description && 'description', !headline && 'main headline', !share && 'share picture', !photos.length && 'photographs'].filter(Boolean);
  return {
    kind: 'brand-kit', version: 1,
    note: 'Detected from the business’s own website by a SmartReports audit. It is not a brand guideline the business published, and anything not found is left out, not guessed.',
    business: name, host: cut(report.host, 120), website: webUrl(report.finalUrl || report.url), collectedAt: report.startedAt || (pr.collectedAt || null),
    logo: logo ? { url: logo, ...src(logoF) } : null,
    colors: unique, neutrals, fonts, tagline: null, description, mainHeadline: headline,
    sharePicture: share ? { url: share, ...src(field(media.shareImage)) } : null, photographs: photos,
    sources: { colors: src(field(media.brandColors)), fonts: src(field(media.fonts)), description: src(field(id.description)) },
    notFound: missing,
  };
}

/** The kit as one self-contained web page (no scripts; styles inline). */
export function brandKitHtml(kit) {
  if (!kit) return null;
  const sw = (c) => `<li class="sw"><span class="chip" style="background:${c.hex}" role="img" aria-label="Swatch ${esc(c.hex)}"></span><span>${esc(c.hex)}<br><small>RGB ${esc(c.rgb)}<br>${c.onWhite.toFixed(1)}:1 on white, ${c.onBlack.toFixed(1)}:1 on black</small></span></li>`;
  const date = String(kit.collectedAt || '').slice(0, 10);
  const row = (k, v) => `<tr><th scope="row">${esc(k)}</th><td>${v}</td></tr>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http:; style-src 'unsafe-inline'">
<title>${esc(kit.business)} brand kit (detected from the site)</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:28px;background:#fff;color:#111;max-width:860px}h1{margin:0 0 4px}h2{margin:28px 0 8px;font-size:1.1rem;border-bottom:1px solid #ddd;padding-bottom:4px}
.note{background:#fffbe6;border:1px solid #f0d78c;padding:10px 12px;border-radius:8px;font-size:.92rem}ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:14px}.sw{display:flex;gap:10px;align-items:center;width:250px}
.chip{display:flex;align-items:flex-end;width:84px;height:64px;border-radius:8px;border:1px solid #ccc;font:600 12px/1 monospace;padding:6px;box-sizing:border-box}small{color:#555}
table{border-collapse:collapse;width:100%}th{text-align:left;width:150px;vertical-align:top;padding:6px 8px 6px 0;color:#444}td{padding:6px 0}img{max-width:100%;height:auto}.logo{max-height:90px;background:#f4f4f4;padding:10px;border-radius:8px}
.photos img{width:160px;height:110px;object-fit:cover;border-radius:6px;margin:0 8px 8px 0}.nf{color:#666}@media print{.note{border-color:#999}}</style></head><body>
<h1>${esc(kit.business)}</h1><p>Brand kit, detected from <strong>${esc(kit.host)}</strong>${date ? ` on ${esc(date)}` : ''}.</p>
<p class="note">${esc(kit.note)}</p>
<h2>Logo</h2>${kit.logo ? `<p><img class="logo" src="${esc(kit.logo.url)}" alt="${esc(kit.business)} logo" referrerpolicy="no-referrer"></p><p><small>${esc(kit.logo.url)}</small></p>` : '<p class="nf">No logo was found on the website.</p>'}
<h2>Colours the site uses most</h2>${kit.colors.length ? `<ul>${kit.colors.map(sw).join('')}</ul><p><small>Ranked by how often the site’s own CSS uses them. Contrast is the WCAG ratio against white and black text.${kit.neutrals.length ? ` Neutral colours also used: ${kit.neutrals.map(esc).join(', ')}.` : ''}</small></p>` : '<p class="nf">No brand colours were found.</p>'}
<h2>Fonts</h2>${kit.fonts.length ? `<p>${kit.fonts.map((f) => `<strong>${esc(f)}</strong>`).join(', ')}</p><p><small>The first font name in the CSS font stacks the site uses most. A name here may be a fallback rather than a licensed web font.</small></p>` : '<p class="nf">No fonts were found.</p>'}
<h2>Words</h2><table>${row('Description', kit.description ? esc(kit.description) : '<span class="nf">Not found</span>')}${row('Main headline', kit.mainHeadline ? esc(kit.mainHeadline) : '<span class="nf">Not found</span>')}${row('Tagline', '<span class="nf">Not detected (a tagline is not guessed from the page)</span>')}</table>
<h2>Pictures</h2>${kit.sharePicture ? `<p>Share picture (what a link to the site shows):</p><p><img src="${esc(kit.sharePicture.url)}" alt="Share picture" width="360" referrerpolicy="no-referrer"></p>` : '<p class="nf">No share picture was found.</p>'}
${kit.photographs.length ? `<p class="photos">${kit.photographs.map((u) => `<img src="${esc(u)}" alt="Photograph from the website" referrerpolicy="no-referrer" loading="lazy">`).join('')}</p>` : '<p class="nf">No photographs were found.</p>'}
<h2>Source</h2><p>${kit.website ? esc(kit.website) : esc(kit.host)}${date ? `, read ${esc(date)}` : ''}. Made by SmartReports from the site’s own pages. Check it with the business before using it as their brand.</p>
${kit.notFound.length ? `<p class="nf">Not found: ${kit.notFound.map(esc).join(', ')}.</p>` : ''}
</body></html>
`;
}
