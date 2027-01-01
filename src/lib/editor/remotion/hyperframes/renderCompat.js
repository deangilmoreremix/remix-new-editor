import { applyRenderCompatFinal14 } from './renderCompatFinal14.js';
import { applyRenderCompatFinal24Pre } from './renderCompatFinal24.js';
import { maskCanvasUrl } from './renderCompatFinal20.js';
import { registerMaskImage } from './renderCompatFinal21.js';
/**
 * Render compat for the things Remotion's web renderer does not paint like a browser (they are only applied while rendering the video):
 * radial-gradient and SVG masks (below) and `repeating-linear-gradient` backgrounds (`applyGradientCompat`).
 *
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
    const color = /^transparent$/i.test(sm[1]) ? 'rgba(0,0,0,0)' : sm[1];
    const posToks = sm[2].trim() ? sm[2].trim().split(/\s+/) : [];
    const ps = posToks.map((t) => len(t, rx));
    if (ps.some((p) => p === null)) return null;
    return { alpha, color, ps };
  });
  if (raw.some((r) => r === null) || raw.length < 2) return null;
  const stops = [];
  for (const r of raw) for (const p of (r.ps.length ? r.ps : [null])) stops.push({ alpha: r.alpha, color: r.color, pos: p });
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
  return { cx: g.cx, cy: g.cy, last, squash: g.ry / g.rx, stops: g.stops.map((s) => ({ offset: Math.min(1, Math.max(0, s.pos / last)), alpha: s.alpha })) };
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

const PNG_CACHE = new Map(); // `${mask value}|${w}x${h}` -> png data URL (SVG masks, decoded once)
const PENDING = new Set();

const setMask = (el, url) => {
  registerMaskImage(url);
  el.style.maskImage = `url("${url}")`; el.style.webkitMaskImage = `url("${url}")`;
  el.style.maskSize = '100% 100%'; el.style.webkitMaskSize = '100% 100%'; el.style.maskRepeat = 'no-repeat'; el.style.webkitMaskRepeat = 'no-repeat'; el.style.maskPosition = '0% 0%'; el.style.webkitMaskPosition = '0% 0%';
};

/** Draws an SVG mask (a url("data:image/svg+xml...") value) at the element's size, as the browser would for `mask-size: 100% 100%`. */
async function svgMaskToPng(value, w, h, doc) {
  const m = /^url\(\s*(["']?)(data:image\/svg\+xml[^)]*?)\1\s*\)$/i.exec(value.trim());
  if (!m) return null;
  const img = new Image();
  img.src = m[2].replace(/\\(["'])/g, '$1');
  await img.decode();
  const S = Math.min(1, 960 / w);
  const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(w * S)); c.height = Math.max(1, Math.round(h * S));
  const g = c.getContext('2d'); if (!g) return null;
  const fit = svgMaskFit(decodeURIComponentSafe(m[2]), c.width, c.height);
  g.drawImage(img, fit.x, fit.y, fit.w, fit.h);
  return c.toDataURL('image/png');
}

function decodeURIComponentSafe(u) { try { return decodeURIComponent(u.replace(/^data:image\/svg\+xml(;[^,]*)?,/i, '')); } catch { return u; } }

/**
 * Slice final12: an SVG mask image with a viewBox but NO width / height has only an aspect ratio, and a browser fits it (preserveAspectRatio meet, centred)
 * inside the `mask-size: 100% 100%` box instead of stretching it (mg:kb-cream-window: a 1080x1920 viewBox on a 16:9 frame covers a centred 304 px strip, the
 * rest stays transparent; the export stretched it over the whole frame). Returns the rectangle to draw the image in, in a cw x ch box.
 */
export function svgMaskFit(svgText, cw, ch) {
  const tag = /<svg\b[^>]*>/i.exec(svgText || '');
  if (!tag) return { x: 0, y: 0, w: cw, h: ch };
  const t = tag[0];
  const hasSize = /\s(width|height)\s*=/i.test(t);
  const vb = /viewBox\s*=\s*["']\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i.exec(t);
  const par = /preserveAspectRatio\s*=\s*["']\s*none/i.test(t);
  if (hasSize || !vb || par || !(+vb[3] > 0 && +vb[4] > 0)) return { x: 0, y: 0, w: cw, h: ch };
  const k = Math.min(cw / +vb[3], ch / +vb[4]);
  const w = +vb[3] * k, h = +vb[4] * k;
  return { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
}

/**
 * Slice final7: several stacked `linear-gradient` mask layers, each with its own `mask-size` / `mask-position` (the blinds transition: 12 slats), drawn
 * into ONE w x h canvas the way a browser composites them (layers add up, first = top). The renderer takes only the first layer, so the slats beyond it
 * were missing. Returns the canvas or null when a layer / size / position is not expressible.
 */
export function bakeMaskLayers(value, sizeValue, positionValue, repeatValue, w, h, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return null;
  const layers = splitTop(value);
  if (layers.length < 2 || !layers.every((l) => /^linear-gradient\(/i.test(l.trim()))) return null;
  const sizes = splitTop(sizeValue || 'auto'), places = splitTop(positionValue || '0% 0%'), repeats = splitTop(repeatValue || 'repeat');
  const S = Math.min(1, 960 / w);
  const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(w * S)); c.height = Math.max(1, Math.round(h * S));
  const g = c.getContext('2d'); if (!g) return null;
  const px = (t, ref) => { const m = /^(-?[\d.]+)(px|%)$/.exec(t.trim()); return m ? (m[2] === '%' ? (parseFloat(m[1]) / 100) * ref : parseFloat(m[1])) : null; };
  for (let i = layers.length - 1; i >= 0; i--) {
    const sz = (sizes[i % sizes.length] || 'auto').trim().split(/\s+/), pl = (places[i % places.length] || '0% 0%').trim().split(/\s+/);
    const tw = sz[0] === 'auto' ? w : px(sz[0], w), th = (sz[1] ?? sz[0]) === 'auto' ? h : px(sz[1] ?? sz[0], h);
    const ox = px(pl[0], w - tw), oy = px(pl[1] ?? '50%', h - th);
    if (tw === null || th === null || ox === null || oy === null || !(tw > 0 && th > 0)) return null;
    if (!/^no-repeat/.test((repeats[i % repeats.length] || 'repeat').trim()) && (tw < w - 0.5 || th < h - 0.5)) return null; // tiled layers: not handled
    const tile = bakeGradientLayers([layers[i]], Math.max(1, Math.round(tw)), Math.max(1, Math.round(th)), doc);
    if (!tile) return null;
    g.drawImage(tile, ox * S, oy * S, tw * S, th * S);
  }
  return c;
}

/**
 * Re-expresses the masks the web renderer cannot paint as RASTER masks it can, under `root`:
 *  - `radial-gradient(...)` (ignored by the renderer) -> a canvas-drawn PNG;
 *  - `url(data:image/svg+xml...)` (the renderer accepts raster images only and throws) -> the SVG drawn at the element's size into a PNG
 *    (async: `hooks.begin()` / `hooks.end(handle)` let a Remotion layer hold the frame until it is ready, `hooks.rerun()` re-applies);
 *  - a mask with `mask-size: 100% 100%` but the default repeat / position (the renderer throws) -> no-repeat, 0% 0%.
 * Returns how many masks were converted synchronously.
 */
export function applyMaskCompat(root, hooks = {}, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return 0;
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const cs = getComputedStyle(el);
    const v = cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : cs.webkitMaskImage;
    if (!v || v === 'none') continue;
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!(w > 0 && h > 0)) continue;
    if (v.startsWith('radial-gradient(')) {
      const url = radialMaskToDataUrl(v, w, h, doc);
      if (url) { setMask(el, url); n++; }
    } else if (v.startsWith('linear-gradient(') && splitTop(v).length > 1) {
      // `setMask` overwrites the size / position / repeat with `100% 100%` and React does not rewrite a prop whose value did not change, so the
      // authored values are kept on the element and used while the inline size is still the one this pass wrote (a changed size is a new authored value).
      const mine = el.style.maskSize === '100% 100%' && el.hasAttribute('data-hf-mask-orig');
      const orig = mine ? JSON.parse(el.getAttribute('data-hf-mask-orig')) : { size: cs.maskSize, pos: cs.maskPosition, rep: cs.maskRepeat };
      const c = bakeMaskLayers(v, orig.size, orig.pos, orig.rep, w, h, doc);
      if (c) { el.setAttribute('data-hf-mask-orig', JSON.stringify(orig)); setMask(el, maskCanvasUrl(el, c, w, h, doc)); n++; }
    } else if (v.startsWith('linear-gradient(') && splitTop(v).length === 1) {
      // The renderer draws a hard-stop linear mask as one smooth ramp (a solid band becomes a gradient): bake it 1:1.
      const p = parseLinearLayer(v, w, h);
      // Slice final12: every parseable single-layer linear mask is baked (b30d07d4: a `to right, black 0%, black 50%, transparent 100%` mask on a growing box
      // was not applied by the renderer; transcript-scroll: `calc(100% - 80px)` stops).
      if (p) {
        const c = bakeGradientLayers([v], w, h, doc);
        if (c) { setMask(el, maskCanvasUrl(el, c, w, h, doc)); n++; }
      }
    } else if (/^url\(\s*["']?data:image\/svg\+xml/i.test(v)) {
      const key = `${v}|${w}x${h}`;
      if (PNG_CACHE.has(key)) { const png = PNG_CACHE.get(key); if (png) { setMask(el, png); n++; } }
      else if (!PENDING.has(key) && hooks.begin) {
        PENDING.add(key);
        const handle = hooks.begin();
        svgMaskToPng(v, w, h, doc).then((png) => { PNG_CACHE.set(key, png); }, () => { PNG_CACHE.set(key, null); })
          .finally(() => { PENDING.delete(key); hooks.rerun?.(); hooks.end?.(handle); });
      }
    } else if (cs.maskSize === '100% 100%' && (cs.maskRepeat !== 'no-repeat' || cs.maskPosition !== '0% 0%')) {
      el.style.maskRepeat = 'no-repeat'; el.style.webkitMaskRepeat = 'no-repeat'; el.style.maskPosition = '0% 0%'; el.style.webkitMaskPosition = '0% 0%'; n++;
    }
  }
  return n;
}


/**
 * Shows `url` as the element's background. The renderer paints <img> elements but NOT `background-image: url(...)`, so the picture goes in a
 * child <img> that fills the element (behind its content: it is the first child), and the element's own background-image is cleared. An <img>
 * from an earlier call is reused, so a background that changes every frame costs no extra nodes. `hooks.begin/end` hold the frame while it decodes.
 */
function setBackgroundImg(el, url, key, hooks, doc) {
  let img = [...el.children].find((c) => c.hasAttribute('data-hf-bg'));
  if (!img) {
    img = doc.createElement('img');
    img.setAttribute('data-hf-bg', ''); img.setAttribute('data-hf-layer', ''); img.alt = '';
    img.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;max-width:none;pointer-events:none;border-radius:inherit';
    el.prepend(img);
  }
  if (img.dataset.key !== key) {
    img.dataset.key = key; img.src = url;
    if (hooks?.begin && img.decode) { const h = hooks.begin(); img.decode().catch(() => {}).finally(() => hooks.end?.(h)); }
  }
  el.style.backgroundImage = 'none'; el.dataset.hfBgNone = '1'; // (applyBackgroundCompat lifts this each pass so a gradient that changes per frame is read, and baked, again)
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
}

// ---- repeating-linear-gradient backgrounds -----------------------------------------------------------------------------------------
// The renderer parses `repeating-linear-gradient(...)` as a plain linear gradient (one smooth ramp across the box instead of stripes: ruled
// paper, hatching, progress stripes). The element's background is re-drawn as a 1:1 PNG, no-repeat at 0 0 (the renderer ignores
// background-size and background-position), with the element's own background colour kept.

/** Parses a COMPUTED single-layer `repeating-linear-gradient(...)`: { angle (deg, CSS), period, stops: [{ pos (px), color }] } or null. */
export function parseRepeatingLinear(value) {
  const m = /^\s*repeating-linear-gradient\((.*)\)\s*$/is.exec(String(value || ''));
  if (!m) return null;
  const parts = splitTop(m[1]);
  if (parts.length < 2) return null;
  let angle = 180, from = 0;
  const head = parts[0].trim();
  const dm = /^(-?[\d.]+)deg$/i.exec(head);
  if (dm) { angle = parseFloat(dm[1]); from = 1; }
  else if (/^to\s/i.test(head)) {
    const dir = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270 }[head.toLowerCase().replace(/\s+/g, ' ')];
    if (dir === undefined) return null;
    angle = dir; from = 1;
  }
  const raw = [];
  for (const s of parts.slice(from)) {
    const sm = /^(rgba?\([^)]*\)|transparent|[a-z]+)\s*(.*)$/i.exec(s.trim());
    if (!sm) return null;
    const color = /^transparent$/i.test(sm[1]) ? 'rgba(0,0,0,0)' : sm[1];
    const ps = sm[2].trim() ? sm[2].trim().split(/\s+/).map((t) => { const x = /^(-?[\d.]+)px$/.exec(t); return x ? parseFloat(x[1]) : null; }) : [];
    if (ps.some((p) => p === null)) return null; // only px stops (a computed value is in px)
    raw.push({ color, ps });
  }
  const stops = [];
  for (const r of raw) for (const p of (r.ps.length ? r.ps : [null])) stops.push({ color: r.color, pos: p });
  if (stops[0].pos === null) stops[0].pos = 0;
  if (stops[stops.length - 1].pos === null) return null;
  let prev = stops[0].pos;
  for (const s of stops) { if (s.pos !== null) { s.pos = Math.max(prev, s.pos); prev = s.pos; } }
  for (let i = 0; i < stops.length; i++) {
    if (stops[i].pos !== null) continue;
    let j = i; while (stops[j].pos === null) j++;
    const a = stops[i - 1].pos, b = stops[j].pos;
    for (let k = i; k < j; k++) stops[k].pos = a + ((b - a) * (k - i + 1)) / (j - i + 1);
  }
  const period = stops[stops.length - 1].pos - stops[0].pos;
  if (!(period > 0.5)) return null;
  return { angle, period, stops };
}

/** A PNG data URL of the repeating gradient at the element's size (w x h), shifted by (px, py) and tiled like `background-repeat: repeat`. */
export function repeatingLinearToDataUrl(value, w, h, px = 0, py = 0, doc = typeof document !== 'undefined' ? document : null) {
  const g = parseRepeatingLinear(value);
  if (!g || !doc || w * h > 4096 * 4096) return null;
  const tile = doc.createElement('canvas'); tile.width = w; tile.height = h;
  const t = tile.getContext('2d'); if (!t) return null;
  const th = (g.angle * Math.PI) / 180;
  const len = Math.abs(w * Math.sin(th)) + Math.abs(h * Math.cos(th)); // CSS gradient line length
  t.translate(w / 2, h / 2); t.rotate(th - Math.PI / 2); // x axis now runs along the gradient line, centred
  const s0 = -len / 2 + g.stops[0].pos;
  const n0 = Math.floor((-len / 2 - s0) / g.period) - 1, n1 = Math.ceil((len / 2 - s0) / g.period) + 1;
  if (n1 - n0 > 4000) return null;
  const big = Math.hypot(w, h);
  for (let k = n0; k <= n1; k++) {
    const o = s0 + k * g.period - g.stops[0].pos;
    const lg = t.createLinearGradient(o + g.stops[0].pos, 0, o + g.stops[g.stops.length - 1].pos, 0);
    for (const s of g.stops) lg.addColorStop((s.pos - g.stops[0].pos) / g.period, s.color);
    t.fillStyle = lg; t.fillRect(o + g.stops[0].pos, -big, g.period, 2 * big);
  }
  const out = doc.createElement('canvas'); out.width = w; out.height = h;
  const c = out.getContext('2d'); if (!c) return null;
  const ox = ((px % w) + w) % w, oy = ((py % h) + h) % h;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) c.drawImage(tile, ox + i * w, oy + j * h);
  return out.toDataURL('image/png');
}

/** Re-draws every single-layer `repeating-linear-gradient` background under `root` as a PNG (see above). Returns how many were converted. */
export function applyGradientCompat(root, hooks = {}, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return 0;
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const cs = getComputedStyle(el);
    const v = cs.backgroundImage;
    if (!v || !v.startsWith('repeating-linear-gradient(')) continue;
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!(w > 0 && h > 0)) continue;
    if (cs.backgroundRepeat !== 'repeat' && cs.backgroundRepeat !== 'repeat repeat') continue; // other repeat modes: left as they are
    if (cs.backgroundSize !== 'auto' && cs.backgroundSize !== 'auto auto') continue;
    const pos = cs.backgroundPosition.split(' ');
    const lenOf = (t, ref) => (t.endsWith('%') ? (parseFloat(t) / 100) * ref : parseFloat(t) || 0);
    const key = `${v}|${w}x${h}|${cs.backgroundPosition}`;
    const have = [...el.children].find((c) => c.hasAttribute('data-hf-bg'));
    const url = have && have.dataset.key === key ? have.src : repeatingLinearToDataUrl(v, w, h, lenOf(pos[0] ?? '0px', 0), lenOf(pos[1] ?? '0px', 0), doc);
    if (!url) continue;
    setBackgroundImg(el, url, key, hooks, doc);
    n++;
  }
  return n;
}

// ---- ::before / ::after ------------------------------------------------------------------------------------------------------------
// The renderer paints real elements only: a pseudo-element with `content` (a battery's fill bar, a quote mark, a decorative rule) is missing from
// the export. Each one is re-created as a real <span> with its computed style, and the pseudo-element itself is switched off.

const PSEUDO_SKIP = new Set(['content', 'animation-name', 'transition-property']);

/** The text of a computed `content` value, or null when it is not a plain string (attr(), counter(), url()... are left to the browser). */
export function pseudoContentText(content) {
  if (!content || content === 'none' || content === 'normal') return null;
  const m = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')$/.exec(content.trim());
  if (!m) return null;
  return (m[1] ?? m[2]).replace(/\\([0-9a-f]{1,6}) ?|\\(.)/gi, (_, hex, ch) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : ch));
}

/** Re-creates ::before / ::after as real spans under `root` (the element itself included). Returns how many were created. */
export function applyPseudoCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return 0;
  let n = 0;
  const els = [root, ...root.querySelectorAll('*')].filter((e) => !e.hasAttribute('data-hf-pseudo') && e.tagName !== 'STYLE' && e.tagName !== 'SCRIPT');
  for (const el of els) {
    for (const which of ['before', 'after']) {
      const ps = getComputedStyle(el, `::${which}`);
      const text = pseudoContentText(ps.content);
      if (text === null) continue;
      if (ps.display === 'none') continue;
      const span = doc.createElement('span');
      span.setAttribute('data-hf-pseudo', which);
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        if (!PSEUDO_SKIP.has(p)) span.style.setProperty(p, ps.getPropertyValue(p), ps.getPropertyPriority(p));
      }
      span.textContent = text;
      if (which === 'before') el.insertBefore(span, el.firstChild); else el.appendChild(span);
      el.setAttribute(`data-hf-no-${which}`, '');
      n++;
    }
  }
  if (n && !root.querySelector('style[data-hf-pseudo-off]')) {
    const st = doc.createElement('style'); st.setAttribute('data-hf-pseudo-off', '');
    st.textContent = '[data-hf-no-before]::before{content:none!important}[data-hf-no-after]::after{content:none!important}';
    root.prepend(st);
  }
  return n;
}

