// Slice final29: render-time compat for the web renderer (@remotion/web-renderer), additive to renderCompatFinal21.js. Runs while RENDERING only (one call at the end of
// applyRenderCompatFinal20), so the live preview markup and behaviour are untouched. Every DOM pass first gives back what its earlier run changed.
//
//  applyTextContextCompat  The renderer draws text one WORD (and one space) at a time: `findWords` splits every text node with an Intl.Segmenter and calls
//                          `fillText(word, x, y)` for each. A browser shapes the whole inline run, so a font with contextual alternates (OpenType `calt`, e.g. the
//                          handwriting font Caveat of the hw-title block) picks different glyph forms for a word that has neighbours than for the same word drawn alone
//                          (hw-title: 2309 px of ink different from the preview, about 1300 px of it from the lost alternates, the rest from the hinted `auto` raster).
//                          This pass finds the text nodes whose ink changes with their neighbours (a raster probe: the word alone against the word inside its run, at the
//                          renderer's own canvas font settings) and wraps each in an inline `<span data-hf22-ctx>` that carries the run text before and after it. A patched
//                          `Intl.Segmenter.prototype.segment` tells the patched `fillText` which wrapped node the renderer is drawing right now (the renderer's temporary
//                          span is the only element child of a wrapper), and `fillText` then draws the word WITH its context, clipped to the word's own box (half a space
//                          to either side) and with `textRendering = geometricPrecision` (the DOM does not hint, canvas `auto` hints TrueType fonts: 3.5 % heavier ink).
//                          Words that do not change with their neighbours, text in a filter (blurred shadow copies), right to left text and everything outside a wrapper are
//                          drawn exactly as before. The wrappers are plain inline spans: no layout change, same font so the browser's own shaping is unchanged.

const A_CTX = 'data-hf22-ctx';
const TAIL = 40;
const registry = new Map();
let seq = 0;
let patched = false;
let active = null;
let activeDoc = null;
export const MAX_CONTEXT_NODES = 400;

