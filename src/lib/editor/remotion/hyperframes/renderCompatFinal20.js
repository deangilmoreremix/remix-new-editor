// Slice final20: render-time compat for the web renderer (@remotion/web-renderer), additive to renderCompat.js / renderCompatFinal14.js / renderCompatFinal17.js.
// Everything here runs while RENDERING only (one call at the end of applyRenderCompatFinal14), so the live preview markup and behaviour are untouched. Every pass
// first gives back what an earlier pass changed, so it can run after every commit.
//
//  1. applyTextBaselineSnapCompat  a browser snaps the baseline of a line of text to a whole pixel IN THE LOCAL SPACE OF THE NEAREST TRANSFORMED ANCESTOR, before the
//                                  transform is applied (probe: root `transform: scale(2.4)`, a line whose baseline is at 268.5 local px is drawn at 269 * 2.4 =
//                                  645.6, the renderer draws it at 268.5 * 2.4 = 644.4, two device pixels higher). The renderer computes the baseline from the
//                                  word's box (rect.top + ascent + half leading) and never snaps, so every text of a block that is laid out at a design size
//                                  (800 x 450 scaled by 2.4, the `mg:` templates) sat up to half a design pixel x the scale off, in either direction line by
//                                  line (mg:17a91a44: "Quit" exact, "For Wagging Tails" 2 px high at 1920 wide: 5.4 to 7.2 % mismatch against the preview that
//                                  no global shift can remove). A text-only element gets `position: relative; top: <snap - baseline>` for the pass.
//  2. maskCanvasUrl                 the renderer fills a mask image into the element's TRANSFORMED rectangle (scale * width) inside a layer that is laid out in
//                                  local, untransformed pixels and is scaled afterwards, so a mask on an element under `transform: scale(S)` lands S times too
//                                  large (probe: S = 1.2 and 2, the edge of a `black 16%, transparent 16%` mask sat at 0.16 * W * S * S; mg:aa69b6e7 keyword
//                                  highlight at 16 % reveal drew 94 instead of 77 px). The baked mask PNG is drawn into the top-left 1/S of a canvas S times as
//                                  large, so that the renderer's stretch brings it back to 1:1. Called by setMask's callers in renderCompat.js (two sites).
//  3. applyBackdropScaleCompat      the backdrop picture made by applyBackdropFilterCompat sits inside the glass element's own scaled box (a spring-in `scale(.7)`
//                                  on the card), but was sized and offset for the scale of the backdrop root only, so the scene behind a card that is not at
//                                  scale 1 came out at the card's scale (mg:c6508fa2 at 0.8 s: the purple circle and the pink pill showed inside a card that
//                                  does not overlap them, 4003 px). The clone is scaled by (root scale / wrapper scale) and its offsets use the wrapper's.

const A_BS = 'data-hf20-bs';
const A_BD_WRAP = 'data-hf14-bd', A_BD_ORIG = 'data-hf14-bd-el', A_BD_FIX = 'data-hf20-bdscale';
const SVGNS = 'http://www.w3.org/2000/svg';
const numScale = (el) => { const r = el.getBoundingClientRect(); return el.offsetWidth > 0 && r.width > 0 ? r.width / el.offsetWidth : 1; };

/** Local-space snap of a baseline: `frac` is the fractional part of the transformed box's own origin, `rel` the baseline's distance from the box top (both local px).
 * Returns the offset (local px) that moves the baseline onto the whole pixel a browser draws it at; 0 when it is already there. Blink positions are 1/64 px. */
export function baselineSnapDelta(frac, rel) {
  const z = Math.round((frac + rel) * 64) / 64;
  const snapped = Math.floor(z + 0.5); // half rounds up (probe: 268.5 -> 269)
  const d = snapped - z;
  return Math.abs(d) < 0.02 ? 0 : d;
}

/** True when the matrix leaves the local pixel grid where it is: no rotation / skew, scale 1, whole-pixel translation. */
export function matrixIsGridNeutral(m) {
  return Math.abs(m.a - 1) < 1e-4 && Math.abs(m.d - 1) < 1e-4 && Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6
    && Math.abs(m.e - Math.round(m.e)) < 1e-3 && Math.abs(m.f - Math.round(m.f)) < 1e-3;
}

const matrixOf = (cs) => { try { return cs.transform && cs.transform !== 'none' ? new globalThis.DOMMatrix(cs.transform) : null; } catch { return null; } };

/** The chain of ancestors (starting at `el`) that carry a computed transform, nearest first, each { el, m, neutral }. */
function transformChain(el) {
  const out = [];
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const m = matrixOf(getComputedStyle(n));
    if (m) out.push({ el: n, m, neutral: matrixIsGridNeutral(m) });
  }
  return out;
}