// ---- paint order ---------------------------------------------------------------------------------------------------------------------
// The renderer paints in DOM order and ignores z-index and the "positioned elements paint above in-flow ones" rule: an absolutely positioned
// badge written BEFORE a later in-flow card ends up behind it. Out-of-flow children (position absolute / fixed) are moved to where a browser
// paints them among their siblings: negative z-index first, then the in-flow children in their own order, then z-index auto / 0 in tree
// order, then positive z-index ascending. In-flow children never move (that would change the layout). Moving a node is invisible in a
// browser (it paints the same), so this only runs while rendering the video.

/** The z-order bucket of an out-of-flow child: -1 behind the in-flow children, 0 above them, 1 above that (by `z`). Null for an in-flow child. */
export function paintBucket(position, zIndex) {
  if (position !== 'absolute' && position !== 'fixed') return null;
  const z = zIndex === 'auto' || zIndex === '' ? 0 : parseInt(zIndex, 10);
  if (!Number.isFinite(z)) return { bucket: 0, z: 0 };
  return { bucket: z < 0 ? -1 : z === 0 ? 0 : 1, z };
}

/** Reorders each element's out-of-flow children as described above. Returns how many nodes moved. */
export function applyPaintOrderCompat(root) {
  let moved = 0;
  for (const parent of [root, ...root.querySelectorAll('*')]) {
    if (parent.tagName.toLowerCase() === 'svg' || parent.children.length < 2) continue;
    if ([...parent.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue; // mixed text and elements: moving would reorder the text
    const kids = [...parent.children].filter((k) => k.tagName !== 'STYLE' && k.tagName !== 'SCRIPT');
    // Slice final5: an in-flow child that is positioned with a positive z-index (`position: relative; z-index: 1`, the content layer) paints ABOVE
    // an absolute `z-index: 0` background written next to it; it cannot be moved (layout), so such background goes behind the whole flow instead
    // (mg:8a36f4ee: the gradient background was appended after the content and covered all of its text).
    let flowZ = 0;
    const relative = new Set(); // slice final7: in-flow `position: relative` (z-index auto / 0) children are positioned: they paint in tree order WITH the absolute ones
    const info = kids.map((k) => {
      if (k.hasAttribute('data-hf-bg')) return { bucket: -1, z: -1e9 };
      const cs = getComputedStyle(k); const b = paintBucket(cs.position, cs.zIndex);
      if (b === null && (cs.position === 'relative' || cs.position === 'sticky') && cs.zIndex !== 'auto') { const z = parseInt(cs.zIndex, 10); if (Number.isFinite(z) && z > flowZ) flowZ = z; }
      if (b === null && (cs.position === 'relative' || cs.position === 'sticky') && (cs.zIndex === 'auto' || cs.zIndex === '' || parseInt(cs.zIndex, 10) === 0)) relative.add(k);
      return b;
    }); // our own background <img> stays behind the content
    if (flowZ > 0) info.forEach((b, i) => { if (b && b.bucket >= 0 && b.z < flowZ) info[i] = { bucket: -1, z: b.z }; });
    if (!info.some((i) => i !== null)) continue;
    const front = [], flow = [], mid = [], top = [];
    kids.forEach((k, i) => {
      const b = info[i];
      if (b === null) flow.push(k); else if (b.bucket < 0) front.push([k, b.z, i]); else if (b.bucket === 0) mid.push(k); else top.push([k, b.z, i]);
    });
    front.sort((a, b) => a[1] - b[1] || a[2] - b[2]); top.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
    // Slice final7: an absolute z-auto child written BEFORE a positioned in-flow sibling stays below it (mg:614fbd3c: the translucent card background,
    // written first, was moved after the relative text wrapper and washed the text out).
    const midBefore = (r) => mid.filter((m) => kids.indexOf(m) < kids.indexOf(r));
    const placed = new Set(); const flowAndMid = [];
    for (const f of flow) { if (relative.has(f)) for (const m of midBefore(f)) if (!placed.has(m)) { placed.add(m); flowAndMid.push(m); } flowAndMid.push(f); }
    for (const m of mid) if (!placed.has(m)) flowAndMid.push(m);
    const want = [...front.map((x) => x[0]), ...flowAndMid, ...top.map((x) => x[0])];
    if (want.every((k, i) => k === kids[i])) continue;
    // Re-append in the wanted order after the last non-moving node (style / script children stay where they are).
    // Slice final13: the whitespace-only text nodes between inline children stay put when the elements are re-appended, so every space piled up in front of the first element
    // and the words ran together (hw-title: "shinelikethestar"). Each one goes back right after the element it followed.
    const spaces = [...parent.childNodes].filter((c) => c.nodeType === 3).map((c) => ({ c, prev: c.previousElementSibling }));
    for (const k of want) { parent.appendChild(k); }
    for (const { c, prev } of spaces) { if (prev && prev.parentNode === parent) prev.after(c); else parent.insertBefore(c, parent.firstChild); }
    moved += want.filter((k, i) => k !== kids[i]).length;
  }
  return moved;
}

/** Everything the web renderer needs re-expressed before a frame is drawn (rendering only): stripes, paint order, masks. */
export function applyRenderCompat(root, hooks = {}, doc = typeof document !== 'undefined' ? document : null) {
  return applyRenderCompatFinal24Pre(root) + applyClipPathUrlCompat(root, doc) + applyTabularNumsCompat(root, doc) + applyBackgroundCompat(root, hooks, doc) + applyGradientCompat(root, hooks, doc) + applyPaintOrderCompat(root) + applyMaskCompat(root, hooks, doc) + applyPremultipliedGradients(root) + applySvgDefsCompat(root, doc) + applySvgBoxCompat(root) + applySvgStyleCompat(root) + applyBoxShadowSpreadCompat(root, doc, hooks) + applySwarmCompat(root, doc, hooks) + applyForeignObjectCompat(root, doc) + applyZeroClipCompat(root) + applyBehindBackgroundCompat(root) + applyTextShadowCompat(root, doc) + applyUrlBackgroundCompat(root, hooks, doc) + applyUrlLayerBackgroundCompat(root, hooks, doc) + applyPerspectiveCompat(root) + applySvgFontCompat(root, doc) + applyTextShadowAlphaCompat(root) + applyRenderCompatFinal14(root, doc);
}

// ---- stacked / radial / linear gradient backgrounds -----------------------------------------------------------------------------------
// The renderer draws one centred radial gradient, but an `at X Y` position or a % size renders blank, and an element with several stacked
// gradient layers loses all of them. An element whose whole background-image is made of radial / linear / repeating-linear gradients is
// therefore drawn once into a 1:1 PNG (all layers, in order), no-repeat at 0 0, keeping the element's background colour.

/** One linear layer (computed value) for a box of w x h: { angle, stops: [{ pos (px along the gradient line), color }], repeating } or null. */
/** Slice final12: `calc(100% - 80px)` stop positions (computed values keep them) become plain px for a gradient line of `len` px. */
export function resolveCalcStops(stop, len) {
  return String(stop).replace(/calc\(\s*(-?[\d.]+)%\s*([+-])\s*([\d.]+)px\s*\)/gi, (_, pct, sign, px) => `${((parseFloat(pct) / 100) * len + (sign === '-' ? -1 : 1) * parseFloat(px)).toFixed(3)}px`);
}
export function parseLinearLayer(value, w, h) {
  const m = /^\s*(repeating-)?linear-gradient\((.*)\)\s*$/is.exec(String(value || ''));
  if (!m) return null;
  const parts = splitTop(m[2]);
  if (parts.length < 2) return null;
  let angle = 180, from = 0;
  const head = parts[0].trim();
  const dm = /^(-?[\d.]+)deg$/i.exec(head);
  if (dm) { angle = parseFloat(dm[1]); from = 1; }
  else if (/^to\s/i.test(head)) {
    const dir = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270 }[head.toLowerCase().replace(/\s+/g, ' ')];
    if (dir === undefined) return null;
    angle = dir; from = 1;
  }
  const th = (angle * Math.PI) / 180;
  const len = Math.abs(w * Math.sin(th)) + Math.abs(h * Math.cos(th));
  const stops = [];
  for (const s0 of parts.slice(from)) {
    const s = resolveCalcStops(s0, len);
    const sm = /^(rgba?\([^)]*\)|transparent|[a-z]+)\s*(.*)$/i.exec(s.trim());
    if (!sm) return null;
    const color = /^transparent$/i.test(sm[1]) ? 'rgba(0,0,0,0)' : sm[1];
    const toks = sm[2].trim() ? sm[2].trim().split(/\s+/) : [];
    const ps = toks.map((t) => { const x = /^(-?[\d.]+)(px|%)$/.exec(t); return x ? (x[2] === '%' ? (parseFloat(x[1]) / 100) * len : parseFloat(x[1])) : null; });
    if (ps.some((p) => p === null)) return null;
    for (const p of (ps.length ? ps : [null])) stops.push({ color, pos: p });
  }
  if (stops[0].pos === null) stops[0].pos = 0;
  if (stops[stops.length - 1].pos === null) stops[stops.length - 1].pos = len;
  let prev = stops[0].pos;
  for (const s of stops) { if (s.pos !== null) { s.pos = Math.max(prev, s.pos); prev = s.pos; } }
  for (let i = 0; i < stops.length; i++) {
    if (stops[i].pos !== null) continue;
    let j = i; while (stops[j].pos === null) j++;
    const a = stops[i - 1].pos, b = stops[j].pos;
    for (let k = i; k < j; k++) stops[k].pos = a + ((b - a) * (k - i + 1)) / (j - i + 1);
  }
  return { angle, len, stops, repeating: !!m[1] };
}

