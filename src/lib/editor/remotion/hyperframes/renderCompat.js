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
  g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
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
    } else if (v.startsWith('linear-gradient(') && splitTop(v).length === 1) {
      // The renderer draws a hard-stop linear mask as one smooth ramp (a solid band becomes a gradient): bake it 1:1.
      const p = parseLinearLayer(v, w, h);
      if (p && p.stops.some((s, i) => i > 0 && Math.abs(s.pos - p.stops[i - 1].pos) < 0.5)) {
        const c = bakeGradientLayers([v], w, h, doc);
        if (c) { setMask(el, c.toDataURL('image/png')); n++; }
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
  el.style.backgroundImage = 'none';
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
    const info = kids.map((k) => { if (k.hasAttribute('data-hf-bg')) return { bucket: -1, z: -1e9 }; const cs = getComputedStyle(k); return paintBucket(cs.position, cs.zIndex); }); // our own background <img> stays behind the content
    if (!info.some((i) => i !== null)) continue;
    const front = [], flow = [], mid = [], top = [];
    kids.forEach((k, i) => {
      const b = info[i];
      if (b === null) flow.push(k); else if (b.bucket < 0) front.push([k, b.z, i]); else if (b.bucket === 0) mid.push(k); else top.push([k, b.z, i]);
    });
    front.sort((a, b) => a[1] - b[1] || a[2] - b[2]); top.sort((a, b) => a[1] - b[1] || a[2] - b[2]);
    const want = [...front.map((x) => x[0]), ...flow, ...mid, ...top.map((x) => x[0])];
    if (want.every((k, i) => k === kids[i])) continue;
    // Re-append in the wanted order after the last non-moving node (style / script children stay where they are).
    for (const k of want) { parent.appendChild(k); }
    moved += want.filter((k, i) => k !== kids[i]).length;
  }
  return moved;
}

/** Everything the web renderer needs re-expressed before a frame is drawn (rendering only): stripes, paint order, masks. */
export function applyRenderCompat(root, hooks = {}, doc = typeof document !== 'undefined' ? document : null) {
  return applyBackgroundCompat(root, hooks, doc) + applyGradientCompat(root, hooks, doc) + applyPaintOrderCompat(root) + applyMaskCompat(root, hooks, doc) + applyPremultipliedGradients(root) + applySvgDefsCompat(root, doc) + applySvgBoxCompat(root);
}

// ---- stacked / radial / linear gradient backgrounds -----------------------------------------------------------------------------------
// The renderer draws one centred radial gradient, but an `at X Y` position or a % size renders blank, and an element with several stacked
// gradient layers loses all of them. An element whose whole background-image is made of radial / linear / repeating-linear gradients is
// therefore drawn once into a 1:1 PNG (all layers, in order), no-repeat at 0 0, keeping the element's background colour.

/** One linear layer (computed value) for a box of w x h: { angle, stops: [{ pos (px along the gradient line), color }], repeating } or null. */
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
  for (const s of parts.slice(from)) {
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
  return { rgb: [+m[1], +m[2], +m[3]], a, rest, pos: pm ? parseFloat(pm[1]) : null, unit: pm ? pm[2] : null };
}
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
  const unit = stops.find((x) => x && x.unit)?.unit ?? '%';
  const known = stops.map((x) => (!x ? 0 : x.unit === unit ? x.pos : x.unit === null ? null : undefined)); // non-stop arguments (direction, shape) hold a dummy 0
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

