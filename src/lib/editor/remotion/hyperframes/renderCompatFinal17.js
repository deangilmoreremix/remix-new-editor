// Slice final17: render-time compat for the web renderer (@remotion/web-renderer), additive to renderCompat.js / renderCompatFinal14.js. Everything here runs while
// RENDERING only (one call at the end of applyRenderCompatFinal14), so the live preview markup and behaviour are untouched. Every pass first gives back what an
// earlier pass changed, so it can run after every commit.
//
//  1. applyBackdropClipCompat   Chrome reads the backdrop of a `backdrop-filter` element WITHOUT the `clip-path` of the layers under it (rui:frosted-glass-wipe:
//                               the arriving scene is clipped to 50 % but the glass panel shows it up to the panel's far edge). The backdrop clones made by
//                               applyBackdropFilterCompat get their clip-paths removed; the real layers outside the panel keep theirs.
//  2. applyMaskOverflowCompat   an element with BOTH a mask-image and overflow hidden is drawn by the renderer hard-edged (no fade) and 3 css px in from the top
//                               and left (mg:b30d07d4 lower-third). When its content fits, `overflow: visible` is used for the pass (nothing to clip).
//  3. applyObjectPositionCompat the renderer ignores `object-position` (always 50 % 50 %): mg:a2abdfc4's portrait (`cover`, `center 15%`) sat 15 to 20 px off. The
//                               picture is drawn with the right fit and position into a canvas the size of the box and shown instead of the source.
//  5. applyTabularPunctCompat  Inter's `tnum` also changes the advance of . , : ; - + = < > ( ) [ ] { } (period 684 -> 550 units at weight 700), but the digit cells of
//                               applyTabularNumsCompat leave them proportional, so everything after a "." sat 1 to 3 px off (rui:donut-chart "7.6K"). Each such
//                               character gets a cell of the width the browser measures with the feature on (the glyphs are the same shapes, centred in the cell).
//  4. applyGooFilterCompat      `filter: url(#goo)` (feGaussianBlur + feColorMatrix alpha threshold, rui:liquid-text-morph) is not resolved by the renderer. The text
//                               under it is drawn into a canvas, blurred with the canvas blur, thresholded the way the matrix says, and shown as a picture.

const SVGNS = 'http://www.w3.org/2000/svg';
const A_BDW = 'data-hf14-bd', A_CLIP = 'data-hf17-clip';
const A_MO = 'data-hf17-mo';
const A_OP = 'data-hf17-op';
const A_GOO = 'data-hf17-goo', A_GOO_EL = 'data-hf17-goo-el', A_GOO_C = 'data-hf17-goo-c';

