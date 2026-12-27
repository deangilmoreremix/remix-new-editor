// Slice final14: render-time compat for the web renderer (@remotion/web-renderer), additive to renderCompat.js / renderCompatFinal13.js. Everything here runs while
// RENDERING only (hooked at the end of applyRenderCompat and applyRenderCompatFinal13), so the live preview markup and behaviour are untouched.
// Every pass first gives back what an earlier pass changed, so it can run after every commit.
//
//  1. applyColorMatrixFilterCompat  `filter: url(#f)` on a layer composited as a group (mix-blend-mode) is dropped by the renderer (the group is drawn on an
//                                   OffscreenCanvas, which cannot resolve a document filter reference): rui:chromatic-aberration-wipe screened three UNFILTERED copies.
//                                   A filter that is one diagonal feColorMatrix (a per-channel gain) is replaced by an empty-looking child that multiplies the layer
//                                   with the gain colour (`mix-blend-mode: multiply`), which the renderer does draw.
//  2. applyBackdropFilterCompat     `backdrop-filter` is not painted. The frame (the compat root) is cloned once, cut off at the element (everything later in
//                                   document order is removed), blurred with a plain CSS filter and drawn in a clipped sibling placed right before the element, which
//                                   is what the backdrop is (rui:frosted-glass-wipe, mg:c6508fa2, tpl:free:lower-third-glass-card).
//  3. applyInsetShadowCompat        a blurred / spread `box-shadow: inset` is stronger and flat in the renderer. Each such layer is drawn into a canvas (evenodd frame
//                                   outside the inner rounded box, canvas blur, clipped to the element) and shown as a picture inside the element (mg:a9f9348f).
//  4. applyTabularOneGlyphCompat    the canvas cannot select Inter's `tnum` alternate, so the "1" of a tabular-nums run has no foot bar. For Inter the tnum "1" outline
//                                   (extracted from the font's GSUB `tnum` substitution, nine weights) is drawn as an inline SVG path in the digit cell
//                                   (rui:counter, rui:donut-chart, conic-progress-ring).

import { INTER_TNUM_DIGITS } from './interTnumDigits.js';
import { applyRenderCompatFinal17 } from './renderCompatFinal17.js';
import { applyRenderCompatFinal20 } from './renderCompatFinal20.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const A_CM = 'data-hf14-cm', A_CM_OV = 'data-hf14-cm-ov', A_BD = 'data-hf14-bd', A_BD_EL = 'data-hf14-bd-el', A_INS = 'data-hf14-ins', A_INS_EL = 'data-hf14-ins-el', A_ONE = 'data-hf14-one';
const MARKER = 'data-hf-opacity-group';

const numScale = (el) => { const r = el.getBoundingClientRect(); return el.offsetWidth > 0 && r.width > 0 ? r.width / el.offsetWidth : 1; };

// ---- 1. diagonal feColorMatrix filter -> multiply overlay ---------------------------------------------------------------------------------------------
/** The per-channel gain [r, g, b] of a feColorMatrix `values` string when it is diagonal with no offsets and a unit alpha row, else null. */
export function diagonalMatrixGain(values) {
  const v = String(values || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (v.length !== 20 || v.some((x) => !Number.isFinite(x))) return null;
  const zero = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 19];
  if (zero.some((i) => Math.abs(v[i]) > 1e-6)) return null;
  if (Math.abs(v[18] - 1) > 1e-6) return null;
  const g = [v[0], v[6], v[12]];
  if (g.some((x) => x < 0 || x > 1)) return null;
  return g;
}