// ---- run building ------------------------------------------------------------------------------------------------------------------------------------------
const transformText = (t, tr) => (tr === 'uppercase' ? t.toUpperCase() : tr === 'lowercase' ? t.toLowerCase() : tr === 'capitalize' ? t.replace(/\b(?<!['\u2019])\w/g, (c) => c.toUpperCase()) : t);

function isInlineFlow(el, cs) {
  const d = cs.display;
  if (d === 'none') return false;
  if (!(d === 'inline' || d === 'contents')) return false;
  if (cs.position === 'absolute' || cs.position === 'fixed' || (cs.float && cs.float !== 'none')) return false;
  return true;
}

/** The text nodes of one inline formatting run, in order, with `null` entries for hard breaks. Exported for tests. */
export function collectRun(block, win) {
  const out = [];
  const walk = (n) => {
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) { out.push(c); continue; }
      if (c.nodeType !== 1) continue;
      if (c.tagName === 'BR') { out.push(null); continue; }
      if (c.hasAttribute && c.hasAttribute(A_CTX)) { walk(c); continue; }
      let cs;
      try { cs = win.getComputedStyle(c); } catch { continue; }
      if (isInlineFlow(c, cs)) walk(c); else out.push(null);
    }
  };
  walk(block);
  return out;
}

function blockOf(node, win) {
  let el = node.parentElement;
  while (el) {
    let cs;
    try { cs = win.getComputedStyle(el); } catch { return el; }
    if (!(cs.display === 'inline' || cs.display === 'contents')) return el;
    el = el.parentElement;
  }
  return null;
}

const collapse = (s, pre) => (pre ? s : s.replace(/\s+/g, ' '));

// ---- the raster probe ------------------------------------------------------------------------------------------------------------------------------------------
const probeCache = new Map();

/** Font settings of one element as the renderer's drawText puts them on the canvas context. */
export function canvasTextState(cs) {
  const fontSizePx = parseFloat(cs.fontSize);
  return {
    font: `${cs.fontStyle} ${cs.fontWeight} ${fontSizePx}px ${cs.fontFamily}`,
    fontSizePx,
    fontKerning: cs.fontKerning,
    fontVariantCaps: cs.fontVariantCaps,
    letterSpacing: cs.letterSpacing,
    wordSpacing: cs.wordSpacing,
    fontStretch: cs.fontStretch,
  };
}

function applyState(ctx, st) {
  ctx.font = st.font;
  try { ctx.fontKerning = st.fontKerning; ctx.fontVariantCaps = st.fontVariantCaps; ctx.letterSpacing = st.letterSpacing; ctx.wordSpacing = st.wordSpacing; } catch { /* older engines */ }
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  try { ctx.textRendering = 'geometricPrecision'; } catch { /* older engines */ }
}

/** True when `text` drawn inside `before + text + after` (clipped to its own box) is not the same ink as `text` drawn alone. */
export function contextChangesInk(st, before, text, after, make = (w, h) => new OffscreenCanvas(w, h)) {
  const key = `${st.font}|${st.letterSpacing}|${before.slice(-8)}|${text}|${after.slice(0, 8)}`;
  if (probeCache.has(key)) return probeCache.get(key);
  let res = false;
  try {
    const fs = st.fontSizePx;
    const probe = make(8, 8).getContext('2d');
    applyState(probe, st);
    const adv = probe.measureText(before).width;
    const wCtx = probe.measureText(before + text).width - adv;
    const sp = probe.measureText(' ').width;
    const pad = Math.ceil(fs * 0.7);
    const w = Math.ceil(adv + Math.max(wCtx, probe.measureText(after).width + wCtx) + pad * 2) + 4;
    const h = Math.ceil(fs * 2.6);
    const y = Math.round(fs * 1.6);
    const draw = (full) => {
      const c = make(w, h); const g = c.getContext('2d', { willReadFrequently: true });
      applyState(g, st);
      g.fillStyle = '#000';
      g.beginPath();
      g.rect(pad + adv - (/\s$/.test(before) ? sp / 2 : 0), 0, wCtx + (/^\s/.test(after) || after === '' ? sp / 2 : 0) + (/\s$/.test(before) ? sp / 2 : 0), h);
      g.clip();
      if (full) g.fillText(before + text + after, pad, y); else g.fillText(text, pad + adv, y);
      return g.getImageData(0, 0, w, h).data;
    };
    const a = draw(false), b = draw(true);
    let n = 0;
    for (let i = 3; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 24) n++;
    res = n > 6;
  } catch { res = false; }
  probeCache.set(key, res);
  return res;
}

// ---- the DOM pass ----------------------------------------------------------------------------------------------------------------------------------------------
function undo(root) {
  for (const el of Array.from(root.querySelectorAll(`[${A_CTX}]`))) {
    const p = el.parentNode;
    if (!p) continue;
    while (el.firstChild) p.insertBefore(el.firstChild, el);
    p.removeChild(el);
  }
  registry.clear();
}

/** Wraps every text node whose ink depends on its neighbours (see the file header). Returns the number of wrapped nodes. `probe` is injectable for tests. */
export function applyTextContextCompat(root, doc = typeof document !== 'undefined' ? document : null, probe = contextChangesInk) {
  if (!root || !doc) return 0;
  const win = doc.defaultView;
  if (!win) return 0;
  undo(root);
  const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */);
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/\S/.test(n.nodeValue) && !/^(STYLE|SCRIPT|NOSCRIPT|TEMPLATE)$/.test(n.parentNode && n.parentNode.nodeName)) nodes.push(n);
  if (!nodes.length || nodes.length > MAX_CONTEXT_NODES * 4) return 0;
  const runs = new Map();
  let wrapped = 0;
  let seg = null;
  try { seg = new Intl.Segmenter('en', { granularity: 'word' }); } catch { return 0; }
  for (const node of nodes) {
    if (wrapped >= MAX_CONTEXT_NODES) break;
    const parent = node.parentElement;
    if (!parent) continue;
    const block = blockOf(node, win);
    if (!block) continue;
    if (!runs.has(block)) runs.set(block, collectRun(block, win));
    const run = runs.get(block);
    const idx = run.indexOf(node);
    if (idx < 0) continue;
    const cs = win.getComputedStyle(parent);
    if (cs.direction === 'rtl') continue;
    const pre = /^(pre|pre-wrap|break-spaces)$/.test(cs.whiteSpace);
    const key = (c) => `${c.fontStyle}|${c.fontWeight}|${c.fontSize}|${c.fontFamily}|${c.fontStretch}|${c.fontKerning}|${c.fontVariantCaps}|${c.letterSpacing}|${c.wordSpacing}|${c.fontVariationSettings}|${c.fontFeatureSettings}|${c.fontVariantLigatures}`;
    if ((cs.fontVariationSettings && cs.fontVariationSettings !== 'normal') || (cs.fontFeatureSettings && cs.fontFeatureSettings !== 'normal')) continue; // the canvas cannot express these: the neighbours' glyphs would not be the browser's
    const myKey = key(cs);
    // only neighbours in exactly the same font settings are shaping context: a neighbour in another weight / size has other glyphs and other advances
    const neighbour = (n) => { if (n === null) return null; const pe = n.parentElement; if (!pe) return null; const pcs = win.getComputedStyle(pe); if (key(pcs) !== myKey) return null; return collapse(transformText(n.nodeValue, pcs.textTransform), /^(pre|pre-wrap|break-spaces)$/.test(pcs.whiteSpace)); };
    let before = '';
    for (let i = idx - 1; i >= 0 && before.length < TAIL; i--) { const t = neighbour(run[i]); if (t === null) break; before = t + before; }
    let after = '';
    for (let i = idx + 1; i < run.length && after.length < TAIL; i++) { const t = neighbour(run[i]); if (t === null) break; after += t; }
    before = before.slice(-TAIL); after = after.slice(0, TAIL);
    if (!before && !after) continue;
    const own = collapse(transformText(node.nodeValue, cs.textTransform), pre);
    const st = canvasTextState(cs);
    let hit = false;
    for (const s of seg.segment(own)) {
      if (!/\S/.test(s.segment)) continue;
      const b = (before + own.slice(0, s.index)).slice(-TAIL);
      const a = (own.slice(s.index + s.segment.length) + after).slice(0, TAIL);
      if (!b && !a) continue;
      if (probe(st, b, s.segment, a)) { hit = true; break; }
    }
    if (!hit) continue;
    const id = String(++seq);
    const w = doc.createElement('span');
    w.setAttribute(A_CTX, id);
    node.parentNode.insertBefore(w, node);
    w.appendChild(node);
    registry.set(id, { before, after });
    wrapped++;
  }
  if (wrapped) installPatches(doc);
  return wrapped;
}