const numScale = (el) => { const r = el.getBoundingClientRect(); return el.offsetWidth > 0 && r.width > 0 ? r.width / el.offsetWidth : 1; };
const filterUrlId = (value) => { const m = /^url\(\s*["']?[^"')#]*#([^"')]+)["']?\s*\)$/.exec(String(value || '').trim()); return m ? m[1] : null; };
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

// ---- 1. backdrop clones without clip-path -------------------------------------------------------------------------------------------------------------
/** Sets `clip-path: none` on the clone's elements that have one (inline or from a rule). Returns how many were changed. */
export function stripClipPaths(clone, getCS = (e) => getComputedStyle(e)) {
  let n = 0;
  for (const x of [clone, ...clone.querySelectorAll('*')]) {
    if (!x.style || x.namespaceURI === SVGNS) continue;
    const inline = x.style.clipPath || x.style.getPropertyValue('clip-path');
    let has = !!inline && inline !== 'none';
    if (!has) { try { const c = getCS(x).clipPath; has = !!c && c !== 'none'; } catch { /* no layout */ } }
    if (has) { x.style.setProperty('clip-path', 'none'); x.style.setProperty('-webkit-clip-path', 'none'); n++; }
  }
  return n;
}

export function applyBackdropClipCompat(root) {
  if (!root) return 0;
  let n = 0;
  for (const w of root.querySelectorAll(`[${A_BDW}]`)) {
    if (w.hasAttribute(A_CLIP)) continue;
    n += stripClipPaths(w);
    w.setAttribute(A_CLIP, '');
  }
  return n;
}

// ---- 2. mask-image + overflow hidden -------------------------------------------------------------------------------------------------------------------
/** True when an element with a mask and a clipping overflow can safely draw with overflow visible: no rounded corners and the content fits. */
export function overflowCanBeVisible({ overflowX, overflowY, radii, scrollW, clientW, scrollH, clientH }) {
  const clips = (v) => v === 'hidden' || v === 'clip';
  if (!clips(overflowX) && !clips(overflowY)) return false;
  if (radii.some((r) => parseFloat(r) > 0)) return false;
  return scrollW <= clientW + 1 && scrollH <= clientH + 1;
}

export function applyMaskOverflowCompat(root) {
  if (!root) return 0;
  for (const el of [root, ...root.querySelectorAll(`[${A_MO}]`)]) {
    if (!el.hasAttribute || !el.hasAttribute(A_MO)) continue;
    const o = JSON.parse(el.getAttribute(A_MO)); el.style.overflow = o.o; el.style.overflowX = o.x; el.style.overflowY = o.y; el.removeAttribute(A_MO);
  }
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.namespaceURI === SVGNS) continue;
    const cs = getComputedStyle(el);
    const m = cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : cs.webkitMaskImage;
    if (!m || m === 'none') continue;
    const ok = overflowCanBeVisible({
      overflowX: cs.overflowX, overflowY: cs.overflowY,
      radii: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius],
      scrollW: el.scrollWidth, clientW: el.clientWidth, scrollH: el.scrollHeight, clientH: el.clientHeight,
    });
    if (!ok) continue;
    el.setAttribute(A_MO, JSON.stringify({ o: el.style.overflow, x: el.style.overflowX, y: el.style.overflowY }));
    el.style.overflow = 'visible'; n++;
  }
  return n;
}

// ---- 3. object-position --------------------------------------------------------------------------------------------------------------------------------
/** A computed `object-position` ("50% 15%", "10px 20px", "left top") -> [{ pct, px }, { pct, px }]; null when unparsable. */
export function parseObjectPosition(value) {
  const t = String(value || '50% 50%').trim().split(/\s+/);
  const one = (s, axis) => {
    if (s === 'left' || s === 'top') return { pct: 0 };
    if (s === 'right' || s === 'bottom') return { pct: 1 };
    if (s === 'center') return { pct: 0.5 };
    const m = /^(-?[\d.]+)(%|px)$/.exec(s);
    if (!m) return null;
    return m[2] === '%' ? { pct: parseFloat(m[1]) / 100 } : { px: parseFloat(m[1]) };
  };
  if (t.length === 1) t.push('50%');
  const x = one(t[0]), y = one(t[1]);
  return x && y ? [x, y] : null;
}

/** Where `object-fit` puts the picture inside a w x h box: { dw, dh, ox, oy } (the picture's drawn size and its offset from the box's top left), or null for fill. */
export function objectFitRect(fit, pos, w, h, nw, nh) {
  if (!(w > 0 && h > 0 && nw > 0 && nh > 0)) return null;
  let s;
  if (fit === 'cover') s = Math.max(w / nw, h / nh);
  else if (fit === 'contain') s = Math.min(w / nw, h / nh);
  else if (fit === 'none') s = 1;
  else if (fit === 'scale-down') s = Math.min(1, Math.min(w / nw, h / nh));
  else return null;
  const dw = nw * s, dh = nh * s;
  const at = (p, space) => (p.px !== undefined ? p.px : space * p.pct);
  return { dw, dh, ox: at(pos[0], w - dw), oy: at(pos[1], h - dh) };
}

const OP_STATE = new WeakMap();