/** `url(#id)` filter value -> id, else null. */
export const filterUrlId = (value) => { const m = /^url\(\s*["']?[^"')#]*#([^"')]+)["']?\s*\)$/.exec(String(value || '').trim()); return m ? m[1] : null; };

export function applyColorMatrixFilterCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  for (const ov of [...root.querySelectorAll(`[${A_CM_OV}]`)]) ov.remove(); // 1. give back
  for (const el of [root, ...root.querySelectorAll(`[${A_CM}]`)]) {
    if (!el.hasAttribute || !el.hasAttribute(A_CM)) continue;
    const o = JSON.parse(el.getAttribute(A_CM)); el.style.filter = o.f; if (o.p !== null) el.style.position = o.p; el.removeAttribute(A_CM);
  }
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.namespaceURI === SVGNS) continue;
    const f = getComputedStyle(el).filter;
    const id = filterUrlId(f); if (!id) continue;
    const fe = doc.getElementById(id);
    if (!fe || fe.localName !== 'filter') continue;
    const kids = [...fe.children]; if (kids.length !== 1 || kids[0].localName !== 'feColorMatrix') continue;
    const cm = kids[0]; if ((cm.getAttribute('type') || 'matrix') !== 'matrix') continue;
    const gain = diagonalMatrixGain(cm.getAttribute('values')); if (!gain) continue;
    const cs = getComputedStyle(el);
    el.setAttribute(A_CM, JSON.stringify({ f: el.style.filter, p: cs.position === 'static' ? el.style.position : null }));
    el.style.filter = 'none'; if (cs.position === 'static') el.style.position = 'relative';
    const ov = doc.createElement('div'); ov.setAttribute(A_CM_OV, ''); ov.setAttribute('aria-hidden', 'true');
    ov.style.cssText = `position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;mix-blend-mode:multiply;background:rgb(${gain.map((x) => Math.round(x * 255)).join(',')});`;
    el.appendChild(ov); n++;
  }
  return n;
}

// ---- 2. backdrop-filter ---------------------------------------------------------------------------------------------------------------------------------
/** The CSS filter functions of a computed backdrop-filter (only the ones a plain `filter` shares), or null. */
export function backdropFilterFunctions(value) {
  const v = String(value || '').trim();
  if (!v || v === 'none') return null;
  return /^(\s*(blur|brightness|contrast|saturate|grayscale|sepia|hue-rotate|invert|opacity)\([^)]*\))+\s*$/.test(v) ? v : null;
}

const pathTo = (root, el) => { const p = []; for (let n = el; n && n !== root; n = n.parentNode) p.unshift([...n.parentNode.childNodes].indexOf(n)); return p; };
const nodeAt = (root, path) => path.reduce((n, i) => (n ? n.childNodes[i] : null), root);

/** In `clone` removes the node at `path` and everything after it in document order (siblings after it at every level), so only what is painted BEFORE the element stays. */
export function cutAfterPath(clone, path) {
  let n = clone;
  const chain = [clone];
  for (const i of path) { n = n.childNodes[i]; if (!n) return false; chain.push(n); }
  for (let k = chain.length - 1; k >= 0; k--) {
    const node = chain[k];
    while (node.nextSibling && k > 0) node.parentNode.removeChild(node.nextSibling);
    if (k === chain.length - 1 && k > 0) node.parentNode.removeChild(node);
  }
  return true;
}

