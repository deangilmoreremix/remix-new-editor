/**
 * Branded sharing assets (VP-114): a 1200x630 social card and a brand-coloured QR code, both made in the browser from what the page already says.
 * Pure string builders (no network, no canvas): every colour is validated, every piece of text is escaped and clipped, and the QR keeps a
 * contrast of at least 4.5:1 against white so it still scans. The picture is a download: it is not hosted for the owner, and the page's
 * social picture setting still takes an https link.
 */
const HEX = /^#[0-9a-f]{6}$/i;
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
/** WCAG contrast ratio between two #rrggbb colours. */
export const contrastRatio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const hexOr = (v, fallback) => (HEX.test(String(v || '')) ? String(v).toLowerCase() : fallback);

/** The page's brand colours: the design's own accent / background / text when they are real colours, otherwise neutral ones. */
export function brandColors(config) {
  const root = config?.editor?.root?.props || config?.puck?.root?.props || {};
  const kit = config?.brandKit?.colors || {};
  const accent = hexOr(root.accent || kit.accent, '#1d4ed8');
  const bg = hexOr(root.background || kit.background, '#ffffff');
  const text = hexOr(root.text || kit.text, '#0f172a');
  return { accent, bg, text };
}

/** A QR foreground colour that scans: the brand accent when it is at least 4.5:1 against white, otherwise near-black. */
export const qrInk = (accent) => { const a = hexOr(accent, '#111827'); return contrastRatio(a, '#ffffff') >= 4.5 ? a : '#111827'; };

/** Greedy word wrap into at most `maxLines` lines of `perLine` characters; the last line ends with an ellipsis when text was cut. */
export function wrapLines(text, perLine, maxLines) {
  const words = clip(text, 400).split(' ').filter(Boolean); const lines = []; let cur = '';
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i].length > perLine ? `${words[i].slice(0, perLine - 1)}\u2026` : words[i];
    if (!cur) cur = w;
    else if (cur.length + 1 + w.length <= perLine) cur += ` ${w}`;
    else { lines.push(cur); cur = w; }
    if (lines.length === maxLines) break;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  const used = lines.join(' ').split(' ').length;
  if (used < words.length && lines.length) { const last = lines[lines.length - 1]; lines[lines.length - 1] = `${last.slice(0, Math.max(1, perLine - 1)).replace(/[ ,.;:]+$/, '')}\u2026`; }
  return lines;
}

/** Take the drawing out of the SVG text `qrcode` returns so it can sit inside the card (no scripts, no foreign content: only viewBox + path data). */
function qrParts(svg) {
  const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(String(svg || '')); if (!vb) return null;
  const paths = [...String(svg).matchAll(/<path\b[^>]*\/>/g)].map((m) => m[0]).filter((p) => /^<path (?:fill|stroke)="#[0-9a-fA-F]{6}" d="[MmHhVvLlZz0-9 .,\-]*"\/>$/.test(p));
  return paths.length ? { size: Number(vb[1]), body: paths.join('') } : null;
}

/** The recoloured QR: the same drawing with the ink swapped for `ink` (and white behind it). */
export function recolorQr(svg, ink) {
  const colour = qrInk(ink);
  return String(svg || '').replace(/stroke="#[0-9a-fA-F]{6}"/g, `stroke="${colour}"`).replace(/fill="#000000"/g, `fill="${colour}"`);
}

/**
 * The 1200x630 social card as SVG text. `qrSvg` (optional) is the page's QR drawing; it goes in the bottom corner on a white plate.
 * @param {{ title: string, business?: string, line?: string, host?: string, colors?: {accent?:string,bg?:string,text?:string}, qrSvg?: string }} o
 */
export function shareCardSvg(o = {}) {
  const c = o.colors || {};
  const bg = hexOr(c.bg, '#ffffff'); const accent = hexOr(c.accent, '#1d4ed8');
  const text = contrastRatio(hexOr(c.text, '#0f172a'), bg) >= 4.5 ? hexOr(c.text, '#0f172a') : (lum(bg) > 0.5 ? '#0f172a' : '#ffffff');
  const onAccent = contrastRatio('#ffffff', accent) >= contrastRatio('#0f172a', accent) ? '#ffffff' : '#0f172a';
  const title = wrapLines(o.title || 'Watch the video', 26, 3); const business = clip(o.business, 48); const line = clip(o.line, 70); const host = clip(o.host, 60).replace(/^https?:\/\//, '');
  const qr = qrParts(o.qrSvg);
  const lines = title.map((t, i) => `<text x="72" y="${232 + i * 84}" font-size="68" font-weight="800" fill="${text}">${esc(t)}</text>`).join('');
  const qrBlock = qr ? `<rect x="940" y="352" width="196" height="196" rx="12" fill="#ffffff"/><svg x="952" y="364" width="172" height="172" viewBox="0 0 ${qr.size} ${qr.size}" shape-rendering="crispEdges">${qr.body}</svg>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${esc(title.join(' '))}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif">`
    + `<rect width="1200" height="630" fill="${bg}"/><rect width="24" height="630" fill="${accent}"/>`
    + (business ? `<rect x="72" y="56" width="${Math.min(640, 40 + business.length * 17)}" height="52" rx="26" fill="${accent}"/><text x="${72 + 20}" y="91" font-size="26" font-weight="700" fill="${onAccent}">${esc(business)}</text>` : '')
    + lines
    + (line ? `<text x="72" y="${232 + title.length * 84 + 8}" font-size="32" fill="${text}" opacity="0.8">${esc(line)}</text>` : '')
    + `<rect x="72" y="540" width="180" height="8" rx="4" fill="${accent}"/>`
    + (host ? `<text x="72" y="590" font-size="28" font-weight="600" fill="${text}">${esc(host)}</text>` : '')
    + qrBlock
    + '</svg>';
}