const compatOwned = (el) => {
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) for (const a of n.attributes) if (a.name.startsWith('data-hf') && a.name !== 'data-hf-sp') return true;
  return false;
};

const px = (v) => { const f = parseFloat(v); return Number.isFinite(f) ? f : null; };

function undoBaselineSnap(root) {
  for (const el of [root, ...root.querySelectorAll(`[${A_BS}]`)]) {
    if (!el.hasAttribute || !el.hasAttribute(A_BS)) continue;
    let o = null; try { o = JSON.parse(el.getAttribute(A_BS)); } catch { /* a mark written by something else */ }
    if (o) { el.style.position = o.p; el.style.top = o.t; }
    el.removeAttribute(A_BS);
  }
}

/** Gives text-only elements under a transformed ancestor the whole-pixel baseline a browser draws them at. Returns how many elements were shifted. */
export function applyTextBaselineSnapCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  undoBaselineSnap(root);
  if (typeof DOMMatrix === 'undefined') return 0;
  const jobs = [];
  for (const el of root.querySelectorAll('*')) {
    if (el.namespaceURI !== 'http://www.w3.org/1999/xhtml' || el.children.length) continue;
    if (!/\S/.test(el.textContent || '') || !(el.offsetWidth > 0 || el.getClientRects().length)) continue;
    const chain = transformChain(el);
    const ti = chain.findIndex((c) => !c.neutral);
    if (ti < 0) continue; // plain page space: nothing scales the snap
    if (chain[0].el === el) continue; // its own transform would scale a `top` shift
    if (chain.some((c) => Math.abs(c.m.b) > 1e-6 || Math.abs(c.m.c) > 1e-6 || Math.abs(c.m.a - c.m.d) > 1e-4)) continue; // rotated / skewed / anisotropic
    if (compatOwned(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.writingMode !== 'horizontal-tb' || cs.display === 'none') continue; // (visibility is not tested: the renderer hides its whole scaffold with visibility:hidden)
    if (!['static', 'relative', 'absolute'].includes(cs.position)) continue;
    if (cs.position === 'absolute' && px(cs.top) === null) continue;
    const tn = [...el.childNodes].find((n) => n.nodeType === 3 && /\S/.test(n.nodeValue));
    if (!tn) continue;
    const rg = doc.createRange(); rg.selectNodeContents(tn);
    if (rg.getClientRects().length !== 1) continue; // one line only: the lines of a paragraph carry their own fractions
    jobs.push({ el, cs, chain, ti });
  }
  const measured = [];
  for (const { el, cs, chain, ti } of jobs) {
    const T = chain[ti];
    const scale = chain.reduce((s, c) => s * c.m.a, 1);
    if (!(scale > 0.01 && scale < 100)) continue;
    const probe = doc.createElement('span');
    probe.style.cssText = 'display:inline-block;width:0;height:0;margin:0;padding:0;border:0;vertical-align:baseline;';
    el.appendChild(probe);
    const yDev = probe.getBoundingClientRect().bottom;
    probe.remove();
    const tRect = T.el.getBoundingClientRect();
    // the transformed box's own origin in its parent's space: its rect with the transform removed, measured against the next transformed ancestor
    const prevT = T.el.style.transform; T.el.style.transform = 'none';
    const r0 = T.el.getBoundingClientRect();
    T.el.style.transform = prevT;
    const outer = chain.find((c, i) => i > ti && !c.neutral);
    let lt;
    if (outer) { const sOuter = chain.slice(chain.indexOf(outer)).reduce((s, c) => s * c.m.a, 1); lt = (r0.top - outer.el.getBoundingClientRect().top) / sOuter; }
    else lt = r0.top;
    const frac = lt - Math.round(lt);
    const rel = (yDev - tRect.top) / scale;
    const delta = baselineSnapDelta(frac, rel);
    if (!delta || Math.abs(delta) > 0.5) continue;
    measured.push({ el, cs, delta });
  }
  let n = 0;
  for (const { el, cs, delta } of measured) {
    el.setAttribute(A_BS, JSON.stringify({ p: el.style.position, t: el.style.top }));
    if (cs.position === 'static') el.style.position = 'relative';
    const top = cs.position === 'static' || cs.top === 'auto' ? 0 : px(cs.top) ?? 0;
    el.style.top = `${top + delta}px`;
    n++;
  }
  return n;
}