export function applyBackdropFilterCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  for (const w of [...root.querySelectorAll(`[${A_BD}]`)]) w.remove();
  for (const el of [root, ...root.querySelectorAll(`[${A_BD_EL}]`)]) {
    if (!el.hasAttribute || !el.hasAttribute(A_BD_EL)) continue;
    const o = JSON.parse(el.getAttribute(A_BD_EL)); el.style.backdropFilter = o.b; el.style.webkitBackdropFilter = o.w; el.removeAttribute(A_BD_EL);
  }
  const targets = [];
  for (const el of root.querySelectorAll('*')) {
    if (el.namespaceURI === SVGNS) continue;
    const cs = getComputedStyle(el);
    const f = backdropFilterFunctions(cs.backdropFilter || cs.webkitBackdropFilter);
    if (!f || !(el.offsetWidth > 0 && el.offsetHeight > 0)) continue;
    const src = backdropRootOf(el, root);
    targets.push({ el, f, src, path: pathTo(src, el) });
  }
  if (!targets.length) return 0;
  const jobs = targets.map((t) => { // snapshot BEFORE any wrapper exists
    const clone = t.src.cloneNode(true);
    if (!cutAfterPath(clone, t.path)) return null;
    for (const x of clone.querySelectorAll('[id]')) x.removeAttribute('id');
    for (const x of [clone, ...clone.querySelectorAll('*')]) { if (x.style && x.namespaceURI !== SVGNS && (x.style.backdropFilter || x.style.webkitBackdropFilter)) x.style.display = 'none'; }
    // the backdrop is what the root has painted so far: the root's own opacity / filter / clip / blend are applied to that picture afterwards, not to the clone
    Object.assign(clone.style, { position: 'absolute', left: '0px', top: '0px', margin: '0px', opacity: '1', filter: 'none', clipPath: 'none', mixBlendMode: 'normal', transform: 'none', translate: 'none', width: `${t.src.offsetWidth}px`, height: `${t.src.offsetHeight}px` });
    return { ...t, clone, er: t.el.getBoundingClientRect(), cs: getComputedStyle(t.el), rr: t.src.getBoundingClientRect(), scale: numScale(t.src) };
  }).filter(Boolean);
  let n = 0;
  for (const { el, f, clone, er, cs, src, rr, scale } of jobs) {
    const parent = el.parentNode; if (!parent) continue;
    const op = el.offsetParent, pr = op ? op.getBoundingClientRect() : { left: 0, top: 0 };
    const pscale = op ? numScale(op) : 1;
    const wrap = doc.createElement('div'); wrap.setAttribute(A_BD, ''); wrap.setAttribute('aria-hidden', 'true');
    const radius = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map((k) => cs[k]).join(' ');
    Object.assign(wrap.style, {
      position: 'absolute', pointerEvents: 'none', margin: '0', padding: '0', overflow: 'hidden', boxSizing: 'border-box', borderRadius: radius,
      left: `${(er.left - pr.left) / pscale - (op ? op.clientLeft : 0)}px`, top: `${(er.top - pr.top) / pscale - (op ? op.clientTop : 0)}px`,
      width: `${er.width / pscale}px`, height: `${er.height / pscale}px`, opacity: cs.opacity, filter: f,
    });
    const inner = doc.createElement('div');
    Object.assign(inner.style, { position: 'absolute', left: `${(rr.left - er.left) / scale}px`, top: `${(rr.top - er.top) / scale}px`, width: `${src.offsetWidth}px`, height: `${src.offsetHeight}px`, overflow: 'hidden' });
    inner.appendChild(clone);
    wrap.appendChild(inner);
    const mk = doc.createElement('i'); mk.setAttribute(MARKER, ''); mk.setAttribute('aria-hidden', 'true'); // isolates the wrapper so the renderer applies the filter to the whole group
    mk.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;mix-blend-mode:multiply;pointer-events:none;';
    wrap.appendChild(mk);
    el.setAttribute(A_BD_EL, JSON.stringify({ b: el.style.backdropFilter, w: el.style.webkitBackdropFilter }));
    el.style.backdropFilter = 'none'; el.style.webkitBackdropFilter = 'none';
    parent.insertBefore(wrap, el); n++;
  }
  return n;
}

/** The nearest ancestor of `el` (below `root`) that is a backdrop root (opacity, filter, clip-path, mask, blend, backdrop-filter), else `root`. */
export function backdropRootOf(el, root) {
  for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
    const c = getComputedStyle(p);
    if (parseFloat(c.opacity) < 1 || (c.filter && c.filter !== 'none') || (c.clipPath && c.clipPath !== 'none') || (c.maskImage && c.maskImage !== 'none') || (c.mixBlendMode && c.mixBlendMode !== 'normal') || (c.backdropFilter && c.backdropFilter !== 'none')) return p;
  }
  return root;
}