export function applyObjectPositionCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  let n = 0;
  for (const img of root.querySelectorAll('img')) {
    const st = OP_STATE.get(img);
    const mine = st && img.getAttribute('src') === st.baked;
    if (!mine && st && img.hasAttribute(A_OP)) { img.style.objectFit = st.fit; img.style.objectPosition = st.pos; img.removeAttribute(A_OP); OP_STATE.delete(img); } // the source changed under us: give the authored values back
    const cs = getComputedStyle(img);
    const fit = mine ? st.fit : cs.objectFit, posV = mine ? st.pos : cs.objectPosition;
    if (!mine && fit === 'fill') continue;
    const pos = parseObjectPosition(posV);
    if (!pos) continue;
    if (!mine && pos[0].pct === 0.5 && pos[1].pct === 0.5) continue; // the renderer's own default is right
    const w = img.clientWidth, h = img.clientHeight;
    if (!(w > 0 && h > 0)) continue;
    const src = mine ? st.src : img.currentSrc || img.src;
    let source = mine ? st.source : null;
    if (!mine) {
      if (!(img.complete && img.naturalWidth > 0)) continue;
      source = doc.createElement('canvas'); source.width = img.naturalWidth; source.height = img.naturalHeight;
      if (source.width * source.height > 4096 * 4096) continue;
      const sg = source.getContext('2d'); if (!sg) continue;
      try { sg.drawImage(img, 0, 0); sg.getImageData(0, 0, 1, 1); } catch { continue; } // a tainted picture cannot be read back: leave it
    }
    const nw = source.width, nh = source.height;
    const r = objectFitRect(fit, pos, w, h, nw, nh);
    if (!r) continue;
    const key = `${src}|${fit}|${posV}|${w}x${h}`;
    if (mine && st.key === key) { n++; continue; }
    const k = Math.max(1, Math.min(2, nw / r.dw));
    const c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d'); if (!g) continue;
    g.imageSmoothingQuality = 'high';
    g.drawImage(source, r.ox * k, r.oy * k, r.dw * k, r.dh * k);
    let url; try { url = c.toDataURL('image/png'); } catch { continue; }
    OP_STATE.set(img, { src, source, fit, pos: posV, baked: url, key });
    img.setAttribute(A_OP, '1'); img.src = url; img.style.objectFit = 'fill'; img.style.objectPosition = '50% 50%'; n++;
  }
  return n;
}

// ---- 4. goo filter (feGaussianBlur + alpha feColorMatrix) -----------------------------------------------------------------------------------------------
/** The goo parameters of a <filter> element ({ std, k, b }: blur sigma and alpha' = k * alpha + b), or null when it is anything else. */
export function parseGooFilter(fe) {
  if (!fe || fe.localName !== 'filter') return null;
  const kids = [...fe.children];
  if (kids.length !== 2 || kids[0].localName !== 'feGaussianBlur' || kids[1].localName !== 'feColorMatrix') return null;
  const sd = String(kids[0].getAttribute('stdDeviation') || '').trim().split(/[\s,]+/).map(Number);
  if (!sd.length || sd.some((x) => !Number.isFinite(x)) || (sd.length > 1 && sd[0] !== sd[1])) return null;
  const cm = kids[1]; if ((cm.getAttribute('type') || 'matrix') !== 'matrix') return null;
  const v = String(cm.getAttribute('values') || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (v.length !== 20 || v.some((x) => !Number.isFinite(x))) return null;
  const ident = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0];
  if (ident.some((x, i) => Math.abs(v[i] - x) > 1e-6)) return null;
  if (Math.abs(v[15]) > 1e-6 || Math.abs(v[16]) > 1e-6 || Math.abs(v[17]) > 1e-6) return null;
  return { std: sd[0], k: v[18], b: v[19] };
}

/** In place: alpha' = clamp(k * alpha + b) on RGBA bytes (the feColorMatrix alpha row), colour untouched. */
export function thresholdAlpha(data, k, b) {
  for (let i = 3; i < data.length; i += 4) data[i] = Math.round(clamp01(k * (data[i] / 255) + b) * 255);
  return data;
}