/** Paints the layers (CSS order: first = top) into a new w x h canvas; null when a layer cannot be expressed. */
export function bakeGradientLayers(layers, w, h, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return null;
  const c = doc.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); if (!g) return null;
  for (const layer0 of [...layers].reverse()) {
    const layer = premultiplyGradient(layer0);
    if (/^\s*radial-gradient\(/i.test(layer)) {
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
    const cs = getComputedStyle(el);
    const bi = cs.backgroundImage;
    if (!bi || !bi.includes('gradient(')) continue;
    const layers = splitTop(bi).filter((x) => x !== 'none');
    const hasRadial = layers.some((l) => /^radial-gradient\(/i.test(l));
    // The renderer does not paint `background-color` under a background-image (probe `f2-bgcolor-under-grad`: a bar of #c050a0 with a
    // translucent shading gradient came out as the page behind it). When the gradient is partly transparent the colour is baked in as the bottom layer.
    const under = parseStop(cs.backgroundColor || '');
    const translucent = layers.some((l) => { const a = [...String(l).matchAll(/rgba?\([^)]*\)/gi)].map((x) => parseStop(x[0])); return a.some((x) => x && x.a < 1); });
    const bakeColor = !!(under && under.a > 0 && translucent);
    if (!hasRadial && layers.length < 2 && !bakeColor) continue; // a single linear gradient is drawn correctly
    if (bakeColor) layers.push(`linear-gradient(${cs.backgroundColor}, ${cs.backgroundColor})`);
    if (!layers.every((l) => /^(repeating-)?(linear|radial)-gradient\(/i.test(l))) continue; // conic, url() layers ...: left alone
    const w = el.offsetWidth, h = el.offsetHeight;
    if (!(w > 0 && h > 0) || w * h > 4096 * 4096) continue;
    if (!cs.backgroundSize.split(',').every((t) => /^\s*auto(\s+auto)?\s*$/.test(t))) continue; // a sized tile: left alone
    if (/-?text/.test(cs.backgroundClip) || cs.webkitBackgroundClip === 'text') continue; // gradient text: the glyphs are the clip
    const key = `${bi}|${bakeColor ? cs.backgroundColor : ""}|${w}x${h}`;
    const have = [...el.children].find((c) => c.hasAttribute('data-hf-bg'));
    if (have && have.dataset.key === key) { el.style.backgroundImage = 'none'; continue; }
    const c = bakeGradientLayers(layers, w, h, doc);
    if (!c) continue;
    setBackgroundImg(el, c.toDataURL('image/png'), key, hooks, doc);
    n++;
  }
  return n;
}

/** Re-writes the gradient backgrounds that were not baked (single layers with partly transparent stops) with premultiplied sub-stops. Re-runnable. */
export function applyPremultipliedGradients(root) {
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    const bi = getComputedStyle(el).backgroundImage;
    if (!bi || !bi.includes('gradient(')) continue;
    if (el.getAttribute('data-hf-pm') === bi) continue; // already rewritten (the computed value is our own text)
    const layers = splitTop(bi);
    const fixed = layers.map((l) => premultiplyGradient(l));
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
    if (svg.hasAttribute('width') || svg.hasAttribute('height') || svg.hasAttribute('viewBox') || svg.style.width || svg.style.height) continue; // a viewBox would scale the drawing with the box
    const cs = getComputedStyle(svg);
    if (cs.position !== 'absolute' || (cs.overflowX || cs.overflow) !== 'visible') continue;
    const [t, r, b, l] = [cs.top, cs.right, cs.bottom, cs.left];
    if (![t, r, b, l].every((v) => v === '0px')) continue;
    svg.style.width = '100%'; svg.style.height = '100%'; n++;
  }
  return n;
}

// ---- visibility: hidden ----------------------------------------------------------------------------------------------------------------
// The renderer paints `visibility: hidden` elements (typewriter text that reserves its final width, hidden measuring copies...). An element
// that is hidden but whose parent is not is made fully transparent instead (opacity keeps the layout, like visibility does); children that
// set `visibility: visible` again inside it are rare and keep working because they are only skipped when they are hidden themselves.

/**
 * Makes every `visibility: hidden` subtree root below `root` transparent. Re-runnable: an element changed earlier is first given its own inline
 * values back, then judged again, so it is only kept transparent while it would still be hidden. Returns how many elements are transparent now.
 */
export function applyVisibilityCompat(root) {
  const els = [...root.querySelectorAll('*')];
  for (const el of els) {
    if (!el.hasAttribute('data-hf-vis')) continue;
    const [o, v] = el.getAttribute('data-hf-vis').split('|'); el.style.opacity = o; el.style.visibility = v; el.removeAttribute('data-hf-vis');
  }
  let n = 0;
  for (const el of els) {
    // Its own choice: an inline `visibility: hidden`, or a computed `hidden` that the parent does not already have (a hidden ancestor, perhaps
    // outside `root`, makes everything below compute to hidden without anyone asking for it).
    const own = el.style.visibility === 'hidden' || (getComputedStyle(el).visibility === 'hidden' && el.parentElement && getComputedStyle(el.parentElement).visibility !== 'hidden');
    if (!own) continue;
    const parent = el.parentElement;
    if (parent && parent.hasAttribute('data-hf-vis')) continue; // inside one we already made transparent
    el.setAttribute('data-hf-vis', `${el.style.opacity}|${el.style.visibility}`); el.style.visibility = 'visible'; el.style.opacity = '0'; n++;
  }
  return n;
}