// ---- 3. inset box-shadow with blur -----------------------------------------------------------------------------------------------------------------------
const splitTop = (v) => { const out = []; let d = 0, cur = ''; for (const ch of String(v)) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
export function parseInsetLayer(layer) {
  if (!/\binset\b/i.test(layer)) return null;
  const rest = layer.replace(/\binset\b/i, '').trim();
  const cm = /(rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8})/i.exec(rest);
  const nums = (cm ? rest.replace(cm[0], '') : rest).trim().split(/\s+/).filter(Boolean).map(parseFloat);
  if (nums.length < 2 || nums.some((x) => Number.isNaN(x))) return null;
  return { color: cm ? cm[0] : 'rgba(0, 0, 0, 0.5)', x: nums[0], y: nums[1], blur: nums[2] ?? 0, spread: nums[3] ?? 0 };
}

function roundRectPath(ctx, x, y, w, h, r) {
  const [tl, tr, br, bl] = r.map((q) => Math.max(0, q));
  ctx.moveTo(x + tl, y); ctx.lineTo(x + w - tr, y); ctx.quadraticCurveTo(x + w, y, x + w, y + tr); ctx.lineTo(x + w, y + h - br);
  ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h); ctx.lineTo(x + bl, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - bl); ctx.lineTo(x, y + tl); ctx.quadraticCurveTo(x, y, x + tl, y); ctx.closePath();
}
function ellipseRoundRect(ctx, x, y, w, h, r) { // elliptical corners via ctx.roundRect when available
  if (typeof ctx.roundRect === 'function') { ctx.roundRect(x, y, w, h, r.map((q) => ({ x: q.x, y: q.y }))); return; }
  roundRectPath(ctx, x, y, w, h, r.map((q) => (q.x + q.y) / 2));
}

/** Draws every inset layer of `layers` (first is on top) for a w x h box with corner radii `radii` ([{x,y}] tl tr br bl) into a canvas; returns a data URL or null. */
export function insetShadowPicture(doc, { w, h, radii, layers, scale = 2 }) {
  const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
  const ctx = c.getContext('2d'); if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.save(); ctx.beginPath(); ellipseRoundRect(ctx, 0, 0, w, h, radii); ctx.clip();
  for (let i = layers.length - 1; i >= 0; i--) { // the first CSS shadow is on top: paint it last
    const l = layers[i];
    const ix = l.x + l.spread, iy = l.y + l.spread, iw = w - 2 * l.spread, ih = h - 2 * l.spread;
    const ir = radii.map((r) => ({ x: Math.max(0, r.x - l.spread), y: Math.max(0, r.y - l.spread) }));
    const big = 4 * Math.max(w, h) + 4 * l.blur + 100;
    ctx.save();
    ctx.filter = l.blur > 0 ? `blur(${l.blur / 2}px)` : 'none';
    ctx.fillStyle = l.color;
    ctx.beginPath(); ctx.rect(-big, -big, w + 2 * big, h + 2 * big);
    if (iw > 0 && ih > 0) ellipseRoundRect(ctx, ix, iy, iw, ih, ir);
    ctx.fill('evenodd');
    ctx.restore();
  }
  ctx.restore();
  try { return c.toDataURL('image/png'); } catch { return null; }
}

