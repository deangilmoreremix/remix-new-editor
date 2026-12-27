// The charts in the reports, drawn as plain SVG: a score gauge, a bar per area, and you-against-competitors bars. No chart library, no script, nothing fetched.
// Every label is escaped, and every number is clamped, so text from an audited site can never break out of the picture.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clamp = (n) => (Number.isFinite(Number(n)) ? Math.min(100, Math.max(0, Number(n))) : 0);
const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

export const THEMES = {
  light: { bg: '#ffffff', fg: '#18181b', muted: '#52525b', track: '#e4e4e7', good: '#15803d', ok: '#b45309', bad: '#b91c1c', you: '#18181b' },
  dark: { bg: '#050505', fg: '#fafafa', muted: '#a1a1aa', track: '#27272a', good: '#22c55e', ok: '#f59e0b', bad: '#ef4444', you: '#d9ff00' },
};
export const toneOf = (v, t) => (v === null || v === undefined ? t.muted : v >= 80 ? t.good : v >= 55 ? t.ok : t.bad);
const FONT = 'Arial, Helvetica, sans-serif';

/** A ring that fills to the score. value null draws an empty ring with a dash. */
export function gaugeSvg({ value, grade = '', label = 'out of 100', theme = 'light', accent = null }) {
  const t = THEMES[theme] || THEMES.light;
  const has = value !== null && value !== undefined && Number.isFinite(Number(value));
  const v = has ? clamp(value) : 0;
  const r = 78; const c = 2 * Math.PI * r;
  const col = has ? toneOf(v, t) : t.muted;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220" width="220" height="220" role="img" aria-label="${esc(has ? `Score ${Math.round(v)} out of 100, grade ${grade}` : 'No score')}">
<circle cx="110" cy="110" r="${r}" fill="none" stroke="${t.track}" stroke-width="16"/>
<circle cx="110" cy="110" r="${r}" fill="none" stroke="${accent || col}" stroke-width="16" stroke-linecap="round" stroke-dasharray="${(c * v / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 110 110)"/>
<text x="110" y="118" text-anchor="middle" font-family="${FONT}" font-size="54" font-weight="700" fill="${t.fg}">${has ? Math.round(v) : '–'}</text>
<text x="110" y="139" text-anchor="middle" font-family="${FONT}" font-size="13" fill="${t.muted}">${esc(has ? label : 'not scored')}</text>
${has && grade ? `<text x="110" y="159" text-anchor="middle" font-family="${FONT}" font-size="14" font-weight="700" fill="${t.fg}">${esc(`grade ${grade}`)}</text>` : ''}</svg>`;
}

/** One horizontal bar per item. items: [{ label, value (0-100 or null), display? }]. A null value draws no bar and says "not measured". */
export function barsSvg({ items, theme = 'light', width = 640 }) {
  const t = THEMES[theme] || THEMES.light;
  const rows = (items || []).slice(0, 24);
  const rowH = 30; const labelW = 210; const valW = 84; const barW = width - labelW - valW - 16;
  const h = Math.max(rowH, rows.length * rowH) + 8;
  const body = rows.map((it, i) => {
    const y = 4 + i * rowH;
    const has = it.value !== null && it.value !== undefined && Number.isFinite(Number(it.value));
    const v = has ? clamp(it.value) : 0;
    return `<text x="0" y="${y + 18}" font-family="${FONT}" font-size="13" fill="${t.fg}">${esc(cut(it.label, 30))}</text>
<rect x="${labelW}" y="${y + 6}" width="${barW}" height="14" rx="7" fill="${t.track}"/>${has ? `<rect x="${labelW}" y="${y + 6}" width="${Math.max(4, (barW * v / 100)).toFixed(1)}" height="14" rx="7" fill="${toneOf(v, t)}"/>` : ''}
<text x="${labelW + barW + 10}" y="${y + 18}" font-family="${FONT}" font-size="13" font-weight="700" fill="${has ? t.fg : t.muted}">${esc(has ? (it.display || `${Math.round(v)}/100`) : 'not measured')}</text>`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${h}" width="${width}" height="${h}" role="img" aria-label="Score by area">${body}</svg>`;
}

/** You against each competitor, one group of bars per measure. rows: [{ label, you: number|null, others: [{ name, value }] }]. Only numbers on a 0-100 scale. */
export function compareSvg({ rows, theme = 'light', width = 700 }) {
  const t = THEMES[theme] || THEMES.light;
  const list = (rows || []).slice(0, 8);
  const per = Math.max(1, Math.max(0, ...list.map((r) => 1 + (r.others || []).length)));
  const barH = 11; const gap = 3; const groupH = per * (barH + gap) + 22;
  const labelW = 200; const barW = width - labelW - 70;
  const h = Math.max(40, list.length * groupH) + 6;
  const body = list.map((r, gi) => {
    const y0 = 4 + gi * groupH;
    const bars = [{ name: 'You', value: r.you, you: true }, ...(r.others || [])].map((b, bi) => {
      const y = y0 + bi * (barH + gap);
      const has = b.value !== null && b.value !== undefined && Number.isFinite(Number(b.value));
      const v = has ? clamp(b.value) : 0;
      return `<rect x="${labelW}" y="${y}" width="${barW}" height="${barH}" rx="5" fill="${t.track}"/>${has ? `<rect x="${labelW}" y="${y}" width="${Math.max(3, barW * v / 100).toFixed(1)}" height="${barH}" rx="5" fill="${b.you ? t.you : t.muted}"/>` : ''}
<text x="${labelW + barW + 8}" y="${y + 9}" font-family="${FONT}" font-size="11" fill="${has ? t.fg : t.muted}">${esc(has ? `${Math.round(v)}` : 'n/m')} ${esc(cut(b.name, 10))}</text>`;
    }).join('');
    return `<text x="0" y="${y0 + 11}" font-family="${FONT}" font-size="13" font-weight="700" fill="${t.fg}">${esc(cut(r.label, 28))}</text>${bars}`;
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${h}" width="${width}" height="${h}" role="img" aria-label="You against nearby competitors">${body}</svg>`;
}

/** Draws a chart block ({ kind, ...data }) as an SVG string. */
export function chartSvg(block, theme = 'light', accent = null) {
  if (block.kind === 'gauge') return gaugeSvg({ ...block.data, theme, accent });
  if (block.kind === 'bars') return barsSvg({ ...block.data, theme });
  if (block.kind === 'compare') return compareSvg({ ...block.data, theme });
  return '';
}