// A browser blends gradient colours PREMULTIPLIED by alpha; the renderer (and a canvas gradient) blends them straight. Between a colour and a
// partly transparent one (`#c050a0 -> rgba(0,0,0,.3)`, the shading of a bar, a glow fading out) the straight blend is clearly darker (probe
// `f2-grad-black30`: 11 levels of mean difference; a radial fading to `transparent` through grey: `f2-radial-transparent`). Every stop pair whose
// alpha differs is therefore split into STEPS sub-stops whose colour is interpolated premultiplied, which the renderer then blends straight.
const RGBA = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i;
const PM_STEPS = 8;
function parseStop(arg) {
  const m = RGBA.exec(arg.trim());
  if (!m) return null;
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
  const rest = arg.trim().slice(m[0].length).trim();
  const pm = /^(-?[\d.]+)(px|%)$/.exec(rest);
  // a position of exactly 0 has no unit of its own (`0px` in a computed value, `0` as authored): it joins whichever unit the other stops use
  return { rgb: [+m[1], +m[2], +m[3]], a, rest, pos: pm ? parseFloat(pm[1]) : null, unit: pm ? (parseFloat(pm[1]) === 0 ? '0' : pm[2]) : null };
}
/**
 * Slice final8: Chrome serialises a computed `color-mix(...)` (and every other non-sRGB colour function) inside a gradient as `color(srgb r g b / a)`
 * or `oklch(...)`, which the renderer's gradient parser does not understand: the whole gradient then paints nothing (aurora-drift: all three
 * blobs missing, probe `cm`: 56.7k px differ; a plain `background-color` / `color` of the same form is fine). Such colours are rewritten to rgba().
 */
const COLOR_FN = /\b(?:color|oklch|oklab|lab|lch|hwb|display-p3)\(([^()]*)\)/gi;
let colorCanvas = null;
function toRgbaText(fn, doc) {
  const m = /^color\(\s*srgb\s+([\d.e+-]+)\s+([\d.e+-]+)\s+([\d.e+-]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i.exec(fn);
  const q = (v) => Math.round(Math.min(1, Math.max(0, parseFloat(v))) * 255);
  if (m) { const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]); return `rgba(${q(m[1])}, ${q(m[2])}, ${q(m[3])}, ${+a.toFixed(4)})`; }
  if (!doc) return fn;
  try { // any other colour space: let a canvas convert it (getImageData is sRGB 8 bit)
    colorCanvas ||= doc.createElement('canvas'); colorCanvas.width = colorCanvas.height = 1;
    const g = colorCanvas.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = fn; g.fillRect(0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data; return d[3] ? `rgba(${d[0]}, ${d[1]}, ${d[2]}, ${+(d[3] / 255).toFixed(4)})` : 'rgba(0, 0, 0, 0)';
  } catch { return fn; }
}
export function rgbaColorFunctions(layer, doc = typeof document !== 'undefined' ? document : null) {
  const t = String(layer || '');
  return t.replace(COLOR_FN, (all) => toRgbaText(all, doc));
}

/**
 * Slice final8: the renderer mis-places a gradient whose FIRST or LAST colour has no position while another stop does (probe: `linear-gradient(135deg, a, b 50%, c)`
 * differs from the browser in 130k of 230k px; `a 0%, b 50%, c 100%` matches, and so does a two-colour gradient). The missing end positions are written out.
 */
export function explicitEndStops(layer) {
  const m = /^\s*((?:repeating-)?(?:linear|radial|conic)-gradient)\((.*)\)\s*$/is.exec(String(layer || ''));
  if (!m || /^repeating/i.test(m[1])) return layer;
  const args = splitTop(m[2]);
  const isStop = (a) => RGBA.test(a.trim()) || /^(#[0-9a-f]{3,8}|transparent)\b/i.test(a.trim());
  const idx = args.map((a, i) => (isStop(a) ? i : -1)).filter((i) => i >= 0);
  if (idx.length < 3) return layer;
  const hasPos = (a) => /\s-?[\d.]+(%|px|deg|turn)\s*$/.test(a.trim()) || /\)\s+-?[\d.]+(%|px|deg|turn)\s*$/.test(a.trim());
  const first = idx[0], last = idx[idx.length - 1];
  if (!idx.some((i) => hasPos(args[i])) || (hasPos(args[first]) && hasPos(args[last]))) return layer;
  if (/conic/i.test(m[1])) return layer;
  const unit = /px\s*$/.test(args.find((a, i) => idx.includes(i) && hasPos(a)) ?? '') ? 'px' : '%';
  if (unit === 'px') return layer; // the gradient line length is needed to name 100%: left as authored
  const out = args.slice();
  if (!hasPos(args[first])) out[first] = `${args[first].trim()} 0%`;
  if (!hasPos(args[last])) out[last] = `${args[last].trim()} 100%`;
  return `${m[1]}(${out.join(', ')})`;
}
const normalizeGradient = (l, doc) => premultiplyGradient(explicitEndStops(rgbaColorFunctions(l, doc)));

/** `gradient(...)` text with every colour pair of differing alpha expanded to premultiplied sub-stops; the input unchanged when there is none. */
export function premultiplyGradient(layer) {
  const m = /^\s*((?:repeating-)?(?:linear|radial)-gradient)\((.*)\)\s*$/is.exec(String(layer || ''));
  if (!m) return layer;
  const args = splitTop(m[2]);
  const stops = args.map(parseStop);
  const first = stops.findIndex((x) => x), last = stops.length - 1 - [...stops].reverse().findIndex((x) => x);
  if (first < 0) return layer;
  const pairs = [];
  for (let i = first; i < last; i++) if (stops[i] && stops[i + 1] && stops[i].a !== stops[i + 1].a) pairs.push(i);
  if (!pairs.length) return layer;
  // positions: a missing first/last is 0% / 100% (when the others are %), missing middle ones are spread evenly; a pair without both
  // positions in one unit falls back to the neighbour colour trick (alpha-0 stops only) below
  const unit = stops.find((x) => x && x.unit && x.unit !== '0')?.unit ?? '%';
  const known = stops.map((x) => (!x ? 0 : x.unit === unit || x.unit === '0' ? x.pos : x.unit === null ? null : undefined)); // non-stop arguments (direction, shape) hold a dummy 0
  if (known.some((k) => k === undefined)) return layer; // mixed units: left as authored
  const pos = known.slice();
  if (pos[first] === null) pos[first] = 0;
  if (pos[last] === null) pos[last] = unit === '%' ? 100 : null;
  if (pos[last] === null) return layer;
  for (let i = first; i <= last; i++) {
    if (pos[i] !== null) continue;
    let j = i; while (pos[j] === null) j++;
    const a0 = pos[i - 1], b0 = pos[j];
    for (let k = i; k < j; k++) pos[k] = a0 + ((b0 - a0) * (k - i + 1)) / (j - i + 1);
  }
  const out = [];
  args.forEach((arg, i) => {
    const x = stops[i];
    if (!x) { out.push(arg); return; }
    out.push(`rgba(${x.rgb.join(', ')}, ${x.a}) ${+pos[i].toFixed(3)}${unit}`);
    if (pairs.includes(i)) {
      const y = stops[i + 1];
      for (let k = 1; k < PM_STEPS; k++) {
        const t = k / PM_STEPS, a = x.a + (y.a - x.a) * t;
        const pr = x.rgb.map((c, ch) => (c * x.a * (1 - t) + y.rgb[ch] * y.a * t) / (a || 1));
        out.push(`rgba(${pr.map((v) => Math.round(v)).join(', ')}, ${+a.toFixed(4)}) ${+(pos[i] + (pos[i + 1] - pos[i]) * t).toFixed(3)}${unit}`);
      }
    }
  });
  return `${m[1]}(${out.join(', ')})`;
}

/**
 * Slice final8: `conic-gradient(from <angle> at X Y, <colour> <pos> [<pos>], ...)` (COMPUTED value) as { from (deg), cx, cy, stops: [{ at 0..1, color }] }; null when not understood.
 * The renderer paints no conic gradient at all (conic-progress-ring: the ring was missing); a canvas can (`createConicGradient`).
 */
export function parseConic(layer, w, h) {
  const m = /^\s*conic-gradient\((.*)\)\s*$/is.exec(String(layer || ''));
  if (!m) return null;
  const parts = splitTop(m[1]);
  let from = 0, cx = w / 2, cy = h / 2;
  if (/^(from\s|at\s)/i.test(parts[0])) {
    const head = parts.shift();
    const f = /from\s+(-?[\d.]+)(deg|turn|rad|grad)?/i.exec(head);
    if (f) { const v = parseFloat(f[1]); from = f[2] === 'turn' ? v * 360 : f[2] === 'rad' ? (v * 180) / Math.PI : f[2] === 'grad' ? v * 0.9 : v; }
    const at = /\bat\s+(\S+)(?:\s+(\S+))?\s*$/i.exec(head);
    if (at) { const x = len(at[1], w), y = len(at[2] ?? '50%', h); if (x === null || y === null) return null; cx = x; cy = y; }
  }
  const stops = [];
  for (const part of parts) {
    const sm = /^(rgba?\([^)]*\)|transparent|#[0-9a-f]{3,8}|[a-z]+)\s*(.*)$/i.exec(part.trim());
    if (!sm) return null;
    const ps = sm[2].trim() ? sm[2].trim().split(/\s+/) : [null];
    for (const tok of ps) {
      let at = null;
      if (tok !== null) { const tm = /^(-?[\d.]+)(%|deg|turn)?$/.exec(tok); if (!tm) return null; const v = parseFloat(tm[1]); at = tm[2] === '%' ? v / 100 : tm[2] === 'deg' ? v / 360 : tm[2] === 'turn' ? v : v === 0 ? 0 : null; if (at === null) return null; }
      stops.push({ color: /^transparent$/i.test(sm[1]) ? 'rgba(0,0,0,0)' : sm[1], at });
    }
  }
  if (stops.length < 2) return null;
  if (stops[0].at === null) stops[0].at = 0;
  if (stops[stops.length - 1].at === null) stops[stops.length - 1].at = 1;
  let prev = 0;
  for (const st of stops) if (st.at !== null) { st.at = Math.min(1, Math.max(prev, st.at)); prev = st.at; }
  for (let i = 0; i < stops.length; i++) {
    if (stops[i].at !== null) continue;
    let j = i; while (stops[j].at === null) j++;
    const a = stops[i - 1].at, b = stops[j].at;
    for (let k = i; k < j; k++) stops[k].at = a + ((b - a) * (k - i + 1)) / (j - i + 1);
  }
  return { from, cx, cy, stops };
}

/** Paints the layers (CSS order: first = top) into a new w x h canvas; null when a layer cannot be expressed. */
export function bakeGradientLayers(layers, w, h, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return null;
  const c = doc.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); if (!g) return null;
  for (const layer0 of [...layers].reverse()) {
    const layer = normalizeGradient(layer0, doc);
    if (/^\s*conic-gradient\(/i.test(layer)) {
      const p = parseConic(layer, w, h);
      if (!p || typeof g.createConicGradient !== 'function') return null;
      const grad = g.createConicGradient(((p.from - 90) * Math.PI) / 180, p.cx, p.cy);
      for (const st of p.stops) grad.addColorStop(st.at, st.color);
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
    } else if (/^\s*radial-gradient\(/i.test(layer)) {
      const p = parseRadialMask(layer, w, h);
      if (!p) return null;
      const last = Math.max(p.rx, p.stops[p.stops.length - 1].pos);
      g.save(); g.translate(p.cx, p.cy); g.scale(1, p.ry / p.rx);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, last);
      for (const s of p.stops) grad.addColorStop(Math.min(1, Math.max(0, s.pos / last)), s.color);
      g.fillStyle = grad; g.fillRect(-1e5, -1e5, 2e5, 2e5); g.restore();
    } else {
      const p = parseLinearLayer(layer, w, h);
      if (!p) return null;
      const th = (p.angle * Math.PI) / 180;
      g.save(); g.translate(w / 2, h / 2); g.rotate(th - Math.PI / 2);
      const big = Math.hypot(w, h);
      const s0 = p.stops[0].pos, s1 = p.stops[p.stops.length - 1].pos, period = s1 - s0;
      if (p.repeating) {
        if (!(period > 0.5)) { g.restore(); return null; }
        const k0 = Math.floor((-p.len / 2 - (-p.len / 2 + s0)) / period) - 1, k1 = Math.ceil((p.len / 2 - (-p.len / 2 + s0)) / period) + 1;
        if (k1 - k0 > 4000) { g.restore(); return null; }
        for (let k = k0; k <= k1; k++) {
          const o = -p.len / 2 + s0 + k * period;
          const lg = g.createLinearGradient(o, 0, o + period, 0);
          for (const s of p.stops) lg.addColorStop((s.pos - s0) / period, s.color);
          g.fillStyle = lg; g.fillRect(o, -big, period, 2 * big);
        }
      } else {
        const L = p.len || 1;
        const lg = g.createLinearGradient(-L / 2, 0, L / 2, 0);
        for (const s of p.stops) lg.addColorStop(Math.min(1, Math.max(0, s.pos / L)), s.color);
        g.fillStyle = lg; g.fillRect(-big, -big, 2 * big, 2 * big);
      }
      g.restore();
    }
  }
  return c;
}

/** Re-draws gradient backgrounds that contain a radial gradient or stacked layers as one PNG (see above). Returns how many were converted. */
export function applyBackgroundCompat(root, hooks = {}, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return 0;
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    // slice final8: our own `background-image: none` hides the author's gradient from getComputedStyle, so a gradient that CHANGES per frame (conic-progress-ring: the
    // arc grows through a registered custom property) stayed frozen at the mount-time bake. Lift it, read the real value, and the bake below puts it back.
    if (el.dataset?.hfBgNone === '1' && el.style.backgroundImage === 'none') el.style.removeProperty('background-image');
    restoreBakedColor(el); // slice final13: give back the background colour hidden after a bake (see hideBakedColor)
    const cs = getComputedStyle(el);
    const bi = cs.backgroundImage;
    if (!bi || !bi.includes('gradient(')) continue;
    const layers = splitTop(bi).filter((x) => x !== 'none');
    const hasRadial = layers.some((l) => /^(radial|conic)-gradient\(/i.test(l));
    // The renderer does not paint `background-color` under a background-image (probe `f2-bgcolor-under-grad`: a bar of #c050a0 with a
    // translucent shading gradient came out as the page behind it). When the gradient is partly transparent the colour is baked in as the bottom layer.
    const under = parseStop(cs.backgroundColor || '');
    const translucent = layers.some((l) => { const a = [...String(l).matchAll(/rgba?\([^)]*\)/gi)].map((x) => parseStop(x[0])); return a.some((x) => x && x.a < 1); });
    const bakeColor = !!(under && under.a > 0 && translucent);
    // Slice final7: ... except one whose stops are positioned in px (probe: the renderer reads `transparent 100px, #f00 150px` as an even ramp over the whole box).
    const pxStops = layers.length === 1 && /^linear-gradient\(/i.test(layers[0]) && /[\d.]\s*px\b/i.test(layers[0].replace(/^linear-gradient\(/i, ''));
    if (!hasRadial && layers.length < 2 && !bakeColor && !pxStops) continue; // a single linear gradient is drawn correctly
    const gradLayers = [...layers];
    if (bakeColor) layers.push(`linear-gradient(${cs.backgroundColor}, ${cs.backgroundColor})`);
    if (!layers.every((l) => /^(repeating-)?(linear|radial|conic)-gradient\(/i.test(l))) continue; // url() layers ...: left alone (applyUrlBackgroundCompat)
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!(w > 0 && h > 0) || w * h > 4096 * 4096) continue;
    // A sized tile (`background-size: 32px 32px`, a dot grid): slice final5 bakes ONE tile and repeats it over the box (mg:c8675840 "Dial Chapter
    // Card": the renderer drew a single tile in the corner and lost the background colour). Only a single layer size in px, repeating from 0 0.
    const sizes = cs.backgroundSize.split(',').map((t) => t.trim());
    let tile = null;
    if (!sizes.every((t) => /^auto(\s+auto)?$/.test(t))) {
      const same = (v) => [...new Set(v.split(',').map((t) => t.trim()))]; // several layers that all use the same size / repeat / position (a grid made of two linear gradients)
      const tm = same(cs.backgroundSize).length === 1 ? /^([\d.]+)px(?:\s+([\d.]+)px)?$/.exec(sizes[0]) : null;
      const repeat = same(cs.backgroundRepeat).every((t) => /^repeat( repeat)?$/.test(t)), at0 = same(cs.backgroundPosition).every((t) => /^(0%|0px)( (0%|0px))?$/.test(t));
      if (!tm || !repeat || !at0 || !(parseFloat(tm[1]) >= 2)) continue; // other sizes / repeat modes: left alone
      tile = { w: Math.round(parseFloat(tm[1])), h: Math.round(parseFloat(tm[2] ?? tm[1])) };
    }
    if (/-?text/.test(cs.backgroundClip) || cs.webkitBackgroundClip === 'text') continue; // gradient text: the glyphs are the clip
    const key = `${bi}|${bakeColor ? cs.backgroundColor : ""}|${w}x${h}|${tile ? `${tile.w}x${tile.h}` : ''}`;
    const have = [...el.children].find((c) => c.hasAttribute('data-hf-bg'));
    if (have && have.dataset.key === key) { el.style.backgroundImage = 'none'; if (bakeColor) hideBakedColor(el, cs.backgroundColor); continue; }
    let c;
    if (tile) {
      const t = bakeGradientLayers(gradLayers, tile.w, tile.h, doc);
      if (!t) continue;
      c = doc.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); if (!g) continue;
      if (bakeColor) { g.fillStyle = cs.backgroundColor; g.fillRect(0, 0, w, h); }
      g.fillStyle = g.createPattern(t, 'repeat'); g.fillRect(0, 0, w, h);
    } else c = bakeGradientLayers(layers, w, h, doc);
    if (!c) continue;
    setBackgroundImg(el, c.toDataURL('image/png'), key, hooks, doc);
    if (bakeColor) hideBakedColor(el, cs.backgroundColor);
    n++;
  }
  return n;
}

// Slice final13: a baked PNG that already contains the element's (translucent) background colour must not be painted again by the renderer: `rgba(255,255,255,.18)`
// under a translucent stripe gradient came out as alpha .33 (zoom-through-transition: the card was 1.6x too light; probe 100 vs 66 against the browser's 66).
function hideBakedColor(el, color) {
  if (el.dataset.hfBakedColor === undefined) el.dataset.hfBakedColor = el.style.backgroundColor;
  el.style.backgroundColor = 'transparent';
  el.dataset.hfBakedColorOf = color;
}
function restoreBakedColor(el) {
  if (!el.dataset || el.dataset.hfBakedColor === undefined) return;
  if (el.style.backgroundColor === 'transparent') el.style.backgroundColor = el.dataset.hfBakedColor;
  delete el.dataset.hfBakedColor; delete el.dataset.hfBakedColorOf;
}

/** Re-writes the gradient backgrounds that were not baked (single layers with partly transparent stops) with premultiplied sub-stops. Re-runnable. */
export function applyPremultipliedGradients(root) {
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const bi = getComputedStyle(el).backgroundImage;
    if (!bi || !bi.includes('gradient(')) continue;
    if (el.getAttribute('data-hf-pm') === bi) continue; // already rewritten (the computed value is our own text)
    const layers = splitTop(bi);
    const fixed = layers.map((l) => normalizeGradient(l));
    if (fixed.every((l, i) => l === layers[i])) continue;
    el.style.backgroundImage = fixed.join(', ');
    el.setAttribute('data-hf-pm', getComputedStyle(el).backgroundImage);
    n++;
  }
  return n;
}