export function applyInsetShadowCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  for (const g of [...root.querySelectorAll(`[${A_INS}]`)]) g.remove();
  for (const el of [root, ...root.querySelectorAll(`[${A_INS_EL}]`)]) {
    if (!el.hasAttribute || !el.hasAttribute(A_INS_EL)) continue;
    const o = JSON.parse(el.getAttribute(A_INS_EL)); if (o.p !== null) el.style.position = o.p; el.removeAttribute(A_INS_EL);
  }
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.namespaceURI === SVGNS || !(el.offsetWidth > 0 && el.offsetHeight > 0)) continue;
    const cs = getComputedStyle(el);
    if (!cs.boxShadow || cs.boxShadow === 'none') continue;
    const raw = splitTop(cs.boxShadow);
    const parsed = raw.map(parseInsetLayer);
    if (!parsed.some((l) => l && (l.blur > 0 || l.spread !== 0))) continue;
    const inset = parsed.filter(Boolean);
    const radii = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map((k) => {
      const [a, b = a] = String(cs[k]).trim().split(/\s+/);
      const one = (t, ref) => (/%$/.test(t) ? (parseFloat(t) / 100) * ref : parseFloat(t) || 0);
      return { x: one(a, el.offsetWidth), y: one(b, el.offsetHeight) };
    });
    const url = insetShadowPicture(doc, { w: el.offsetWidth, h: el.offsetHeight, radii, layers: inset });
    if (!url) continue;
    el.setAttribute(A_INS_EL, JSON.stringify({ p: cs.position === 'static' ? el.style.position : null })); // the renderer never paints an inset layer, so box-shadow stays as authored
    if (cs.position === 'static') el.style.position = 'relative';
    const img = doc.createElement('img'); img.setAttribute(A_INS, ''); img.setAttribute('aria-hidden', 'true'); img.alt = ''; img.src = url;
    Object.assign(img.style, { position: 'absolute', left: '0px', top: '0px', maxWidth: 'none', pointerEvents: 'none', margin: '0', padding: '0', width: `${el.offsetWidth - 2 * el.clientLeft}px`, height: `${el.offsetHeight - 2 * el.clientTop}px`, zIndex: '0' });
    el.insertBefore(img, el.firstChild); n++;
  }
  return n;
}

// ---- 4. Inter tabular digits ------------------------------------------------------------------------------------------------------------------------------
// The canvas cannot select Inter's `tnum` alternates, so the renderer draws the default digit shapes (the "1" without its foot bar, other digits with slightly
// different side bearings). Each digit cell of an Inter run is drawn as an inline SVG path of the tabular outline (interTnumDigits.js, from the font's GSUB tnum).
const INTER = { upm: 2048, asc: 1984, desc: 494 };

/** Nearest tabulated weight (100..900) for a CSS font-weight. */
export const interWeight = (w) => Math.min(900, Math.max(100, Math.round((parseFloat(w) || 400) / 100) * 100));