// ---- 2. masks under a scaled ancestor ----------------------------------------------------------------------------------------------------------------
/** The uniform scale the element sits under (ancestors and itself); 1 when there is none or the transforms rotate / skew / scale unevenly. */
export function maskScaleFor(el) {
  if (!el || typeof DOMMatrix === 'undefined') return 1;
  let s = 1;
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const m = matrixOf(getComputedStyle(n));
    if (!m) continue;
    if (Math.abs(m.b) > 1e-6 || Math.abs(m.c) > 1e-6 || Math.abs(m.a - m.d) > 1e-4) return 1;
    s *= m.a;
  }
  return Number.isFinite(s) && s > 0 ? s : 1;
}

/** Size of the canvas a mask baked at w x h needs under scale S (S > 1 only: for S < 1 the renderer's rectangle is smaller than the layer, nothing to do). */
// Validated range: S = 1.2 (mg:aa69b6e7, fixed) and standalone probes at 1.2 / 2. mg:b30d07d4 (S = 2.13, mask on an overflow:hidden flex box that grows) is drawn
// correctly WITHOUT the correction and is cut to 1/S of its width with it (4213 px, parity .37), so the correction is limited to S <= 1.5 until that is understood.
export function maskCanvasSize(w, h, S) {
  if (!(S > 1.005 && S <= 1.5)) return null;
  const cw = Math.ceil(w * S), ch = Math.ceil(h * S);
  return cw * ch > 8192 * 8192 || cw > 16384 || ch > 16384 ? null : { cw, ch };
}

/** `canvas.toDataURL('image/png')` for a mask baked for a box of w x h, corrected for the scale the element sits under. */
export function maskCanvasUrl(el, canvas, w, h, doc = typeof document !== 'undefined' ? document : null) {
  const plain = () => canvas.toDataURL('image/png');
  if (!doc || !(w > 0 && h > 0)) return plain();
  const size = maskCanvasSize(w, h, maskScaleFor(el));
  if (!size) return plain();
  const c2 = doc.createElement('canvas'); c2.width = size.cw; c2.height = size.ch;
  const g = c2.getContext('2d'); if (!g) return plain();
  g.drawImage(canvas, 0, 0, w, h);
  return c2.toDataURL('image/png');
}

// ---- 3. backdrop picture under a scaled glass element ------------------------------------------------------------------------------------------------
/** The nearest ancestor of `el` (below `root`) that is a backdrop root (same test as renderCompatFinal14.backdropRootOf), else `root`. */
function backdropRootLike(el, root) {
  for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
    const c = getComputedStyle(p);
    if (parseFloat(c.opacity) < 1 || (c.filter && c.filter !== 'none') || (c.clipPath && c.clipPath !== 'none') || (c.maskImage && c.maskImage !== 'none') || (c.mixBlendMode && c.mixBlendMode !== 'normal') || (c.backdropFilter && c.backdropFilter !== 'none')) return p;
  }
  return root;
}

/** Scale factor and offset fix for one wrapper: `k` = backdrop-root scale / wrapper scale, null when they are the same. */
export function backdropScaleFix(srcScale, wrapScale) {
  if (!(srcScale > 0 && wrapScale > 0) || Math.abs(srcScale - wrapScale) < 0.003 * srcScale) return null;
  return { k: srcScale / wrapScale };
}

export function applyBackdropScaleCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  let n = 0;
  for (const wrap of root.querySelectorAll(`[${A_BD_WRAP}]`)) {
    if (wrap.hasAttribute(A_BD_FIX) || wrap.namespaceURI === SVGNS) continue;
    wrap.setAttribute(A_BD_FIX, '');
    const el = wrap.nextElementSibling;
    const inner = wrap.firstElementChild, clone = inner && inner.firstElementChild;
    if (!el || !el.hasAttribute(A_BD_ORIG) || !inner || !clone) continue;
    const src = backdropRootLike(el, root);
    const fix = backdropScaleFix(numScale(src), numScale(wrap));
    if (!fix) continue;
    const sw = numScale(wrap), er = el.getBoundingClientRect(), rr = src.getBoundingClientRect();
    Object.assign(inner.style, {
      left: `${(rr.left - er.left) / sw}px`, top: `${(rr.top - er.top) / sw}px`,
      width: `${src.offsetWidth * fix.k}px`, height: `${src.offsetHeight * fix.k}px`,
    });
    Object.assign(clone.style, { transform: `scale(${fix.k})`, transformOrigin: '0 0' });
    n++;
  }
  return n;
}

/** All of the above, called at the end of applyRenderCompatFinal14. */
export function applyRenderCompatFinal20(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!root) return 0;
  return applyBackdropScaleCompat(root, doc) + applyTextBaselineSnapCompat(root, doc);
}