// ---- url(#id) references to another <svg> ----------------------------------------------------------------------------------------------
// A common pattern: one hidden <svg><defs> holds the filters / gradients / masks and the visible <svg> elements point at them with `url(#id)`.
// A browser resolves that across the whole page; the renderer serialises each inline <svg> ALONE, so the reference is lost and the shape is drawn
// with the default fill (a paper-grain rect became a flat grey sheet, a chart's gradient area became black). Every referenced definition that
// lives in another <svg> is copied into the referencing <svg> (a <defs data-hf-defs> at its start). Re-runnable: earlier copies are replaced.

const URL_REF = /url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/g;
/** The ids an element refers to through url(#id) in its presentation attributes and inline style. */
export function svgUrlRefs(el) {
  const out = new Set();
  const take = (v) => { if (!v) return; for (const m of String(v).matchAll(URL_REF)) out.add(m[1]); };
  for (const a of ['fill', 'stroke', 'filter', 'mask', 'clip-path', 'marker-start', 'marker-mid', 'marker-end', 'style']) take(el.getAttribute?.(a));
  return out;
}

/** Copies cross-svg definitions into the svg that uses them. Returns how many definitions were copied. */
export function applySvgDefsCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return 0;
  for (const old of root.querySelectorAll('defs[data-hf-defs]')) old.remove();
  let n = 0;
  for (const svg of root.querySelectorAll('svg')) {
    const wanted = new Set();
    for (const el of [svg, ...svg.querySelectorAll('*')]) for (const id of svgUrlRefs(el)) wanted.add(id);
    const missing = [...wanted].filter((id) => !svg.querySelector(`[id="${id.replace(/"/g, "\\\"")}"]`));
    if (!missing.length) continue;
    let defs = null;
    for (const id of missing) {
      const src = doc.getElementById(id);
      if (!src || svg.contains(src) || !src.closest('svg')) continue;
      if (!defs) { defs = doc.createElementNS('http://www.w3.org/2000/svg', 'defs'); defs.setAttribute('data-hf-defs', ''); svg.insertBefore(defs, svg.firstChild); }
      defs.appendChild(src.cloneNode(true));
      n++;
    }
  }
  return n;
}

// ---- svg with `position: absolute; inset: 0` and no width / height ---------------------------------------------------------------------------
// An svg is a replaced element: `inset: 0` does not stretch it, it keeps its 300 x 150 default box. A browser still shows content that
// overflows the box (`overflow: visible`); the renderer draws the svg as an image of its box, so everything outside it is cut off
// (`rui:cursor-path` was missing from the export: its route and cursor sit beyond 300 x 150). Such an svg is given the size of its parent; one
// with a viewBox is left alone (the box size would change the scale).

/** Stretches absolutely positioned, overflow-visible svgs without their own size to their containing box. Returns how many were changed. */
export function applySvgBoxCompat(root) {
  let n = 0;
  for (const svg of root.querySelectorAll('svg')) {
    const ours = svg.hasAttribute('data-hf-sized'); // an attribute pair this pass wrote earlier is refreshed (the CSS size may animate)
    if (!ours && (svg.hasAttribute('width') || svg.hasAttribute('height'))) continue;
    if (svg.hasAttribute('viewBox')) continue; // a viewBox would scale the drawing with the box
    const cs = getComputedStyle(svg);
    // Slice final7: a size that only exists as CSS (`style="width:1920px;height:1080px"`, no width / height attributes) is lost in the standalone image,
    // which then falls back to 300 x 150 and is drawn letterboxed into the box (mg:3554d937: bars above and below, a mask cut-out 11% too short).
    if (svg.style.width || svg.style.height) {
      const w = parseFloat(cs.width), h = parseFloat(cs.height);
      if (/px$/.test(cs.width) && /px$/.test(cs.height) && w > 0 && h > 0 && svg.parentElement && !svg.parentElement.closest('svg')) { svg.setAttribute('width', String(w)); svg.setAttribute('height', String(h)); svg.setAttribute('data-hf-sized', ''); n++; }
      continue;
    }
    if (cs.position !== 'absolute' || (cs.overflowX || cs.overflow) !== 'visible') continue;
    const [t, r, b, l] = [cs.top, cs.right, cs.bottom, cs.left];
    if (![t, r, b, l].every((v) => v === '0px')) continue;
    svg.style.width = '100%'; svg.style.height = '100%'; n++;
  }
  return n;
}

// ---- styles of the shapes inside an inline <svg> ----------------------------------------------------------------------------------------
// The renderer serialises each inline <svg> into a standalone image: it carries over the svg's own `fill` and `color` but NOT the page's
// stylesheet, so a rule such as `#under path { fill: none; stroke: var(--ink); stroke-width: 7 }` or a `fill` that a shape inherits from CSS outside
// the svg is lost and the shape is drawn with the default black fill (hw-title: a ruled underline came out as a black blob; hw-write-title: white
// handwriting came out black; text inside an svg lost its page font). Every shape below a top-level svg therefore gets its COMPUTED paint and text
// properties as inline style. Re-runnable: what an earlier pass wrote is removed first (if the component has not changed it) and recomputed, so an
// attribute that a timeline animates (`fill`, `stroke-dashoffset`) is never frozen by a stale inline value.