const gooLeaves = (el) => {
  const out = [];
  const tw = el.ownerDocument.createTreeWalker(el, 4); // SHOW_TEXT
  for (let t = tw.nextNode(); t; t = tw.nextNode()) if (t.parentElement && t.data.trim() && !t.parentElement.closest('svg')) out.push(t);
  return out;
};

export function applyGooFilterCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  for (const img of [...root.querySelectorAll(`[${A_GOO}]`)]) img.remove();
  for (const el of [root, ...root.querySelectorAll(`[${A_GOO_C}]`)]) {
    if (!el.hasAttribute || !el.hasAttribute(A_GOO_C)) continue;
    el.style.color = el.getAttribute(A_GOO_C); el.removeAttribute(A_GOO_C);
  }
  for (const el of [root, ...root.querySelectorAll(`[${A_GOO_EL}]`)]) {
    if (!el.hasAttribute || !el.hasAttribute(A_GOO_EL)) continue;
    const o = JSON.parse(el.getAttribute(A_GOO_EL)); el.style.filter = o.f; if (o.p !== null) el.style.position = o.p; el.removeAttribute(A_GOO_EL);
  }
  let n = 0;
  const jobs = [];
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.namespaceURI === SVGNS) continue;
    const id = filterUrlId(getComputedStyle(el).filter); if (!id) continue;
    const goo = parseGooFilter(doc.getElementById(id)); if (!goo) continue;
    if (!(el.offsetWidth > 0 && el.offsetHeight > 0)) continue;
    jobs.push({ el, goo });
  }
  for (const { el, goo } of jobs) {
    const f = numScale(el), er = el.getBoundingClientRect();
    const items = [];
    for (const t of gooLeaves(el)) {
      const pe = t.parentElement, cs = getComputedStyle(pe);
      const rg = doc.createRange(); rg.selectNodeContents(t); const rr = rg.getBoundingClientRect();
      if (!(rr.width > 0 && rr.height > 0)) continue;
      let op = 1; for (let p = pe; p && p !== el; p = p.parentElement) op *= parseFloat(getComputedStyle(p).opacity);
      if (!(op > 0)) continue;
      let text = t.data; if (!/^pre/.test(cs.whiteSpace)) text = text.replace(/\s+/g, ' ');
      if (cs.textTransform === 'uppercase') text = text.toUpperCase(); else if (cs.textTransform === 'lowercase') text = text.toLowerCase();
      items.push({ pe, cs, rr, op, text, font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, ls: cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing, color: cs.color });
    }
    if (!items.length) continue;
    const sigma = goo.std * f; // page pixels
    const pad = Math.ceil(sigma * 3) + 2;
    const L = Math.min(...items.map((i) => i.rr.left)) - pad, T = Math.min(...items.map((i) => i.rr.top)) - pad;
    const R = Math.max(...items.map((i) => i.rr.right)) + pad, B = Math.max(...items.map((i) => i.rr.bottom)) + pad;
    const D = 2, cw = Math.ceil((R - L) * D), ch = Math.ceil((B - T) * D);
    if (!(cw > 0 && ch > 0) || cw * ch > 4096 * 4096) continue;
    const c1 = doc.createElement('canvas'); c1.width = cw; c1.height = ch;
    const g1 = c1.getContext('2d'); if (!g1) continue;
    for (const it of items) {
      g1.save();
      g1.font = it.font; try { g1.letterSpacing = it.ls; } catch { /* older canvas */ }
      g1.textBaseline = 'alphabetic';
      const m = g1.measureText(it.text);
      const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent, desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
      if (!(m.width > 0 && asc + desc > 0)) { g1.restore(); continue; }
      g1.translate((it.rr.left - L) * D, (it.rr.top - T) * D);
      g1.scale((it.rr.width * D) / m.width, (it.rr.height * D) / (asc + desc));
      g1.globalAlpha = it.op; g1.fillStyle = it.color; g1.fillText(it.text, 0, asc);
      g1.restore();
    }
    const c2 = doc.createElement('canvas'); c2.width = cw; c2.height = ch;
    const g2 = c2.getContext('2d'); if (!g2) continue;
    g2.filter = `blur(${(sigma * D).toFixed(3)}px)`; g2.drawImage(c1, 0, 0); g2.filter = 'none';
    let url;
    try { const id = g2.getImageData(0, 0, cw, ch); thresholdAlpha(id.data, goo.k, goo.b); g2.putImageData(id, 0, 0); url = c2.toDataURL('image/png'); } catch { continue; }
    const cs0 = getComputedStyle(el);
    el.setAttribute(A_GOO_EL, JSON.stringify({ f: el.style.filter, p: cs0.position === 'static' ? el.style.position : null }));
    el.style.filter = 'none'; if (cs0.position === 'static') el.style.position = 'relative';
    for (const it of items) { if (!it.pe.hasAttribute(A_GOO_C)) { it.pe.setAttribute(A_GOO_C, it.pe.style.color); it.pe.style.color = 'transparent'; } }
    const img = doc.createElement('img'); img.setAttribute(A_GOO, ''); img.setAttribute('aria-hidden', 'true'); img.alt = ''; img.src = url;
    Object.assign(img.style, {
      position: 'absolute', left: `${(L - er.left) / f - el.clientLeft}px`, top: `${(T - er.top) / f - el.clientTop}px`, width: `${(R - L) / f}px`, height: `${(B - T) / f}px`,
      maxWidth: 'none', pointerEvents: 'none', margin: '0', padding: '0',
    });
    el.appendChild(img); n++;
  }
  return n;
}