export function applyTabularOneGlyphCompat(root, doc = typeof document !== 'undefined' ? document : null, table = INTER_TNUM_DIGITS) {
  if (!doc || !root || typeof doc.createRange !== 'function') return 0;
  for (const s of [...root.querySelectorAll(`svg[${A_ONE}]`)]) { const cell = s.parentNode; if (cell && cell.__hf14Color !== undefined) { cell.style.color = cell.__hf14Color; cell.style.textShadow = cell.__hf14Shadow; delete cell.__hf14Color; } s.remove(); }
  let n = 0;
  for (const cell of root.querySelectorAll('[data-hf-tn] > span, [data-hf-tnum-cell]')) {
    if (!/^[0-9]$/.test(cell.textContent) || !cell.firstChild || cell.firstChild.nodeType !== 3) continue;
    const cs = getComputedStyle(cell);
    if (!/^["']?Inter\b/i.test(cs.fontFamily.trim())) continue;
    if (/text/i.test(cs.webkitBackgroundClip || cs.backgroundClip || '')) continue;
    const row = table[interWeight(cs.fontWeight)]; const glyph = row && row[Number(cell.textContent)]; if (!glyph) continue;
    const fs = parseFloat(cs.fontSize), scale = numScale(cell);
    const rg = doc.createRange(); rg.setStart(cell.firstChild, 0); rg.setEnd(cell.firstChild, 1);
    const gr = rg.getBoundingClientRect(), cr = cell.getBoundingClientRect();
    if (!(gr.height > 0)) continue;
    const svg = doc.createElementNS(SVGNS, 'svg'); svg.setAttribute(A_ONE, ''); svg.setAttribute('aria-hidden', 'true');
    const adv = glyph[0], w = (adv / INTER.upm) * fs;
    svg.setAttribute('viewBox', `0 ${-INTER.asc} ${adv} ${INTER.asc + INTER.desc}`);
    svg.setAttribute('width', String(w)); svg.setAttribute('height', String(((INTER.asc + INTER.desc) / INTER.upm) * fs));
    const path = doc.createElementNS(SVGNS, 'path'); path.setAttribute('d', glyph[1]); path.setAttribute('fill', cs.color);
    svg.appendChild(path);
    // baseline of the cell's glyph box: the range box is (asc + desc) tall with the baseline asc down; the glyph is centred in the cell like the text was
    Object.assign(svg.style, { position: 'absolute', left: `${Math.max(0, (cr.width / scale - w) / 2)}px`, top: `${(gr.top - cr.top) / scale + (gr.height / scale - ((INTER.asc + INTER.desc) / INTER.upm) * fs) / 2}px`, pointerEvents: 'none', overflow: 'visible' });
    cell.__hf14Color = cell.style.color; cell.__hf14Shadow = cell.style.textShadow;
    if (cs.position === 'static') cell.style.position = 'relative';
    cell.style.color = 'transparent'; cell.style.textShadow = 'none';
    cell.appendChild(svg); n++;
  }
  return n;
}

// ---- 5. rounded element with different border colours ------------------------------------------------------------------------------------------------
// A box with a border-radius and sides of different colours (the classic "arc": `border: 60px solid c; border-bottom-color: transparent; border-left-color:
// transparent; border-radius: 50%`) is drawn by the renderer with the sides ending at the wrong angles (mg:c6508fa2: the arc began a quarter turn late). A
// browser paints each side as the trapezoid between the outer and inner corner, clipped to the rounded ring: that picture is drawn into a canvas and shown
// as the element's first child, the real border colours are made transparent.
const A_BRD = 'data-hf14-brd', A_BRD_EL = 'data-hf14-brd-el';
const SIDES = ['Top', 'Right', 'Bottom', 'Left'];

/** The 4 side polygons (top, right, bottom, left) of a w x h border box with border widths t r b l: the browser's corner joins are the lines from each outer corner
 *  through its inner corner; they are continued until the two lines of a side meet (the centre of an even border), so a rounded ring is covered without gaps. */
export function borderSidePolygons(w, h, [t, r, b, l]) {
  const apexH = (x0, y0, dx0, dy0, x1, y1, dx1, dy1) => { // intersection of (x0,y0)+s(dx0,dy0) and (x1,y1)+u(dx1,dy1)
    const det = dx0 * -dy1 - dy0 * -dx1; if (Math.abs(det) < 1e-9) return [w / 2, h / 2];
    const s = ((x1 - x0) * -dy1 - (y1 - y0) * -dx1) / det; return [x0 + s * dx0, y0 + s * dy0];
  };
  const tl = [l, t], tr = [-r, t], br = [-r, -b], bl = [l, -b];
  return [
    [[0, 0], [w, 0], apexH(0, 0, tl[0], tl[1], w, 0, tr[0], tr[1])],
    [[w, 0], [w, h], apexH(w, 0, tr[0], tr[1], w, h, br[0], br[1])],
    [[w, h], [0, h], apexH(w, h, br[0], br[1], 0, h, bl[0], bl[1])],
    [[0, h], [0, 0], apexH(0, h, bl[0], bl[1], 0, 0, tl[0], tl[1])],
  ];
}
const colorAlpha = (c) => { const m = /^rgba?\(([^)]*)\)$/.exec(String(c).trim()); if (!m) return 1; const p = m[1].split(/[\s,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1; };

export function applyMixedBorderCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  for (const g of [...root.querySelectorAll(`[${A_BRD}]`)]) g.remove();
  for (const el of [root, ...root.querySelectorAll(`[${A_BRD_EL}]`)]) {
    if (!el.hasAttribute || !el.hasAttribute(A_BRD_EL)) continue;
    const o = JSON.parse(el.getAttribute(A_BRD_EL)); for (const k of SIDES) el.style[`border${k}Color`] = o.c[k]; if (o.p !== null) el.style.position = o.p; el.removeAttribute(A_BRD_EL);
  }
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.namespaceURI === SVGNS || !(el.offsetWidth > 0 && el.offsetHeight > 0)) continue;
    const cs = getComputedStyle(el);
    const widths = SIDES.map((k) => (cs[`border${k}Style`] === 'solid' ? parseFloat(cs[`border${k}Width`]) || 0 : 0));
    if (!widths.some((x) => x > 0)) continue;
    const colors = SIDES.map((k) => cs[`border${k}Color`]);
    if (new Set(colors).size < 2) continue;
    const radii = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map((k) => {
      const [a, b = a] = String(cs[k]).trim().split(/\s+/);
      const one = (t, ref) => (/%$/.test(t) ? (parseFloat(t) / 100) * ref : parseFloat(t) || 0);
      return { x: one(a, el.offsetWidth), y: one(b, el.offsetHeight) };
    });
    if (!radii.some((q) => q.x > 0 || q.y > 0)) continue; // square corners: the renderer's own mitres are right
    const w = el.offsetWidth, h = el.offsetHeight, scale = 2;
    const c = doc.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    const ctx = c.getContext('2d'); if (!ctx) continue;
    ctx.scale(scale, scale);
    const [t, r, b, l] = widths;
    ctx.beginPath(); ellipseRoundRect(ctx, 0, 0, w, h, radii);
    const ir = [{ x: radii[0].x - l, y: radii[0].y - t }, { x: radii[1].x - r, y: radii[1].y - t }, { x: radii[2].x - r, y: radii[2].y - b }, { x: radii[3].x - l, y: radii[3].y - b }].map((q) => ({ x: Math.max(0, q.x), y: Math.max(0, q.y) }));
    if (w - l - r > 0 && h - t - b > 0) ellipseRoundRect(ctx, l, t, w - l - r, h - t - b, ir);
    ctx.clip('evenodd');
    const polys = borderSidePolygons(w, h, widths);
    for (let i = 0; i < 4; i++) {
      if (!(widths[i] > 0) || colorAlpha(colors[i]) === 0) continue;
      ctx.fillStyle = colors[i]; ctx.beginPath(); polys[i].forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fill();
    }
    let url; try { url = c.toDataURL('image/png'); } catch { continue; }
    const saved = {}; for (const k of SIDES) saved[k] = el.style[`border${k}Color`];
    el.setAttribute(A_BRD_EL, JSON.stringify({ c: saved, p: cs.position === 'static' ? el.style.position : null }));
    for (const k of SIDES) el.style[`border${k}Color`] = 'transparent';
    if (cs.position === 'static') el.style.position = 'relative';
    const img = doc.createElement('img'); img.setAttribute(A_BRD, ''); img.setAttribute('aria-hidden', 'true'); img.alt = ''; img.src = url;
    Object.assign(img.style, { position: 'absolute', left: `${-widths[3]}px`, top: `${-widths[0]}px`, width: `${w}px`, height: `${h}px`, maxWidth: 'none', pointerEvents: 'none', margin: '0', padding: '0' });
    el.insertBefore(img, el.firstChild); n++;
  }
  return n;
}

export function applyRenderCompatFinal14(root, doc = typeof document !== 'undefined' ? document : null) {
  return applyColorMatrixFilterCompat(root, doc) + applyBackdropFilterCompat(root, doc) + applyInsetShadowCompat(root, doc) + applyMixedBorderCompat(root, doc) + applyTabularOneGlyphCompat(root, doc) + applyRenderCompatFinal17(root, doc) + applyRenderCompatFinal20(root, doc);
}