const SVG_STYLE_SKIP = new Set(['STYLE', 'SCRIPT', 'TITLE', 'DESC', 'METADATA', 'TEXTPATH']);
const SVG_PAINT_PROPS = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'stop-color', 'stop-opacity', 'flood-color', 'flood-opacity', 'lighting-color'];
const SVG_TEXT_PROPS = ['font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'word-spacing', 'text-anchor', 'dominant-baseline'];
const SVG_TEXT_TAGS = new Set(['text', 'tspan']);
// only written when they differ from their default (a default needs no inline copy)
// (`visibility` is NOT copied: a HyperFrames clip's own show/hide runs after this pass and its inherited `hidden` would be frozen onto every child)
const SVG_NON_DEFAULT = { opacity: '1', display: 'inline', filter: 'none', 'clip-path': 'none', mask: 'none', 'paint-order': 'normal' };

/** Gives every shape below a top-level <svg> its computed paint / text properties as inline style. Returns how many elements were touched. */
export function applySvgStyleCompat(root) {
  let n = 0;
  for (const svg of root.querySelectorAll('svg')) {
    if (svg.parentElement && svg.parentElement.closest('svg')) continue; // only top-level svgs
    const els = [...svg.querySelectorAll('*')];
    for (const el of els) { // 1. take back what an earlier pass wrote (unless the component has set its own value since)
      const rec = el.getAttribute('data-hf-svgst');
      if (rec === null) continue;
      try { for (const [k, v] of Object.entries(JSON.parse(rec))) if (el.style.getPropertyValue(k) === v) el.style.removeProperty(k); } catch { /* an unreadable record is simply dropped */ }
      el.removeAttribute('data-hf-svgst');
    }
    // what a <use> instantiates takes its paint from the <use> (inheritance), so inlining the template's own computed paint would override it
    // (hf lt-neon-border: every glow segment came out in the template's default stroke)
    const used = new Set(); for (const u of els) if (u.tagName.toLowerCase() === 'use') { const h = u.getAttribute('href') || u.getAttribute('xlink:href'); if (h && h[0] === '#') used.add(h.slice(1)); }
    const inUsed = (el) => { for (let e = el; e && e !== svg; e = e.parentElement) if (e.id && used.has(e.id)) return true; return false; };
    for (const el of els) { // 2. compute again and write
      if (SVG_STYLE_SKIP.has(el.tagName.toUpperCase()) || el.namespaceURI !== 'http://www.w3.org/2000/svg' || inUsed(el)) continue;
      const cs = getComputedStyle(el); const wrote = {};
      const put = (k) => { const v = cs.getPropertyValue(k).replace(/url\(\s*["']?[^"')#]*#/g, 'url("#'); if (!v || el.style.getPropertyValue(k) !== '') return; if (k in SVG_NON_DEFAULT && v === SVG_NON_DEFAULT[k]) return; el.style.setProperty(k, v); wrote[k] = el.style.getPropertyValue(k); };
      for (const k of SVG_PAINT_PROPS) put(k);
      for (const k of Object.keys(SVG_NON_DEFAULT)) put(k);
      if (SVG_TEXT_TAGS.has(el.tagName.toLowerCase())) for (const k of SVG_TEXT_PROPS) put(k);
      if (Object.keys(wrote).length) { el.setAttribute('data-hf-svgst', JSON.stringify(wrote)); n++; }
    }
  }
  return n;
}

// ---- box-shadow with a SPREAD ----------------------------------------------------------------------------------------------------------
// The renderer reads only the first three lengths of a box-shadow (x, y, blur): the SPREAD is dropped, so `0 0 0 3000px #fff` (a full-frame
// cut-out around a transparent window, mg:442ab610 "AI video script builder") or a ring `0 0 0 4px colour` is drawn as nothing. Each such shadow
// is taken off the element and drawn by a ghost box placed right before it: same box, a `border` as wide as the spread (so the ring is hollow
// like a real shadow, which never paints inside the border box), corner radii grown by the spread, the shadow offset applied, and the element's
// own transform / opacity copied. A blurred shadow with a spread keeps its blur on the ghost (it also bleeds into the box, which only shows when
// the element itself is see-through). Re-runnable: the shadow list is restored first and judged again.

const splitShadows = (v) => { const out = []; let d = 0, cur = ''; for (const ch of String(v)) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
/** One computed box-shadow layer ("rgb(0, 0, 0) 0px 0px 0px 3000px" / "... inset") -> { color, x, y, blur, spread, inset } or null. */
export function parseShadowLayer(layer) {
  const inset = /\binset\b/i.test(layer);
  const rest = layer.replace(/\binset\b/i, '').trim();
  const cm = /(rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8})/i.exec(rest);
  const color = cm ? cm[0] : 'rgba(0, 0, 0, 0.5)';
  const nums = (cm ? rest.replace(cm[0], '') : rest).trim().split(/\s+/).filter(Boolean).map(parseFloat);
  if (nums.length < 2 || nums.some((x) => Number.isNaN(x))) return null;
  return { color, x: nums[0], y: nums[1], blur: nums[2] ?? 0, spread: nums[3] ?? 0, inset };
}

/**
 * Slice final7: a blurred shadow with a spread, drawn as a picture. The renderer clips `filter: blur()` to the element's border-radius, so the ghost
 * element's soft edge (the glow of a round ring, mg:a9f9348f) was cut off at the ghost's own outline. The shadow is instead filled and blurred in a canvas
 * (a canvas filter has no such clip), the element's own border box is cut out of it (a box-shadow never paints under the box), and the picture is placed
 * where the ghost would have been, padded by three sigma. Returns { url, pad } or null (no canvas).
 */
export function shadowGhostPicture(doc, { w, h, s, x, y, blur, color, radii }) {
  if (!doc) return null;
  const sigma = blur / 2, pad = Math.ceil(sigma * 3) + 1;
  const cw = w + 2 * s + 2 * pad, ch = h + 2 * s + 2 * pad;
  if (!(cw > 0 && ch > 0)) return null;
  const S = Math.min(1, 1600 / Math.max(cw, ch));
  const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(cw * S)); c.height = Math.max(1, Math.round(ch * S));
  const g = c.getContext('2d'); if (!g || !g.roundRect) return null;
  g.scale(S, S);
  const corners = (grow) => radii.map((r) => ({ x: Math.max(0, r.x + grow), y: Math.max(0, r.y + grow) }));
  g.filter = `blur(${sigma * S}px)`; g.fillStyle = color;
  g.beginPath(); g.roundRect(pad, pad, w + 2 * s, h + 2 * s, corners(s)); g.fill();
  g.filter = 'none'; g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.roundRect(pad + s - x, pad + s - y, w, h, corners(0)); g.fillStyle = '#000'; g.fill();
  return { url: c.toDataURL('image/png'), pad };
}

export function applyBoxShadowSpreadCompat(root, doc = typeof document !== 'undefined' ? document : null, hooks = {}) {
  if (!doc) return 0;
  const els = [root, ...root.querySelectorAll('*')];
  for (const el of els) { // 1. give back what an earlier pass changed, drop its ghosts
    if (el.__hfSpread) { for (const g of el.__hfSpread.ghosts) g.remove(); if (el.style.boxShadow === el.__hfSpread.set) el.style.boxShadow = el.__hfSpread.orig; delete el.__hfSpread; }
  }
  let n = 0;
  for (const el of els) {
    if (el.hasAttribute && el.hasAttribute('data-hf-spread-ghost')) continue;
    const cs = getComputedStyle(el);
    if (!cs.boxShadow || cs.boxShadow === 'none') continue;
    const layers = splitShadows(cs.boxShadow).map(parseShadowLayer);
    if (!layers.some((l) => l && !l.inset && l.spread !== 0)) continue;
    const parent = el.parentNode; if (!parent || !(el.offsetWidth > 0 && el.offsetHeight > 0)) continue;
    const kept = []; const ghosts = [];
    // Slice final7: a computed radius can be a percentage (`border-radius: 50%` stays "50%"); it was read as 50 px (mg:a9f9348f: the glow of a round ring
    // came out as a rounded square). Each corner is { x, y } in px (a percentage is of the width / height).
    const radii = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map((k) => {
      const [a, b = a] = String(cs[k]).trim().split(/\s+/);
      const one = (t, ref) => (/%$/.test(t) ? (parseFloat(t) / 100) * ref : parseFloat(t) || 0);
      return { x: one(a, el.offsetWidth), y: one(b, el.offsetHeight) };
    });
    const origin = cs.transformOrigin.split(' ').map(parseFloat);
    for (let i = layers.length - 1; i >= 0; i--) { // CSS paints the first shadow on top: the last layer goes first (lowest)
      const l = layers[i]; const raw = splitShadows(cs.boxShadow)[i];
      if (!l || l.inset || l.spread === 0) { kept.unshift(raw); continue; }
      const s = Math.max(-Math.min(el.offsetWidth, el.offsetHeight) / 2, Math.min(l.spread, 4000));
      if (s < 0) { kept.unshift(raw); continue; } // a negative spread shrinks the shadow: left alone
      const pic = l.blur > 0 ? shadowGhostPicture(doc, { w: el.offsetWidth, h: el.offsetHeight, s, x: l.x, y: l.y, blur: l.blur, color: l.color, radii }) : null;
      if (pic) {
        const gi = doc.createElement('img'); gi.setAttribute('data-hf-spread-ghost', ''); gi.setAttribute('aria-hidden', 'true'); gi.alt = ''; gi.src = pic.url;
        Object.assign(gi.style, {
          position: 'absolute', maxWidth: 'none', pointerEvents: 'none', margin: '0', padding: '0',
          left: `${el.offsetLeft + l.x - s - pic.pad}px`, top: `${el.offsetTop + l.y - s - pic.pad}px`,
          width: `${el.offsetWidth + 2 * s + 2 * pic.pad}px`, height: `${el.offsetHeight + 2 * s + 2 * pic.pad}px`,
          opacity: cs.opacity, transform: cs.transform === 'none' ? '' : cs.transform,
          transformOrigin: cs.transform === 'none' ? '' : `${(origin[0] || 0) + s - l.x + pic.pad}px ${(origin[1] || 0) + s - l.y + pic.pad}px`,
        });
        ghosts.push(gi);
        if (hooks?.begin && gi.decode) { const hd = hooks.begin(); gi.decode().catch(() => {}).finally(() => hooks.end?.(hd)); } // hold the frame until the picture is decoded
        continue;
      }
      const g = doc.createElement('div'); g.setAttribute('data-hf-spread-ghost', ''); g.setAttribute('aria-hidden', 'true');
      Object.assign(g.style, {
        position: 'absolute', boxSizing: 'content-box', pointerEvents: 'none', margin: '0', padding: '0', background: 'transparent',
        left: `${el.offsetLeft + l.x - s}px`, top: `${el.offsetTop + l.y - s}px`, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`,
        border: `${s}px solid ${l.color}`, borderRadius: `${radii.map((r) => `${r.x + s}px`).join(' ')} / ${radii.map((r) => `${r.y + s}px`).join(' ')}`,
        opacity: cs.opacity, transform: cs.transform === 'none' ? '' : cs.transform,
        transformOrigin: cs.transform === 'none' ? '' : `${(origin[0] || 0) + s - l.x}px ${(origin[1] || 0) + s - l.y}px`,
        filter: l.blur > 0 ? `blur(${l.blur / 2}px)` : '',
      });
      ghosts.push(g);
    }
    for (const g of ghosts) parent.insertBefore(g, el);
    const orig = el.style.boxShadow, set = kept.length ? kept.join(', ') : 'none';
    el.style.boxShadow = set; el.__hfSpread = { ghosts, orig, set: el.style.boxShadow };
    n += ghosts.length;
  }
  return n;
}

// ---- a negative z-index child under its parent's own background --------------------------------------------------------------------------
// The "gradient border" idiom: `.card { position: relative; overflow: hidden; background: <opaque>; } .card > .ring { position: absolute; z-index: -1; ... }`.
// The card is NOT a stacking context, so a browser paints the z-index -1 child BELOW the card's own background (and the card clips it to its padding box):
// it is never seen. The renderer paints a parent's background first and its children after, so the child covered the background (tpl:rve:floating-bubble-text:
// a cyan / magenta rectangle over the whole blue bubble). Such a child is switched off. Only when the parent really hides it: not a stacking context,
// clips (overflow), and has an opaque background (a colour with alpha 1, or a gradient without a transparent / translucent stop) that covers its padding box.

const opaqueColor = (c) => { const m = /^rgba?\(([^)]*)\)$/i.exec(String(c || '').trim()); if (!m) return false; const p = m[1].split(/[\s,/]+/).filter(Boolean); return p.length < 4 || parseFloat(p[3]) >= 1; };
const opaqueBackground = (cs) => {
  if (/content-box/.test(cs.backgroundClip) || /text/.test(cs.backgroundClip)) return false;
  const bi = cs.backgroundImage;
  if (bi && bi !== 'none') return /gradient\(/.test(bi) && !/transparent/i.test(bi) && [...bi.matchAll(/rgba\(([^)]*)\)/gi)].every((m) => parseFloat(m[1].split(/[\s,/]+/)[3] ?? '1') >= 1) && !/\burl\(/.test(bi);
  return opaqueColor(cs.backgroundColor);
};
const formsStackingContext = (cs) => (cs.position !== 'static' && cs.zIndex !== 'auto' && cs.zIndex !== '') || parseFloat(cs.opacity) < 1 || (cs.transform && cs.transform !== 'none') || (cs.filter && cs.filter !== 'none') || (cs.isolation && cs.isolation === 'isolate') || (cs.mixBlendMode && cs.mixBlendMode !== 'normal') || (cs.willChange && /opacity|transform|filter/.test(cs.willChange));

/** Hides absolutely positioned z-index < 0 children that a browser paints under their parent's opaque, clipping background. Returns how many. Re-runnable. */
export function applyBehindBackgroundCompat(root) {
  let n = 0;
  const all = [root, ...root.querySelectorAll('*')];
  for (const el of all) if (el.hasAttribute && el.hasAttribute('data-hf-behind')) { if (el.style.display === 'none') el.style.display = ''; el.removeAttribute('data-hf-behind'); }
  for (const el of all) {
    const parent = el.parentElement;
    if (el === root || !parent || el.closest('svg')) continue;
    const cs = getComputedStyle(el);
    if (cs.position !== 'absolute' || !(parseInt(cs.zIndex, 10) < 0)) continue;
    const ps = getComputedStyle(parent);
    if (formsStackingContext(ps) || ((ps.overflowX || ps.overflow) === 'visible') || !opaqueBackground(ps)) continue;
    el.setAttribute('data-hf-behind', ''); el.style.display = 'none'; n++;
  }
  return n;
}

// ---- text-shadow: the renderer draws the text twice -----------------------------------------------------------------------------------------
// Probe (`harness/probe-html.mjs`, 110 px text, shadow `0 0 20px, 0 0 40px`): text with a text-shadow comes out 1.33 times as heavy as in a browser when it
// has a blur filter, 1.39 times with an opacity below 1, 1.7 times with both (an opaque, unblurred one is exact): once drawn WITH the shadows and once
// plain, each at the element's alpha. Every shadow layer is therefore re-created as a blurred, offset copy of the element's content inside the element
// (below the real text, which loses its text-shadow), and the element is composited as one group (the multiply marker, see ExportGroupMarker), so
// its opacity and blur apply once to text and shadows together, like a browser. Render-only and re-runnable: the copies and the element's inline
// text-shadow / position are put back before every pass. Not handled (left to the renderer): inline elements, children with their own text-shadow,
// several `filter` functions, a shadow with an inset or unparsable layer.

const TS_MARK = 'data-hf-ts';
const GROUP_MARK = 'data-hf-ts-group';

/** The text-shadow layers of a computed value: [{ color, x, y, blur }] or null when one cannot be read. */
export function parseTextShadows(value) {
  if (!value || value === 'none') return [];
  const out = [];
  for (const raw of splitShadows(value)) {
    const l = parseShadowLayer(raw);
    if (!l || l.inset) return null;
    out.push({ color: l.color, x: l.x, y: l.y, blur: l.blur });
  }
  return out;
}

/** Re-creates every element's text-shadow as copies of its content. Returns how many elements were converted. */
export function applyTextShadowCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return 0;
  const all = [root, ...root.querySelectorAll('*')];
  for (const el of all) { // 1. give back what an earlier pass changed
    if (!el.hasAttribute || !el.hasAttribute(TS_MARK)) continue;
    for (const c of [...el.children]) if (c.hasAttribute('data-hf-ts-copy') || c.hasAttribute(GROUP_MARK)) c.remove();
    const o = JSON.parse(el.getAttribute(TS_MARK));
    if (el.style.textShadow === 'none') el.style.textShadow = o.shadow;
    if (o.position !== null && el.style.position === 'relative') el.style.position = o.position;
    el.removeAttribute(TS_MARK);
  }
  let n = 0;
  for (const el of all) {
    if (el.closest('svg') || el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || !el.firstChild) continue;
    const cs = getComputedStyle(el);
    if (!cs.textShadow || cs.textShadow === 'none' || cs.display === 'inline' || cs.display === 'none' || cs.display === 'contents') continue;
    if (el.parentElement && getComputedStyle(el.parentElement).textShadow === cs.textShadow) continue; // only the element that starts the inheritance
    const layers = parseTextShadows(cs.textShadow);
    if (!layers || !layers.length || layers.length > 4) continue;
    if (!(el.offsetWidth > 0 && el.offsetHeight > 0)) continue;
    if ([...el.querySelectorAll('*')].some((d) => getComputedStyle(d).textShadow !== cs.textShadow)) continue; // a descendant with its own shadow
    if (!/^(none|blur\([^)]*\))$/.test(cs.filter.trim())) continue;
    const priorShadow = el.style.textShadow, priorPosition = el.style.position;
    el.setAttribute(TS_MARK, JSON.stringify({ shadow: priorShadow, position: cs.position === 'static' ? priorPosition : null }));
    if (cs.position === 'static') el.style.position = 'relative';
    const filterSigma = /^blur\(/.test(cs.filter) ? parseFloat(cs.filter.slice(5)) || 0 : 0;
    void filterSigma; // the copy lives inside the element, so the element's own blur applies to it as well
    const first = el.firstChild;
    for (let i = layers.length - 1; i >= 0; i--) { // the first layer is painted on top: the last one goes first (lowest)
      const l = layers[i];
      const c = doc.createElement('div'); c.setAttribute('data-hf-ts-copy', ''); c.setAttribute('aria-hidden', 'true'); c.innerHTML = el.innerHTML;
      for (const d of c.querySelectorAll('[data-hf-ts-copy],[data-hf-ts-group]')) d.remove();
      Object.assign(c.style, {
        position: 'absolute', left: '0px', top: '0px', right: '0px', bottom: '0px', margin: '0', pointerEvents: 'none', boxSizing: cs.boxSizing, textShadow: 'none',
        padding: cs.padding, display: cs.display, color: l.color, transform: `translate(${l.x}px, ${l.y}px)`, opacity: '1', filter: l.blur > 0 ? `blur(${l.blur / 2}px)` : '',
      });
      if (/flex/.test(cs.display)) Object.assign(c.style, { flexDirection: cs.flexDirection, flexWrap: cs.flexWrap, alignItems: cs.alignItems, justifyContent: cs.justifyContent, gap: cs.gap });
      for (const d of c.querySelectorAll('*')) { d.style.color = l.color; d.style.textShadow = 'none'; }
      el.insertBefore(c, first);
    }
    el.style.textShadow = 'none';
    if (parseFloat(cs.opacity) < 1 || cs.filter !== 'none') {
      const m = doc.createElement('i'); m.setAttribute(GROUP_MARK, ''); m.setAttribute('aria-hidden', 'true');
      m.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;mix-blend-mode:multiply;pointer-events:none;display:block;';
      el.insertBefore(m, el.firstChild);
    }
    n++;
  }
  return n;
}

// ---- tiled `background-image: url(data:...)` ---------------------------------------------------------------------------------------------
// The renderer paints <img> elements but NOT `background-image: url(...)` (see setBackgroundImg), so a film-grain / pattern layer made of a tiled data-URI
// (rui:animated-noise-grain: an svg feTurbulence tile, `background-size: 220px`, an animated `background-position`) was missing from the export. The tile is
// decoded once (the first pass holds the frame through `hooks.begin` and re-runs when it is ready), then every pass paints the repeating tile into a
// canvas of the element's size at the current position and shows that as the element's background picture.

const TILE_IMAGES = new Map(); // data URL -> loaded HTMLImageElement | null (failed) | 'loading'

/** The data URL of a single-layer computed `url("data:image/...")` background, else null. */
export function dataUrlOfBackground(value) {
  const m = /^url\(\s*(["'])(data:image\/(?:svg\+xml|png|jpe?g|webp|gif)[\s\S]*)\1\s*\)$/i.exec(String(value || '').trim());
  return m ? m[2] : null;
}

/** Paints url(data:) tiles under `root` as pictures. Returns how many were painted (synchronously) in this pass. */
export function applyUrlBackgroundCompat(root, hooks = {}, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return 0;
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const cs = getComputedStyle(el);
    const url = dataUrlOfBackground(cs.backgroundImage);
    if (!url) continue;
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!(w > 0 && h > 0) || w * h > 4096 * 4096) continue;
    const size = /^([\d.]+)px(?:\s+([\d.]+)px)?$/.exec(cs.backgroundSize.trim());
    if (!size || !/^repeat( repeat)?$/.test(cs.backgroundRepeat.trim())) continue; // only a px-sized, fully repeating tile
    const tw = parseFloat(size[1]), th = parseFloat(size[2] ?? size[1]);
    if (!(tw >= 2 && th >= 2)) continue;
    const have = TILE_IMAGES.get(url);
    if (have === undefined) {
      TILE_IMAGES.set(url, 'loading');
      const handle = hooks.begin ? hooks.begin() : null;
      const img = new Image();
      img.onload = () => { TILE_IMAGES.set(url, img); hooks.rerun?.(); if (handle !== null) hooks.end?.(handle); };
      img.onerror = () => { TILE_IMAGES.set(url, null); if (handle !== null) hooks.end?.(handle); };
      img.src = url;
      continue;
    }
    if (!have || have === 'loading') continue;
    const [px, py] = cs.backgroundPosition.split(' ').map((t, i) => (t.endsWith('%') ? (parseFloat(t) / 100) * ((i ? h : w) - (i ? th : tw)) : parseFloat(t) || 0));
    const S = Math.min(1, 1280 / w);
    const key = `${url.length}:${url.slice(-40)}|${w}x${h}|${tw}x${th}|${px.toFixed(1)},${py.toFixed(1)}`;
    const prev = [...el.children].find((c) => c.hasAttribute('data-hf-bg'));
    if (prev && prev.dataset.key === key) { el.style.backgroundImage = 'none'; continue; }
    const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(w * S)); c.height = Math.max(1, Math.round(h * S));
    const g = c.getContext('2d'); if (!g) continue;
    g.scale(S, S);
    const x0 = ((px % tw) + tw) % tw - tw, y0 = ((py % th) + th) % th - th;
    if (Math.ceil((w - x0) / tw) * Math.ceil((h - y0) / th) > 20000) continue;
    for (let y = y0; y < h; y += th) for (let x = x0; x < w; x += tw) g.drawImage(have, x, y, tw, th);
    setBackgroundImg(el, c.toDataURL('image/png'), key, hooks, doc);
    n++;
  }
  return n;
}

// ---- overflow: hidden on a box with no area --------------------------------------------------------------------------------------------
// A reveal written as `width: <animated px>; overflow: hidden` holds everything back while the width is 0. The renderer does not clip to an EMPTY box (it
// draws the whole content: mg:6fba5c4c, the second area of the chart was fully visible before its reveal started), so such a box is switched off while it
// has no area (display none) and given back as soon as it has one. Re-runnable: a hidden box is restored before every pass.

/** Hides clipping boxes with a zero width or height. Returns how many are hidden now. */
export function applyZeroClipCompat(root) {
  let n = 0;
  const all = [root, ...root.querySelectorAll('*')];
  for (const el of all) if (el.hasAttribute && el.hasAttribute('data-hf-zero-clip')) { if (el.style.display === 'none') el.style.display = ''; el.removeAttribute('data-hf-zero-clip'); }
  for (const el of all) {
    if (el === root || !el.style || el.tagName === 'svg' || el.closest('svg')) continue;
    if (el.offsetWidth !== 0 && el.offsetHeight !== 0) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.position === 'fixed' || !((cs.overflowX && cs.overflowX !== 'visible') || (cs.overflow && cs.overflow !== 'visible'))) continue;
    if (!el.firstChild) continue;
    if (cs.position === 'static' && [...el.querySelectorAll('*')].some((d) => getComputedStyle(d).position === 'absolute' && !el.contains(d.offsetParent))) continue; // an absolute descendant that belongs to an outer box is not clipped here
    el.setAttribute('data-hf-zero-clip', ''); el.style.display = 'none'; n++;
  }
  return n;
}

// ---- a swarm of small solid boxes (paper fibres, specks, grain) ---------------------------------------------------------------------------
// The renderer pays about 4 ms per element and frame (it resets and restores the transform of every ancestor around each element it draws): a
// "paper texture" built from 1050 little rotated, translucent divs (mg:2063446e "Paper Chapter Title", mg:5293af51 "Typewriter Chapter Title") took
// 469 s and 547 s for 3 s of video (6 frames: 27 s; the same frames without the 1050 divs: 2 s). When a parent has at least SWARM_MIN direct children
// that are plain absolutely positioned boxes (solid colour, no content, border, shadow or z-index), they are drawn ONCE into one canvas image
// that replaces them (they get display none; the image sits where the first of them was). The picture is redrawn only when one of them changes.

const SWARM_MIN = 150;
const swarmSig = (kids) => { let h = 0; for (const k of kids) { const t = k.getAttribute('style') || ''; for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0; } return `${kids.length}:${h}`; };

/** Replaces large swarms of simple boxes by one picture. Returns how many boxes are now drawn through a picture. */
export function applySwarmCompat(root, doc = typeof document !== 'undefined' ? document : null, hooks = {}) {
  if (!doc) return 0;
  let n = 0;
  for (const parent of [root, ...root.querySelectorAll('*')]) {
    if (parent.children.length < SWARM_MIN || parent.tagName === 'svg') continue;
    const ps = getComputedStyle(parent);
    if (ps.position === 'static' || !(parent.offsetWidth > 0 && parent.offsetHeight > 0)) continue;
    const prev = parent.querySelector(':scope > img[data-hf-swarm]');
    const cand = [...parent.children].filter((k) => k !== prev && (k.hasAttribute('data-hf-swarm-kid') || (k.tagName === 'DIV' && k.childNodes.length === 0 && k.style.position === 'absolute' && k.style.display === '')));
    if (cand.length < SWARM_MIN) continue;
    for (const k of cand) { if (k.hasAttribute('data-hf-swarm-kid')) k.style.display = ''; }
    const isPlain = (k) => { const cs = getComputedStyle(k); return cs.zIndex === 'auto' && cs.boxShadow === 'none' && cs.backgroundImage === 'none' && cs.filter === 'none' && cs.borderTopWidth === '0px' && cs.mixBlendMode === 'normal' && cs.maskImage === 'none'; };
    const kids = cand.filter(isPlain);
    for (const k of cand) if (!kids.includes(k)) k.removeAttribute('data-hf-swarm-kid');
    // the picture takes the place of the first box: nothing that stays visible may sit between the first and the last of them
    const order = [...parent.children]; const i0 = order.indexOf(kids[0]), i1 = order.indexOf(kids[kids.length - 1]);
    const contiguous = kids.length >= SWARM_MIN && order.slice(i0, i1 + 1).every((c) => kids.includes(c) || c === prev);
    if (!contiguous) { for (const k of kids) k.removeAttribute('data-hf-swarm-kid'); prev?.remove(); continue; }
    const sig = swarmSig(kids); // the inline styles as the component wrote them (display is restored above, so it is not part of it)
    const w = parent.offsetWidth, h = parent.offsetHeight;
    const k = parent.getBoundingClientRect().width / w || 1;
    let img = prev;
    if (!img || img.dataset.sig !== sig) {
      const c = doc.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d'); if (!g) continue;
      g.scale(k, k);
      for (const el of kids) {
        const cs = getComputedStyle(el); const bw = el.offsetWidth, bh = el.offsetHeight; if (!bw || !bh) continue;
        const o = cs.transformOrigin.split(' ').map(parseFloat);
        g.save(); g.globalAlpha = parseFloat(cs.opacity); g.translate(el.offsetLeft + (o[0] || 0), el.offsetTop + (o[1] || 0));
        if (cs.transform !== 'none') g.transform(...(() => { const m = new globalThis.DOMMatrix(cs.transform); return [m.a, m.b, m.c, m.d, m.e, m.f]; })());
        g.translate(-(o[0] || 0), -(o[1] || 0)); g.fillStyle = cs.backgroundColor;
        const br = cs.borderTopLeftRadius; const r = br.endsWith('%') ? (parseFloat(br) / 100) * Math.min(bw, bh) : parseFloat(br) || 0;
        g.beginPath(); if (r > 0 && g.roundRect) g.roundRect(0, 0, bw, bh, Math.min(r, bw / 2, bh / 2)); else g.rect(0, 0, bw, bh); g.fill(); g.restore();
      }
      if (!img) { img = doc.createElement('img'); img.setAttribute('data-hf-swarm', ''); img.setAttribute('data-hf-layer', ''); img.alt = ''; img.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;max-width:none'; parent.insertBefore(img, kids[0]); }
      img.style.width = `${w}px`; img.style.height = `${h}px`; img.dataset.sig = sig; img.src = c.toDataURL('image/png');
      if (hooks?.begin && img.decode) { const hd = hooks.begin(); img.decode().catch(() => {}).finally(() => hooks.end?.(hd)); } // hold the frame until the picture is decoded
    }
    for (const el of kids) { el.setAttribute('data-hf-swarm-kid', ''); el.style.display = 'none'; }
    n += kids.length;
  }
  return n;
}

// ---- <foreignObject> inside an inline <svg> ---------------------------------------------------------------------------------------------
// The renderer draws an inline <svg> by serialising it into an image; with a <foreignObject> in it the canvas is TAINTED in the export Chromium
// ("VideoFrames can't be created from tainted sources", mg:c8675840 "Dial Chapter Card": emoji nodes in foreignObjects; removing only the
// foreignObjects made it export). So each foreignObject is taken out of the svg and its HTML content is drawn by an HTML overlay laid over the
// svg (same offset, the viewBox scale applied, opacity kept). Render-only; the preview keeps the real foreignObject. Limits: the overlay is
// painted above ALL the svg's shapes (z order between a foreignObject and a later shape is lost), a `transform` on the foreignObject is ignored.

/** viewBox of an svg as { x, y, w, h } (falls back to its width/height attributes). */
function svgViewBox(svg) {
  const vb = svg.viewBox && svg.viewBox.baseVal;
  if (vb && vb.width > 0 && vb.height > 0) return { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
  const w = parseFloat(svg.getAttribute('width')) || svg.clientWidth || 0;
  const h = parseFloat(svg.getAttribute('height')) || svg.clientHeight || 0;
  return { x: 0, y: 0, w, h };
}

/**
 * Moves the HTML of every <foreignObject> below `root` out of its (top-level) <svg> into an overlay element placed right after the svg.
 * Re-runnable every frame: the geometry and opacity are re-read from the (detached) foreignObject, which the component keeps updating.
 * Returns how many foreignObjects are mirrored.
 */
export function applyForeignObjectCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!root || !doc) return 0;
  let n = 0;
  for (const svg of root.querySelectorAll('svg')) {
    if (svg.parentElement && svg.parentElement.closest('svg')) continue; // only top-level svgs
    const st = svg.__hfFo;
    const fresh = st ? [] : [...svg.querySelectorAll('foreignObject')];
    if (!st && !fresh.length) continue;
    const state = st || (svg.__hfFo = { overlay: doc.createElement('div'), inner: doc.createElement('div'), items: [] });
    if (!st) {
      state.overlay.setAttribute('data-hf-fo', '');
      Object.assign(state.overlay.style, { position: 'absolute', margin: '0', padding: '0', pointerEvents: 'none' });
      Object.assign(state.inner.style, { position: 'absolute', left: '0px', top: '0px', transformOrigin: '0 0' });
      state.overlay.appendChild(state.inner);
    }
    if (!state.overlay.isConnected && svg.parentNode) svg.parentNode.insertBefore(state.overlay, svg.nextSibling);
    for (const fo of svg.querySelectorAll('foreignObject')) {
      const box = doc.createElement('div'); box.style.position = 'absolute'; state.inner.appendChild(box);
      state.items.push({ fo, box });
      fo.parentNode.removeChild(fo); // a foreignObject in the serialised svg taints the canvas: the box takes its place
    }
    const vb = svgViewBox(svg);
    const cw = svg.clientWidth || vb.w, ch = svg.clientHeight || vb.h;
    const cs = getComputedStyle(svg);
    Object.assign(state.overlay.style, { left: `${svg.offsetLeft}px`, top: `${svg.offsetTop}px`, width: `${cw}px`, height: `${ch}px`, overflow: cs.overflow === 'visible' ? 'visible' : 'hidden', zIndex: cs.zIndex === 'auto' ? '' : cs.zIndex });
    Object.assign(state.inner.style, { width: `${vb.w}px`, height: `${vb.h}px`, transform: vb.w && vb.h ? `scale(${cw / vb.w}, ${ch / vb.h})` : 'none' });
    for (const { fo, box } of state.items) {
      while (fo.firstChild) box.appendChild(fo.firstChild); // content a component (re)inserts into the detached foreignObject
      const num = (a) => parseFloat(fo.getAttribute(a)) || 0;
      const op = fo.getAttribute('opacity') ?? fo.style.opacity;
      Object.assign(box.style, { left: `${num('x') - vb.x}px`, top: `${num('y') - vb.y}px`, width: `${num('width')}px`, height: `${num('height')}px`, opacity: op === null || op === '' ? '' : String(op) });
      n++;
    }
  }
  return n;
}

// ---- visibility: hidden ----------------------------------------------------------------------------------------------------------------
// The renderer paints `visibility: hidden` elements (typewriter text that reserves its final width, hidden measuring copies...). An element
// that is hidden but whose parent is not is made fully transparent instead (opacity keeps the layout, like visibility does).
//
// Slice final5: the first version ALSO wrote `visibility: visible` and, when run again, wrote the old inline `visibility` value back. A React
// component that flips `visibility` per frame (mg:17a91a44 "Type emphasis animation": each word is `visible` from its frame on) never writes an
// unchanged prop again, so the stale `hidden` that the compat restored stayed on the DOM for good: after the first frame every word was hidden
// and the export was blank. Now only `opacity` is touched (never `visibility`), and the old opacity is only put back while the element still
// carries our own `0` (if the component wrote a new opacity in the meantime it is kept).

/**
 * Makes every `visibility: hidden` subtree root below `root` transparent. Re-runnable: an element changed earlier is first given its own inline
 * opacity back, then judged again, so it is only kept transparent while it would still be hidden. Returns how many elements are transparent now.
 */
export function applyVisibilityCompat(root) {
  const els = [...root.querySelectorAll('*')];
  for (const el of els) {
    if (!el.hasAttribute('data-hf-vis')) continue;
    const o = el.getAttribute('data-hf-vis');
    if (el.style.opacity === '0') el.style.opacity = o; // still ours: give the component's own value back
    el.removeAttribute('data-hf-vis');
  }
  let n = 0;
  for (const el of els) {
    // Its own choice: an inline `visibility: hidden`, or a computed `hidden` that the parent does not already have (a hidden ancestor, perhaps
    // outside `root`, makes everything below compute to hidden without anyone asking for it).
    const own = el.style.visibility === 'hidden' || (getComputedStyle(el).visibility === 'hidden' && el.parentElement && getComputedStyle(el.parentElement).visibility !== 'hidden');
    if (!own) continue;
    const parent = el.parentElement;
    if (parent && parent.hasAttribute('data-hf-vis')) continue; // inside one we already made transparent
    el.setAttribute('data-hf-vis', el.style.opacity); el.style.opacity = '0'; n++;
  }
  return n;
}

// ---- url() backgrounds (slice final8) ---------------------------------------------------------------------------------------------------
// The renderer paints no `background-image: url(...)` (probe `direct`: a data: PNG as a 640x360 background gave a blank box; code-slice-hero draws its whole
// hero from one such PNG in a CSS variable). The element's url layers are composed (size, position, repeat) on a canvas of its padding box and shown
// through the same prepended <img> the gradient bake uses. Mixed url + gradient lists are left alone. Runs once per element and value.

/** True when applyUrlBackgroundCompat (slice final7) paints this element: one data: image, px-sized, fully repeating. */
const isRepeatingPxTile = (cs) => !!dataUrlOfBackground(cs.backgroundImage) && /^([\d.]+)px(?:\s+([\d.]+)px)?$/.test(cs.backgroundSize.trim()) && /^repeat( repeat)?$/.test(cs.backgroundRepeat.trim());
const bgLen = (tok, ref) => { const m = /^(-?[\d.]+)(px|%)$/.exec(String(tok || '').trim()); return m ? (m[2] === '%' ? (parseFloat(m[1]) / 100) * ref : parseFloat(m[1])) : null; };
const loadBgImage = (url, doc) => new Promise((resolve) => {
  const im = doc.createElement('img'); im.crossOrigin = 'anonymous';
  im.onload = () => resolve(im); im.onerror = () => resolve(null); im.src = url;
});
export function applyUrlLayerBackgroundCompat(root, hooks = {}, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return 0;
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.namespaceURI === 'http://www.w3.org/2000/svg' || el.hasAttribute?.('data-hf-layer')) continue;
    const cs = getComputedStyle(el), bi = cs.backgroundImage;
    if (!bi || !bi.includes('url(')) continue;
    const layers = splitTop(bi).filter((x) => x !== 'none');
    if (!layers.length || !layers.every((l) => /^url\(/i.test(l))) continue;
    if (isRepeatingPxTile(cs)) continue; // a px-sized, fully repeating single data tile belongs to applyUrlBackgroundCompat (slice final7)
    const w = el.clientWidth, h = el.clientHeight;
    if (!(w > 0 && h > 0) || w * h > 4096 * 4096) continue;
    const all = splitTop(bi);
    const sizes = splitTop(cs.backgroundSize), poss = splitTop(cs.backgroundPosition), reps = splitTop(cs.backgroundRepeat);
    const key = `${bi.length}:${bi.slice(0, 80)}:${bi.slice(-40)}|${cs.backgroundSize}|${cs.backgroundPosition}|${cs.backgroundRepeat}|${w}x${h}`;
    if (el.dataset.hfUrlBg === key) { el.style.backgroundImage = 'none'; continue; }
    const specs = all.map((l, i) => (l === 'none' ? null : { url: /^url\(\s*(['"]?)(.*)\1\s*\)$/is.exec(l)?.[2], size: sizes[i % sizes.length], pos: poss[i % poss.length], rep: reps[i % reps.length] })).filter(Boolean);
    if (specs.some((x) => !x.url)) continue;
    el.dataset.hfUrlBg = key;
    let img = [...el.children].find((c) => c.hasAttribute('data-hf-urlbg'));
    if (!img) {
      img = doc.createElement('img'); img.setAttribute('data-hf-urlbg', ''); img.setAttribute('data-hf-layer', ''); img.alt = '';
      img.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;max-width:none;pointer-events:none;border-radius:inherit';
      el.prepend(img);
    }
    if (cs.position === 'static') el.style.position = 'relative';
    const handle = hooks?.begin ? hooks.begin() : null;
    const keep = bi;
    el.style.backgroundImage = 'none';
    Promise.all(specs.map((x) => loadBgImage(x.url, doc))).then((ims) => {
      try {
        const c = doc.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (!g) throw new Error('no 2d context');
        for (let i = specs.length - 1; i >= 0; i--) { // CSS order: first layer on top
          const im = ims[i]; if (!im) continue;
          const nw = im.naturalWidth || 1, nh = im.naturalHeight || 1, sp = specs[i];
          let dw = nw, dh = nh;
          if (/^cover$/i.test(sp.size)) { const k = Math.max(w / nw, h / nh); dw = nw * k; dh = nh * k; }
          else if (/^contain$/i.test(sp.size)) { const k = Math.min(w / nw, h / nh); dw = nw * k; dh = nh * k; }
          else { const t = sp.size.trim().split(/\s+/); const a = t[0] === 'auto' ? null : bgLen(t[0], w), b = (t[1] ?? 'auto') === 'auto' ? null : bgLen(t[1], h);
            if (a !== null && b !== null) { dw = a; dh = b; } else if (a !== null) { dw = a; dh = (nh * a) / nw; } else if (b !== null) { dh = b; dw = (nw * b) / nh; } }
          const pt = sp.pos.trim().split(/\s+/);
          const px = (tok, room) => { const m = /^(-?[\d.]+)%$/.exec(tok); return m ? (parseFloat(m[1]) / 100) * room : (bgLen(tok, room) ?? 0); };
          const ox = px(pt[0] ?? '0%', w - dw), oy = px(pt[1] ?? '50%', h - dh);
          const rx = /^(repeat|repeat-x)|^repeat\s/.test(sp.rep) || sp.rep === 'repeat', ry = /^repeat$|repeat-y|^repeat\s+repeat/.test(sp.rep);
          const x0 = rx ? ox - Math.ceil(ox / dw) * dw : ox, y0 = ry ? oy - Math.ceil(oy / dh) * dh : oy;
          if (dw <= 0 || dh <= 0 || (rx && w / dw > 600) || (ry && h / dh > 600)) continue;
          for (let y = y0; y < (ry ? h : y0 + 1); y += dh) for (let x = x0; x < (rx ? w : x0 + 1); x += dw) g.drawImage(im, x, y, dw, dh);
        }
        img.src = c.toDataURL('image/png');
        n++;
      } catch { el.style.backgroundImage = keep; delete el.dataset.hfUrlBg; img.remove(); } // tainted canvas or similar: put the original back
    }).finally(() => { if (hooks?.end && handle !== null) hooks.end(handle); });
  }
  return n;
}

// ---- 3D scenes: `perspective` on a parent (slice final8) -----------------------------------------------------------------------------
// The renderer ignores the `perspective` PROPERTY and `transform-style: preserve-3d` (BROWSER_RENDERER_COMPAT: `t3d-persp-prop`), but it does draw `perspective(P)` +
// `matrix3d(<affine 3D>)` written on the element itself, with the vanishing point at the element's transform-origin (probes v4/v5: 85 px of 230k
// differ from the browser). For every element of a preserve-3d chain under a perspective container the browser's final matrix is computed
// (each ancestor's transform around its own origin, plus the layout offsets) and written as ONE transform on the element, with the origin placed
// on the container's vanishing point; the ancestors' own transforms are cleared. camera-dolly-zoom (translateZ layers, focal length solved per frame):
// 55 % of the animation area differed, because the export drew every layer flat at depth 0.
// Per frame, re-runnable: the author's inline transform / origin is kept in data-hf3d-* and put back before every measurement.

function restore3d(el) {
  if (el.dataset.hf3dOut === undefined) return;
  if (el.style.transform === el.dataset.hf3dOut) el.style.transform = el.dataset.hf3dT ?? '';
  if (el.style.transformOrigin === el.dataset.hf3dOrOut) el.style.transformOrigin = el.dataset.hf3dO ?? '';
}
export function applyPerspectiveCompat(root) {
  if (typeof globalThis.DOMMatrix === 'undefined') return 0;
  const DOMMatrix = globalThis.DOMMatrix;
  const all = [root, ...root.querySelectorAll('*')];
  const containers = all.filter((el) => { const p = getComputedStyle(el).perspective; return p && p !== 'none' && parseFloat(p) > 0; });
  if (!containers.length) { for (const el of all) restore3d(el); return 0; }
  for (const el of all) restore3d(el); // put the author's transforms back so every measurement below is the browser's own
  let written = 0;
  for (const C of containers) {
    const ccs = getComputedStyle(C);
    const P = parseFloat(ccs.perspective);
    const po = ccs.perspectiveOrigin.split(/\s+/).map(parseFloat);
    const v = { x: Number.isFinite(po[0]) ? po[0] : C.clientWidth / 2, y: Number.isFinite(po[1]) ? po[1] : C.clientHeight / 2 };
    const items = []; // { el, A (C-space matrix), L (layout position in C), wrapper }
    const hasT = (cs) => cs.transform && cs.transform !== 'none';
    const xformedBelow = (E) => [...E.children].some((c) => { const cs = getComputedStyle(c); return hasT(cs) || (cs.transformStyle === 'preserve-3d' && xformedBelow(c)); });
    // The children of the container (and of a "wrapper": a preserve-3d node whose descendants carry the transforms) take part; every other element rides its parent's plane.
    const walk = (X, AX, LX) => {
      for (const E of X.children) {
        const cs = getComputedStyle(E);
        if (cs.display === 'none' || E.namespaceURI === 'http://www.w3.org/2000/svg' || E.offsetParent !== X) continue;
        const off = { x: E.offsetLeft, y: E.offsetTop };
        const M = hasT(cs) ? new DOMMatrix(cs.transform) : new DOMMatrix();
        const og = cs.transformOrigin.split(/\s+/).map(parseFloat);
        const o = { x: og[0] || 0, y: og[1] || 0, z: og[2] || 0 };
        const A = AX.multiply(new DOMMatrix().translate(off.x, off.y)).multiply(new DOMMatrix().translate(o.x, o.y, o.z)).multiply(M).multiply(new DOMMatrix().translate(-o.x, -o.y, -o.z));
        const L = { x: LX.x + off.x, y: LX.y + off.y };
        const wrapper = cs.transformStyle === 'preserve-3d' && xformedBelow(E);
        items.push({ el: E, A, L, wrapper });
        if (wrapper) walk(E, A, L);
      }
    };
    walk(C, new DOMMatrix(), { x: 0, y: 0 });
    const is2d = (m) => !m.m13 && !m.m23 && !m.m31 && !m.m32 && !m.m43 && !m.m14 && !m.m24 && !m.m34 && m.m33 === 1;
    if (!items.some((it) => !is2d(it.A))) continue; // a flat scene: the renderer already draws it right
    for (const it of items) {
      const E = it.el;
      E.dataset.hf3dT = E.style.transform; E.dataset.hf3dO = E.style.transformOrigin; // restore3d already put the author's value back (or the block's script rewrote it)
      let out, origin = `${v.x - it.L.x}px ${v.y - it.L.y}px`;
      if (it.wrapper) { out = 'none'; origin = E.style.transformOrigin; } // an empty rig node: its own transform is already inside its children's
      else {
        const o = { x: v.x - it.L.x, y: v.y - it.L.y };
        const N = new DOMMatrix().translate(-v.x, -v.y).multiply(it.A).translate(o.x, o.y);
        out = `perspective(${P}px) matrix3d(${Array.from(N.toFloat64Array()).map((x) => +x.toPrecision(9)).join(',')})`;
      }
      E.style.transform = out; E.style.transformOrigin = origin;
      E.dataset.hf3dOut = E.style.transform; E.dataset.hf3dOrOut = E.style.transformOrigin;
      written++;
    }
  }
  return written;
}

// ---- svg <text> in a CSS @font-face font (slice final8) ----------------------------------------------------------------------------------
// The renderer serialises every inline <svg> alone into an image, and an image has no access to the page's fonts: `<text>` in a block's own @font-face font
// (hw-path-text, Caveat) fell back to serif. The @font-face rules whose src is already a data: URL (BlockClip inlines the block's own font files) are copied into a
// <style> inside the svg, where the image can use them. Re-runnable (one style per svg, replaced when the rules change).
export function applySvgFontCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return 0;
  let n = 0, faces = null;
  const allFaces = () => {
    if (faces) return faces;
    faces = [];
    for (const sh of doc.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; } for (const r of rules) if (r.constructor?.name === 'CSSFontFaceRule' || r.type === 5) { const src = r.style.getPropertyValue('src'); if (/url\(\s*["']?data:/i.test(src)) faces.push({ family: r.style.getPropertyValue('font-family').replace(/^["']|["']$/g, '').trim(), css: r.cssText }); } }
    return faces;
  };
  for (const svg of root.querySelectorAll('svg')) {
    if (svg.parentElement && svg.parentElement.closest('svg')) continue;
    const texts = svg.querySelectorAll('text');
    if (!texts.length) continue;
    const fams = new Set();
    for (const t of texts) for (const f of getComputedStyle(t).fontFamily.split(',')) fams.add(f.trim().replace(/^["']|["']$/g, ''));
    const css = allFaces().filter((f) => fams.has(f.family)).map((f) => f.css).join('\n');
    if (!css) continue;
    let st = svg.querySelector(':scope > style[data-hf-svgfont]');
    if (st && st.textContent === css) continue;
    if (!st) { st = doc.createElementNS('http://www.w3.org/2000/svg', 'style'); st.setAttribute('data-hf-svgfont', ''); svg.prepend(st); }
    st.textContent = css; n++;
  }
  return n;
}

// ---- translucent text with a text-shadow (slice final8) -------------------------------------------------------------------------------------
// The renderer draws a glyph run TWICE when it has a text-shadow (once with the shadow, once plain; proven in slice final5 on shatter-reveal). Opaque text only gets
// heavier edges, but a translucent colour compounds: `rgba(244,242,236,.32)` came out as alpha .54 (hw-title: the "faint" words were 1.5x too bright, measured
// max channel 147 against 96 in the preview). The colour's alpha is lowered to 1 - sqrt(1 - a) so that the two draws add up to the authored alpha.
// Per frame, re-runnable: the author's inline colour is kept in data-hf-tsa and restored before every pass (a script that sets the colour again simply wins).
export function applyTextShadowAlphaCompat(root) {
  let n = 0;
  const all = [root, ...root.querySelectorAll('*')];
  for (const el of all) { // put the author's colour back first
    if (el.dataset?.hfTsaOut === undefined) continue;
    if (el.style.color === el.dataset.hfTsaOut) el.style.color = el.dataset.hfTsa ?? '';
    delete el.dataset.hfTsaOut;
  }
  for (const el of all) {
    if (el.namespaceURI === 'http://www.w3.org/2000/svg') continue;
    if (![...el.childNodes].some((c) => c.nodeType === 3 && c.nodeValue.trim())) continue;
    const cs = getComputedStyle(el);
    if (!cs.textShadow || cs.textShadow === 'none') continue;
    const m = RGBA.exec(rgbaColorFunctions(cs.color));
    if (!m) continue;
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    if (!(a > 0.01 && a < 0.99)) continue;
    const a2 = +(1 - Math.sqrt(1 - a)).toFixed(4);
    el.dataset.hfTsa = el.style.color;
    el.style.color = `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${a2})`;
    el.dataset.hfTsaOut = el.style.color;
    n++;
  }
  return n;
}


// ---- clip-path: url(#id) (slice final12) ------------------------------------------------------------------------------------------------
// The renderer ignores `clip-path: url(#clip)` (an SVG <clipPath> in the same document), so the arriving scene of rui:transition-morph-shape was drawn whole
// (the lens-shaped reveal missing: 35 % of the drawn area differed). A clipPath of userSpaceOnUse made of path / rect / circle / ellipse / polygon children
// (each with an optional transform) is drawn into a canvas the size of the element and used as a raster mask; the clip-path itself is left alone.

/** An SVG `transform` attribute (translate / scale / rotate / matrix lists, space or comma separated) as a DOMMatrix, or null when it is not understood. */
export function svgTransformMatrix(text, DM = globalThis.DOMMatrix) {
  if (!DM) return null;
  const m = new DM();
  if (!text || !text.trim()) return m;
  const re = /(translate|scale|rotate|matrix|skewX|skewY)\s*\(([^)]*)\)/gi;
  let rest = text, hit;
  while ((hit = re.exec(text))) {
    const a = hit[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
    if (a.some((x) => !Number.isFinite(x))) return null;
    const f = hit[1].toLowerCase();
    if (f === 'translate') m.translateSelf(a[0] ?? 0, a[1] ?? 0);
    else if (f === 'scale') m.scaleSelf(a[0] ?? 1, a[1] ?? a[0] ?? 1);
    else if (f === 'rotate') { if (a.length >= 3) m.translateSelf(a[1], a[2]); m.rotateSelf(a[0] ?? 0); if (a.length >= 3) m.translateSelf(-a[1], -a[2]); }
    else if (f === 'matrix' && a.length === 6) m.multiplySelf(new DM(a));
    else if (f === 'skewx') m.skewXSelf(a[0] ?? 0);
    else if (f === 'skewy') m.skewYSelf(a[0] ?? 0);
    else return null;
    rest = rest.replace(hit[0], '');
  }
  return rest.trim() ? null : m;
}

/** The clipPath element a computed `url("#id")` clip-path points at, or null. */
export function clipPathTarget(el, value) {
  const m = /^url\(\s*["']?#([^"')]+)["']?\s*\)$/i.exec(String(value || '').trim());
  if (!m) return null;
  const scope = el.getRootNode && el.getRootNode().getElementById ? el.getRootNode() : el.ownerDocument;
  const cp = scope && scope.getElementById ? scope.getElementById(m[1]) : null;
  return cp && cp.localName === 'clipPath' ? cp : null;
}

export function applyClipPathUrlCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  const P2D = globalThis.Path2D;
  if (!doc || typeof P2D === 'undefined') return 0;
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.namespaceURI === 'http://www.w3.org/2000/svg') continue;
    const cs = getComputedStyle(el);
    if (el.hasAttribute('data-hf-cpmask') && !(cs.clipPath || '').startsWith('url(')) { // the author removed the clip-path: give the mask back too
      for (const k of ['maskImage', 'webkitMaskImage', 'maskSize', 'webkitMaskSize', 'maskRepeat', 'webkitMaskRepeat', 'maskPosition', 'webkitMaskPosition']) el.style[k] = '';
      el.removeAttribute('data-hf-cpmask'); continue;
    }
    if (!cs.clipPath || !cs.clipPath.startsWith('url(')) continue;
    const cp = clipPathTarget(el, cs.clipPath);
    if (!cp || (cp.getAttribute('clipPathUnits') || 'userSpaceOnUse') !== 'userSpaceOnUse') continue;
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!(w > 0 && h > 0)) continue;
    const S = Math.min(1, 960 / w);
    const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(w * S)); c.height = Math.max(1, Math.round(h * S));
    const g = c.getContext('2d'); if (!g) continue;
    g.scale(S, S);
    let ok = true, drawn = 0;
    for (const sh of cp.children) {
      const tf = svgTransformMatrix(sh.getAttribute('transform'));
      const ln = sh.localName;
      let path = null;
      const num = (k, d = 0) => parseFloat(sh.getAttribute(k) ?? d) || 0;
      if (ln === 'path') path = new P2D(sh.getAttribute('d') || '');
      else if (ln === 'rect') { path = new P2D(); path.rect(num('x'), num('y'), num('width'), num('height')); }
      else if (ln === 'circle') { path = new P2D(); path.arc(num('cx'), num('cy'), num('r'), 0, Math.PI * 2); }
      else if (ln === 'ellipse') { path = new P2D(); path.ellipse(num('cx'), num('cy'), num('rx'), num('ry'), 0, 0, Math.PI * 2); }
      else if (ln === 'polygon') { const pts = (sh.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number); path = new P2D(); for (let i = 0; i + 1 < pts.length; i += 2) (i ? path.lineTo(pts[i], pts[i + 1]) : path.moveTo(pts[i], pts[i + 1])); path.closePath(); }
      else { ok = false; break; }
      if (!tf) { ok = false; break; }
      g.save(); g.transform(tf.a, tf.b, tf.c, tf.d, tf.e, tf.f); g.fillStyle = '#000'; g.fill(path, sh.getAttribute('clip-rule') === 'evenodd' ? 'evenodd' : 'nonzero'); g.restore(); drawn++;
    }
    if (!ok || !drawn) continue;
    setMask(el, c.toDataURL('image/png')); el.setAttribute('data-hf-cpmask', ''); n++;
  }
  return n;
}

// ---- font-variant-numeric: tabular-nums (slice final12) ---------------------------------------------------------------------------------
// The renderer lays glyphs out at the browser's tabular cell positions but draws the font's DEFAULT digit shapes (a "1" without its foot, flush left in a wide
// cell), so rui:counter / donut-chart / gauge-dial differed from the preview in every digit. Each digit of a tabular text node is wrapped in an inline-block
// cell of the width the browser measured (feature on), the digit centred in it, and the feature is switched off for the render copy. Re-runnable: the author's
// inline values and the original text node are kept and put back before every pass. If React rewrote the node meanwhile (the wrapper is gone) nothing is restored.
const TN_EL = 'data-hf-tn-el', TN_WRAP = 'data-hf-tn';

/** Digit cell widths for a string: [{ i, width }] for every 0-9 character, from per-char rect widths (already in css px). */
export function tabularCells(text, widths) {
  const out = [];
  for (let i = 0; i < text.length; i++) if (/[0-9]/.test(text[i]) && Number.isFinite(widths[i]) && widths[i] > 0) out.push({ i, width: widths[i] });
  return out;
}

export function applyTabularNumsCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || typeof doc.createRange !== 'function') return 0;
  for (const w of [...root.querySelectorAll(`[${TN_WRAP}]`)]) { // 1. give back what an earlier pass changed
    if (w.__hfTn && w.parentNode) w.parentNode.insertBefore(w.__hfTn, w);
    w.remove();
  }
  for (const el of [root, ...root.querySelectorAll(`[${TN_EL}]`)]) {
    if (!el.hasAttribute || !el.hasAttribute(TN_EL)) continue;
    const o = JSON.parse(el.getAttribute(TN_EL)); el.style.fontVariantNumeric = o.v; el.style.fontFeatureSettings = o.f; el.removeAttribute(TN_EL);
  }
  const jobs = [];
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.namespaceURI === 'http://www.w3.org/2000/svg' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
    const cs = getComputedStyle(el);
    if (!/tabular-nums/.test(cs.fontVariantNumeric || '') && !/["']tnum["']/.test(cs.fontFeatureSettings || '')) continue;
    const r0 = el.getBoundingClientRect(), scale = el.offsetWidth > 0 && r0.width > 0 ? r0.width / el.offsetWidth : 1;
    const texts = [...el.childNodes].filter((n) => n.nodeType === 3 && /[0-9]/.test(n.nodeValue));
    if (!texts.length) continue;
    const per = texts.map((T) => {
      const s = T.nodeValue, widths = [], rg = doc.createRange();
      for (let i = 0; i < s.length; i++) { rg.setStart(T, i); rg.setEnd(T, i + 1); widths.push(rg.getBoundingClientRect().width / (scale || 1)); }
      return { T, s, cells: tabularCells(s, widths), widths };
    });
    jobs.push({ el, per, cs: { v: el.style.fontVariantNumeric, f: el.style.fontFeatureSettings } });
  }
  let n = 0;
  for (const { el, per, cs } of jobs) { // 2. mutate after every measurement was taken
    el.setAttribute(TN_EL, JSON.stringify(cs));
    el.style.fontVariantNumeric = 'normal'; el.style.fontFeatureSettings = 'normal';
    for (const { T, s, cells, widths } of per) {
      if (!cells.length) continue;
      const wrap = doc.createElement('span'); wrap.setAttribute(TN_WRAP, ''); wrap.__hfTn = T;
      const cellAt = new Map(cells.map((c) => [c.i, c.width]));
      let run = '';
      const flush = () => { if (run) { wrap.appendChild(doc.createTextNode(run)); run = ''; } };
      for (let i = 0; i < s.length; i++) {
        if (!cellAt.has(i)) { run += s[i]; continue; }
        flush();
        const c = doc.createElement('span');
        c.textContent = s[i];
        c.style.cssText = `display:inline-block;width:${cellAt.get(i).toFixed(3)}px;text-align:center;letter-spacing:0;white-space:pre;`;
        wrap.appendChild(c);
      }
      flush();
      el.insertBefore(wrap, T); el.removeChild(T);
      void widths; n++;
    }
  }
  return n;
}