// ---- 5. tabular punctuation -------------------------------------------------------------------------------------------------------------------------------
export const TNUM_PUNCT = /[.,:;\-+=<>()[\]{}]/;

/** Splits a text run into [{ text, punct }] pieces so each tnum punctuation character can get its own cell. */
export function splitTabularRun(run) {
  const out = []; let cur = '';
  for (const ch of run) { if (TNUM_PUNCT.test(ch)) { if (cur) { out.push({ text: cur, punct: false }); cur = ''; } out.push({ text: ch, punct: true }); } else cur += ch; }
  if (cur) out.push({ text: cur, punct: false });
  return out;
}

const A_PC = 'data-hf17-pc';
const letterSpacingPx = (el) => { const v = parseFloat(getComputedStyle(el).letterSpacing); return Number.isFinite(v) ? v : 0; }; // computed lengths are css px, unscaled
const hasTnum = (cs) => /tabular-nums/.test(cs.fontVariantNumeric || '') || /["']tnum["']/.test(cs.fontFeatureSettings || '');

/** The punctuation cells for one text run (the replacement nodes), measured on `host` (whose font and feature settings are the run's). */
function punctNodes(run, host, doc, widthOf, ls = 0) {
  const frag = doc.createDocumentFragment();
  for (const piece of splitTabularRun(run)) {
    if (!piece.punct) { frag.appendChild(doc.createTextNode(piece.text)); continue; }
    const w = widthOf(piece.text, true);
    if (!(w > 0)) { frag.appendChild(doc.createTextNode(piece.text)); continue; }
    const adv = widthOf(piece.text, false); // the proportional glyph is centred in the cell by a (possibly negative) margin: text-align cannot centre an overflowing box
    const c = doc.createElement('span'), inner = doc.createElement('span'); inner.textContent = piece.text;
    inner.style.cssText = `display:inline-block;letter-spacing:0;white-space:pre;font-variant-numeric:normal;font-feature-settings:normal;margin-left:${((w - adv) / 2).toFixed(3)}px;`;
    c.style.cssText = `display:inline-block;box-sizing:border-box;width:${w.toFixed(3)}px;padding-right:${ls}px;text-align:left;letter-spacing:0;white-space:pre;font-variant-numeric:normal;font-feature-settings:normal;`;
    c.appendChild(inner); frag.appendChild(c);
  }
  return frag;
}

const measurer = (el, doc) => {
  const cs = getComputedStyle(el), sc = numScale(el);
  return (ch, tnum = true) => {
    const m = doc.createElement('span');
    m.style.cssText = 'position:absolute;left:-9999px;top:0;white-space:pre;';
    m.style.letterSpacing = cs.letterSpacing; // the browser's advance of a glyph includes the letter-spacing that follows it
    m.style.font = cs.font; m.style.fontVariantNumeric = tnum ? 'tabular-nums' : 'normal'; // (the `font` shorthand resets the variant, so it comes after)
    m.textContent = ch; el.appendChild(m);
    const w = m.getBoundingClientRect().width / (sc || 1); m.remove(); return w;
  };
};

export function applyTabularPunctCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  for (const w of [...root.querySelectorAll(`[${A_PC}]`)]) { if (w.__hf17T && w.parentNode) w.parentNode.insertBefore(w.__hf17T, w); w.remove(); } // give back
  let n = 0;
  // (a) the runs between digit cells that applyTabularNumsCompat made
  for (const wrap of root.querySelectorAll('[data-hf-tn]')) {
    const el = wrap.parentElement;
    if (!el || !el.hasAttribute('data-hf-tn-el') || wrap.hasAttribute('data-hf17-punct')) continue;
    const kids = [...wrap.childNodes].filter((k) => k.nodeType === 3 && TNUM_PUNCT.test(k.data));
    if (!kids.length) continue;
    const widthOf = measurer(el, doc), ls = letterSpacingPx(el);
    for (const k of kids) wrap.replaceChild(punctNodes(k.data, el, doc, widthOf, ls), k);
    wrap.setAttribute('data-hf17-punct', ''); n++;
  }
  // (a2) the digit cells of applyTabularNumsCompat are as wide as the browser's advance, which INCLUDES the letter-spacing after the glyph, and centre the glyph in
  //      all of it: with `letter-spacing: 0.04em` every digit sat half the spacing to the right (rui:slot-roll). The spacing goes back to the end of the cell.
  for (const wrap of root.querySelectorAll('[data-hf-tn]')) {
    const el = wrap.parentElement;
    if (!el || wrap.hasAttribute('data-hf17-ls')) continue;
    wrap.setAttribute('data-hf17-ls', '');
    const ls = letterSpacingPx(el);
    if (!ls) continue;
    for (const c of wrap.children) { if (c.style && c.style.display === 'inline-block' && c.style.width && !c.hasAttribute(A_PC)) { c.style.boxSizing = 'border-box'; if (!c.style.paddingRight) c.style.paddingRight = `${ls}px`; n++; } }
  }
  // (b) text nodes WITHOUT digits under a tabular-nums element (a lone "," or ":" in its own slot: rui:counter's group separator)
  const jobs = [];
  for (const el of root.querySelectorAll('*')) {
    if (el.namespaceURI === SVGNS || el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.hasAttribute(A_PC) || el.hasAttribute('data-hf-tn')) continue;
    const kids = [...el.childNodes].filter((k) => k.nodeType === 3 && TNUM_PUNCT.test(k.data) && !/[0-9]/.test(k.data));
    if (!kids.length || !hasTnum(getComputedStyle(el))) continue;
    jobs.push({ el, kids, widthOf: measurer(el, doc) });
  }
  for (const { el, kids, widthOf } of jobs) {
    for (const k of kids) {
      const w = doc.createElement('span'); w.setAttribute(A_PC, ''); w.__hf17T = k;
      w.appendChild(punctNodes(k.data, el, doc, widthOf, letterSpacingPx(el)));
      el.insertBefore(w, k); el.removeChild(k); n++;
    }
  }
  return n;
}

/** All of the above, called at the end of applyRenderCompatFinal14 (after the backdrop wrappers exist). */
export function applyRenderCompatFinal17(root, doc = typeof document !== 'undefined' ? document : null) {
  return applyBackdropClipCompat(root) + applyMaskOverflowCompat(root) + applyObjectPositionCompat(root, doc) + applyGooFilterCompat(root, doc) + applyTabularPunctCompat(root, doc);
}