// ---- text-shadow copies that wrap while the renderer measures them -----------------------------------------------------------------------------------------------
export const COPY_SLACK = 2;
const A_SLACK = 'data-hf22-slack';

/** Gives every text-shadow copy `[data-hf-ts-copy]` a little room (2 px) on the side its text is not aligned to. A copy is an absolutely positioned box exactly as wide
 *  as the element it copies, so its text fills the box to the last sub-pixel. The renderer measures a word by splitting the text node into three (before, the word, after),
 *  and that can make the line 0.1 px wider than the box: the last word then wraps to a second line and the centred first line moves half a word sideways (mg:53dd0f34:
 *  the copy of "Monthly" was drawn 145 px right of its place, a bright smudge in the glow). Returns how many copies were adjusted. */
export function applyShadowCopySlackCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!root || !doc || !doc.defaultView) return 0;
  const win = doc.defaultView;
  for (const el of Array.from(root.querySelectorAll(`[${A_SLACK}]`))) {
    const o = el.getAttribute(A_SLACK).split('|');
    el.style.left = o[0]; el.style.right = o[1]; el.removeAttribute(A_SLACK);
  }
  let n = 0;
  for (const c of Array.from(root.querySelectorAll('[data-hf-ts-copy]'))) {
    const cs = win.getComputedStyle(c);
    if (cs.position !== 'absolute') continue;
    const rtl = cs.direction === 'rtl';
    const a = cs.textAlign;
    const center = a === 'center' || a === '-webkit-center' || a === 'match-parent-center';
    const endAligned = a === 'right' || a === '-webkit-right' || (a === 'end' && !rtl) || (a === 'start' && rtl);
    const prevL = c.style.left, prevR = c.style.right;
    c.setAttribute(A_SLACK, `${prevL}|${prevR}`);
    const l = parseFloat(prevL), r = parseFloat(prevR);
    if (!Number.isFinite(l) || !Number.isFinite(r)) { c.removeAttribute(A_SLACK); continue; }
    if (center) { c.style.left = `${l - COPY_SLACK / 2}px`; c.style.right = `${r - COPY_SLACK / 2}px`; }
    else if (endAligned) { c.style.left = `${l - COPY_SLACK}px`; }
    else { c.style.right = `${r - COPY_SLACK}px`; }
    n++;
  }
  return n;
}

