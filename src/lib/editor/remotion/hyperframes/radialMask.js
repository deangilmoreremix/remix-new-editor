/**
 * Compat: Remotion's web renderer paints `mask-image: linear-gradient(...)` and `mask-image: url(...)` but IGNORES a
 * `radial-gradient(...)` mask, so a block that keeps its centre clear (`starfield`, `snow`, vignettes, spotlights) was exported
 * with the mask missing (stars across the whole frame). The mounted block re-expresses each radial mask as an SVG `url(data:...)`
 * mask of the element's own size, which the renderer does paint and the browser paints the same. Pure functions, no DOM.
 */

const SIZE_KEYWORDS = new Set(['closest-side', 'farthest-side', 'closest-corner', 'farthest-corner']);

/** Splits on top-level commas (not inside parentheses). */
function splitTop(s) {
  const out = []; let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const len = (tok, refPx) => {
  const m = /^(-?[\d.]+)(px|%)$/.exec(String(tok).trim());
  if (!m) return null;
  return m[2] === '%' ? (parseFloat(m[1]) / 100) * refPx : parseFloat(m[1]);
};

function parseColor(c) {
  const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(c.trim());
  if (!m) return /^transparent$/i.test(c.trim()) ? 0 : null;
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  return Math.max(0, Math.min(1, a));
}

/**
 * Parses a COMPUTED `radial-gradient(...)` mask value (what getComputedStyle returns) for an element of `w` x `h`.
 * Returns { cx, cy, rx, ry, stops: [{ pos, alpha }] } with stop positions in px along the ray (rx = ending-shape radius), or null
 * when the value is not a single supported radial gradient.
 */
export function parseRadialMask(value, w, h) {
  const m = /^\s*radial-gradient\((.*)\)\s*$/is.exec(String(value || ''));
  if (!m || /radial-gradient\(.*radial-gradient\(/is.test(value)) return null;
  const parts = splitTop(m[1]);
  if (parts.length < 2) return null;
  let head = parts[0], stopsFrom = 1;
  const first = /^(circle|ellipse|closest-|farthest-|[\d.]+(px|%)|at\s)/i.test(head);
  if (!first) { head = ''; stopsFrom = 0; }
  let pos = [0.5 * w, 0.5 * h];
  const at = /\bat\s+(\S+)(?:\s+(\S+))?\s*$/i.exec(head);
  if (at) {
    const x = len(at[1], w), y = len(at[2] ?? '50%', h);
    if (x === null || y === null) return null;
    pos = [x, y];
    head = head.slice(0, at.index).trim();
  }
  const shape = /\bcircle\b/i.test(head) ? 'circle' : /\bellipse\b/i.test(head) ? 'ellipse' : null;
  head = head.replace(/\b(circle|ellipse)\b/gi, '').trim();
  let rx, ry;
  const toks = head ? head.split(/\s+/) : [];
  const [cx, cy] = pos;
  const dl = cx, dr = w - cx, dt = cy, db = h - cy;
  if (toks.length && SIZE_KEYWORDS.has(toks[0].toLowerCase())) {
    const k = toks[0].toLowerCase();
    const near = (a, b) => Math.min(Math.abs(a), Math.abs(b)), far = (a, b) => Math.max(Math.abs(a), Math.abs(b));
    const sx = k.startsWith('closest') ? near(dl, dr) : far(dl, dr), sy = k.startsWith('closest') ? near(dt, db) : far(dt, db);
    if (k.endsWith('side')) { rx = sx; ry = sy; if (shape !== 'ellipse') rx = ry = k.startsWith('closest') ? Math.min(sx, sy) : Math.max(sx, sy); }
    else if (shape === 'circle') rx = ry = Math.hypot(sx, sy);
    else { rx = sx * Math.SQRT2; ry = sy * Math.SQRT2; }
  } else if (toks.length === 1) {
    rx = ry = len(toks[0], Math.min(w, h)); // one length: a circle radius (a percentage is not valid for a circle; treated against the smaller side)
  } else if (toks.length === 2) {
    rx = len(toks[0], w); ry = len(toks[1], h);
  } else if (toks.length === 0) { // default: farthest-corner
    const ex = Math.max(Math.abs(dl), Math.abs(dr)), ey = Math.max(Math.abs(dt), Math.abs(db));
    if (shape === 'circle') rx = ry = Math.hypot(ex, ey); else { rx = ex * Math.SQRT2; ry = ey * Math.SQRT2; }
  } else return null;
  if (!(rx > 0) || !(ry > 0)) return null;
  const raw = parts.slice(stopsFrom).map((s) => {
    const sm = /^(rgba?\([^)]*\)|transparent|[a-z]+)\s*(.*)$/i.exec(s.trim());
    if (!sm) return null;
    const alpha = parseColor(sm[1]);
    if (alpha === null) return null;
    const posToks = sm[2].trim() ? sm[2].trim().split(/\s+/) : [];
    const ps = posToks.map((t) => len(t, rx));
    if (ps.some((p) => p === null)) return null;
    return { alpha, ps };
  });
  if (raw.some((r) => r === null) || raw.length < 2) return null;
  const stops = [];
  for (const r of raw) for (const p of (r.ps.length ? r.ps : [null])) stops.push({ alpha: r.alpha, pos: p });
  if (stops[0].pos === null) stops[0].pos = 0;
  if (stops[stops.length - 1].pos === null) stops[stops.length - 1].pos = rx;
  let prev = stops[0].pos;
  for (let i = 0; i < stops.length; i++) { if (stops[i].pos !== null) { stops[i].pos = Math.max(prev, stops[i].pos); prev = stops[i].pos; } }
  for (let i = 0; i < stops.length; i++) { // missing positions: evenly spread between the neighbours that have one
    if (stops[i].pos !== null) continue;
    let j = i; while (stops[j].pos === null) j++;
    const a = stops[i - 1].pos, b = stops[j].pos;
    for (let k = i; k < j; k++) stops[k].pos = a + ((b - a) * (k - i + 1)) / (j - i + 1);
  }
  return { cx, cy, rx, ry, stops };
}

/** Gradient stops as canvas offsets (0..1 of the ray `last` px long); the ray is stretched when stops lie beyond the ending-shape radius. */
export function radialMaskCanvasPlan(value, w, h) {
  const g = parseRadialMask(value, w, h);
  if (!g) return null;
  const last = Math.max(g.rx, g.stops[g.stops.length - 1].pos);
  return { cx: g.cx, cy: g.cy, last, squash: g.ry / g.rx, stops: g.stops.map((s) => ({ offset: Math.min(1, s.pos / last), alpha: s.alpha })) };
}

/**
 * A PNG data URL whose alpha channel is the radial mask for an element of `w` x `h` (drawn at up to 480 px wide: the gradient is smooth
 * and the renderer scales the mask to the element). The web renderer accepts only RASTER mask images (an SVG mask is refused), so a canvas
 * is the way to make one. Null when it cannot be expressed or no canvas is available.
 */
export function radialMaskToDataUrl(value, w, h, doc = typeof document !== 'undefined' ? document : null) {
  const plan = radialMaskCanvasPlan(value, w, h);
  if (!plan || !doc) return null;
  const S = Math.min(1, 480 / w);
  const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(w * S)); c.height = Math.max(1, Math.round(h * S));
  const g = c.getContext('2d'); if (!g) return null;
  g.scale(S, S); g.translate(plan.cx, plan.cy); g.scale(1, plan.squash);
  const grad = g.createRadialGradient(0, 0, 0, 0, 0, plan.last);
  for (const s of plan.stops) grad.addColorStop(s.offset, `rgba(0,0,0,${s.alpha})`);
  g.fillStyle = grad; g.fillRect(-1e5, -1e5, 2e5, 2e5);
  return c.toDataURL('image/png');
}

/** Re-expresses every radial-gradient mask under `root` as an SVG url() mask (see the file header). Returns how many were converted. */
export function applyRadialMasks(root) {
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const cs = getComputedStyle(el);
    const v = cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : cs.webkitMaskImage;
    if (!v || !v.startsWith('radial-gradient(')) continue;
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!(w > 0 && h > 0)) continue;
    const url = radialMaskToDataUrl(v, w, h);
    if (!url) continue;
    el.style.maskImage = `url("${url}")`; el.style.webkitMaskImage = `url("${url}")`;
    el.style.maskSize = '100% 100%'; el.style.maskRepeat = 'no-repeat'; el.style.maskPosition = '0% 0%';
    n++;
  }
  return n;
}