/** The passes of this module, called at the end of applyRenderCompatFinal20. */
export function applyRenderCompatFinal22(root, doc = typeof document !== 'undefined' ? document : null) {
  return applyShadowCopySlackCompat(root, doc) + applyTextContextCompat(root, doc);
}

// ---- the renderer patches ------------------------------------------------------------------------------------------------------------------------------------
function installPatches(doc) {
  activeDoc = doc;
  if (patched) return;
  patched = true;
  const S = globalThis.Intl && globalThis.Intl.Segmenter;
  if (S && S.prototype && typeof S.prototype.segment === 'function') S.prototype.segment = segmentGuard(S.prototype.segment);
  for (const name of ['OffscreenCanvasRenderingContext2D', 'CanvasRenderingContext2D']) {
    const C = globalThis[name];
    if (C && C.prototype && typeof C.prototype.fillText === 'function') C.prototype.fillText = fillTextGuard(C.prototype.fillText);
  }
}

/** Wraps Intl.Segmenter.prototype.segment: while the renderer draws a wrapped node, remember the node's context and the word list. Exported for tests. */
export function segmentGuard(orig) {
  return function segmentWithContext(text) {
    const res = orig.call(this, text);
    if (!registry.size || !activeDoc || typeof text !== 'string') return res;
    try {
      if (this.resolvedOptions().granularity !== 'word') return res;
      const tmp = activeDoc.querySelector(`[${A_CTX}] > span`);
      if (!tmp || tmp.textContent !== text) return res;
      const entry = registry.get(tmp.parentElement.getAttribute(A_CTX));
      if (!entry) return res;
      const arr = Array.from(res);
      const mine = { entry, text, tokens: arr.map((s) => ({ index: s.index, segment: s.segment })), ptr: 0 };
      active = mine;
      Promise.resolve().then(() => { if (active === mine) active = null; });
      return arr;
    } catch { return res; }
  };
}

/** Wraps fillText: a word of the active wrapped node is drawn with its run around it, clipped to its own box. Exported for tests. */
export function fillTextGuard(orig) {
  return function fillTextWithContext(text, x, y, ...rest) {
    const a = active;
    if (!a || rest.length || typeof text !== 'string' || !/\S/.test(text) || this.textAlign !== 'left' || (this.filter && this.filter !== 'none')) return orig.call(this, text, x, y, ...rest);
    let j = a.ptr;
    while (j < a.tokens.length && a.tokens[j].segment !== text) j++;
    if (j >= a.tokens.length) return orig.call(this, text, x, y, ...rest);
    a.ptr = j;
    const tok = a.tokens[j];
    const before = (a.entry.before + a.text.slice(0, tok.index)).slice(-TAIL);
    const after = (a.text.slice(tok.index + text.length) + a.entry.after).slice(0, TAIL);
    if (!before && !after) return orig.call(this, text, x, y, ...rest);
    this.save();
    try {
      try { this.textRendering = 'geometricPrecision'; } catch { /* older engines */ }
      const adv = this.measureText(before).width;
      const wCtx = this.measureText(before + text).width - adv;
      const sp = this.measureText(' ').width;
      const big = (parseFloat(this.font.match(/([\d.]+)px/)?.[1]) || 100) * 6;
      const left = !before ? -1e5 : x - (/\s$/.test(before) ? sp / 2 : 0);
      const right = !after ? x + 1e5 : x + wCtx + (/^\s/.test(after) ? sp / 2 : 0);
      this.beginPath();
      this.rect(left, y - big, right - left, big * 2);
      this.clip();
      return orig.call(this, before + text + after, x - adv, y);
    } finally { this.restore(); }
  };
}
