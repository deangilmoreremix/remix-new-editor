// Slice final13: render-time compat for the web renderer (@remotion/web-renderer), additive to renderCompat.js. Everything here runs while RENDERING only
// (BlockClip calls applyRenderCompatFinal13 next to applyRenderCompat), so the live preview markup and behaviour are untouched. Every pass is re-runnable.
//
//  1. applyOpacityGroupCompat   an element with opacity < 1 is composited as ONE group (like a browser), not once per descendant. mk-placeholder-grid: a half-faded
//                               cell (white paper + gradient well) showed its white fill through the well (alpha 1.1 to 1.4 of the full colour).
//  2. applySvgVarPaintCompat    `var()` in an SVG fill / stroke (attribute or inline style) paints black in the renderer. magnetic-cursor: the hover plate was a black square.
//  3. applyTabularNumsCompat    `font-variant-numeric: tabular-nums` is not applied by the renderer and its glyph widths / weight come out wrong. Each digit is drawn in a
//                               fixed-width cell measured by the browser.
//  4. applyTextWrapperSpanCompat  stylesheet rules for the tag `span` also style the renderer's own text wrapper span (avatar-group-hover, rgb-glitch-text, tilt-card).

import { applyRenderCompatFinal14 } from './renderCompatFinal14.js';
import { applyRenderCompatFinal25 } from './renderCompatFinal25.js';
const MARKER_ATTR = 'data-hf-opacity-group';
const SKIP_TAGS = /^(svg|path|rect|circle|ellipse|line|polyline|polygon|g|defs|use|image|text|tspan|clippath|mask|lineargradient|radialgradient|stop|filter|style|script|canvas|img|video|audio|i|br|source|link|meta)$/i;

/** True when `el` is (inside) an svg subtree: the renderer composites svg children itself. */
const inSvg = (el) => !!(el.closest && el.closest('svg'));

/** Appends the empty `mix-blend-mode: multiply` 1x1 marker that makes the renderer isolate (and group-composite) an element. Returns true when one was added. */
export function addOpacityGroupMarker(el, doc = el.ownerDocument) {
  if (el.querySelector(`:scope > [${MARKER_ATTR}]`)) return false;
  const m = doc.createElement('i');
  m.setAttribute(MARKER_ATTR, ''); m.setAttribute('aria-hidden', 'true');
  m.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;mix-blend-mode:multiply;pointer-events:none;';
  el.appendChild(m);
  return true;
}

/** Marks every HTML element under `root` (and `root`) whose computed opacity is below 1 and that has something to composite. Returns how many markers were added. */
export function applyOpacityGroupCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (SKIP_TAGS.test(el.tagName) || inSvg(el)) continue;
    const o = parseFloat(getComputedStyle(el).opacity);
    if (!(o < 1) || o === 0) continue;
    if (el.hasAttribute('data-hf-bg') || el.hasAttribute('data-hf-spread-ghost')) continue;
    if (addOpacityGroupMarker(el, doc)) n++;
  }
  return n;
}

// ---- var() in svg paint --------------------------------------------------------------------------------------------------------------------------
const PAINT_PROPS = ['fill', 'stroke', 'stop-color', 'flood-color'];
const camel = (p) => p.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

/** Rewrites `var(...)` paint values of svg shapes to the browser's computed colour. The authored text is remembered (data-hf-var-<prop>) so a changed variable is read again. */
export function applySvgVarPaintCompat(root) {
  if (!root) return 0;
  let n = 0;
  const els = [root, ...root.querySelectorAll('*')].filter((e) => e.namespaceURI === 'http://www.w3.org/2000/svg' && e.tagName.toLowerCase() !== 'svg');
  for (const el of els) {
    for (const prop of PAINT_PROPS) {
      const key = `hfVar${camel(`-${prop}`)}`; // dataset key
      const inline = el.style.getPropertyValue(prop);
      let src = inline || el.getAttribute(prop) || '';
      const out = el.dataset[`${key}Out`];
      if (out !== undefined && inline === out) src = el.dataset[key]; // our own earlier result: the authored text is still the source
      if (!/var\(/.test(src)) { if (out !== undefined && inline !== out) { delete el.dataset[key]; delete el.dataset[`${key}Out`]; } continue; }
      el.style.setProperty(prop, src);
      const resolved = getComputedStyle(el).getPropertyValue(prop);
      if (!resolved || /var\(/.test(resolved)) continue;
      el.style.setProperty(prop, resolved);
      el.dataset[key] = src; el.dataset[`${key}Out`] = el.style.getPropertyValue(prop);
      n++;
    }
  }
  return n;
}

// ---- tabular-nums --------------------------------------------------------------------------------------------------------------------------------
/** The text nodes directly under `el` that hold a digit. */
const digitTextNodes = (el) => [...el.childNodes].filter((c) => c.nodeType === 3 && /\d/.test(c.nodeValue));

/** Replaces each digit of a `font-variant-numeric: tabular-nums` text with an inline-block cell whose width is the tabular advance the browser lays out (letter-spacing included). */
export function applyTabularNumsCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.hasAttribute('data-hf-tnum') || inSvg(el) || /^(script|style)$/i.test(el.tagName)) continue;
    const nodes = digitTextNodes(el);
    if (!nodes.length) continue;
    const cs = getComputedStyle(el);
    if (!/tabular-nums/.test(cs.fontVariantNumeric || '')) continue;
    for (const node of nodes) {
      // one wrapper element (a custom tag no stylesheet rule can match): in a grid / flex parent the cells would otherwise become separate items and stack
      const frag = doc.createElement('hf-n'); frag.setAttribute('data-hf-tnum', ''); frag.style.cssText = 'display:inline-block;white-space:pre;';
      for (const ch of [...node.nodeValue]) {
        if (!/\d/.test(ch)) { frag.appendChild(doc.createTextNode(ch)); continue; }
        // measure the digit with the real (tabular) features; the cell keeps the letter-spacing the author asked for
        const probe = doc.createElement('hf-n');
        probe.textContent = ch; probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;letter-spacing:0;';
        el.appendChild(probe); const w = probe.getBoundingClientRect().width; probe.remove();
        const ls = parseFloat(cs.letterSpacing) || 0;
        const cell = doc.createElement('hf-n');
        cell.setAttribute('data-hf-tnum-cell', ''); cell.textContent = ch;
        cell.style.cssText = `display:inline-block;width:${(w + ls).toFixed(3)}px;text-align:center;letter-spacing:0;font-variant-numeric:normal;white-space:pre;`;
        frag.appendChild(cell);
      }
      node.parentNode.replaceChild(frag, node);
      n++;
    }
  }
  return n;
}

// ---- the renderer's text wrapper <span> ------------------------------------------------------------------------------------------------------------
// @remotion/web-renderer draws a text node by wrapping it in a temporary `<span>` (drawText / the text-node branch of walk-over-node, `index.mjs`) and reading that
// span's computed style. A stylesheet rule written for the TAG `span` (`.group span { display: grid; width: 54px; border: 3px solid #fff; background: ... }`)
// therefore also styles the wrapper of every text node below `.group`: avatar-group-hover drew every avatar twice and without its letter (the wrapper was a second
// 54 px circle), rgb-glitch-text and tilt-card gave the text of a sibling <strong> the look of the <span> (red layer on top, kicker style on the headline).
// Fix: every real span gets `data-hf-sp` and a rule's tag `span` becomes `span[data-hf-sp]`, which the (attribute-less) wrapper cannot match. Same-document sheets
// that live inside the block only; the browser's own layout is unchanged because every real span still matches.
const SPAN_TAG = /(^|[\s>+~,(])span(?![\w-])/g;

/** The selector with every bare tag `span` replaced by `span[data-hf-sp]` (a class, id or attribute that merely contains the word is not touched). */
export function spanSelectorForRenderer(selector) {
  return /data-hf-sp/.test(selector) ? selector : selector.replace(SPAN_TAG, '$1span[data-hf-sp]');
}

function rewriteRules(rules, seen) {
  let n = 0;
  for (const r of rules || []) {
    if (r.selectorText !== undefined && r.style) {
      {
        const next = spanSelectorForRenderer(r.selectorText);
        if (next !== r.selectorText) { try { r.selectorText = next; n++; } catch { /* selector the engine will not take: left as authored */ } }
      }
    } else if (r.cssRules && !/keyframes|font-face/i.test(r.constructor?.name || '')) n += rewriteRules(r.cssRules, seen);
  }
  return n;
}

/** Re-runnable. Returns the number of selectors rewritten plus the spans marked. */
export function applyTextWrapperSpanCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  let n = 0;
  for (const sh of doc.styleSheets) {
    const owner = sh.ownerNode;
    let inside = false; try { inside = !!owner && root.contains(owner); } catch { /* an owner that is not a node of this document */ }
    if (!inside) continue;
    let rules; try { rules = sh.cssRules; } catch { continue; }
    n += rewriteRules(rules);
  }
  for (const sp of [root, ...root.querySelectorAll('span')]) { if (sp.tagName === 'SPAN' && !sp.hasAttribute('data-hf-sp')) { sp.setAttribute('data-hf-sp', ''); n++; } }
  return n;
}

// ---- a fully hidden dashed stroke with round caps ---------------------------------------------------------------------------------------------------
// "Draw-on" paths (`stroke-dasharray: L; stroke-dashoffset: L`) show nothing before they animate. With `stroke-linecap: round` the renderer still paints the cap of
// the empty dash (hw-title: a yellow speck at the far end of the hidden squiggle, absent in the preview). Such a path gets `stroke-opacity: 0` for the pass.
/** Does a stroke with this dash pattern paint anything on a path of length `len`? (pattern values in user units, offset as authored) */
export function dashPaintsAnything(dashes, offset, len) {
  const pat = dashes.length % 2 ? [...dashes, ...dashes] : dashes;
  const period = pat.reduce((a, b) => a + b, 0);
  if (!(period > 0)) return true;
  const steps = 96; // mid-points of 96 slices: the very end of the path (where a hidden draw-on dash only touches it) is not a painted point
  for (let i = 0; i < steps; i++) {
    let p = ((((i + 0.5) / steps) * len + offset) % period + period) % period;
    for (let k = 0; k < pat.length; k++) { if (p < pat[k]) { if (k % 2 === 0) return true; break; } p -= pat[k]; }
  }
  return false;
}

export function applyHiddenDashCompat(root) {
  if (!root) return 0;
  let n = 0;
  for (const el of root.querySelectorAll('path,line,polyline,polygon,circle,ellipse,rect')) {
    if (el.dataset.hfDashHidden !== undefined) { el.style.strokeOpacity = el.dataset.hfDashHidden; delete el.dataset.hfDashHidden; }
    const cs = getComputedStyle(el);
    if (!cs.strokeDasharray || cs.strokeDasharray === 'none' || cs.strokeLinecap === 'butt' || typeof el.getTotalLength !== 'function') continue;
    const dashes = cs.strokeDasharray.split(/[\s,]+/).map(parseFloat).filter((v) => Number.isFinite(v));
    if (!dashes.length) continue;
    let len = 0; try { len = el.getTotalLength(); } catch { continue; }
    if (!(len > 0) || dashPaintsAnything(dashes, parseFloat(cs.strokeDashoffset) || 0, len)) continue;
    el.dataset.hfDashHidden = el.style.strokeOpacity; el.style.strokeOpacity = '0'; n++;
  }
  return n;
}

// ---- visibility: hidden ----------------------------------------------------------------------------------------------------------------------------
// The renderer ignores `visibility: hidden` altogether (probe: a hidden green box and a hidden <img> / <canvas> were painted). code-slice-hero swaps between a flat
// 2D picture (`#csh-flat`) and a WebGL surface (`#csh-stage`) by toggling visibility, so in the export the flat picture stayed on top of the flipping tiles for the
// whole animation. A subtree whose root has an inline `visibility: hidden` becomes `opacity: 0` for the pass (the author's inline opacity is given back first), unless a
// descendant is explicitly visible again (the renderer would then lose that child as well).
export function applyHiddenSubtreeCompat(root) {
  if (!root) return 0;
  const els = [...root.querySelectorAll('*')];
  for (const el of els) {
    if (!el.hasAttribute('data-hf-vis13')) continue;
    if (el.style.opacity === '0') el.style.opacity = el.getAttribute('data-hf-vis13');
    el.removeAttribute('data-hf-vis13');
  }
  let n = 0;
  for (const el of els) {
    if (el.namespaceURI === 'http://www.w3.org/2000/svg' && el.tagName.toLowerCase() !== 'svg') continue;
    // The author's own INLINE choice only: the renderer hides its whole scaffold with `visibility: hidden`, so every computed value inside the page reads `hidden`.
    if (el.style.visibility !== 'hidden' || el.closest('[data-hf-vis13]')) continue;
    if ([...el.querySelectorAll('*')].some((d) => d.style.visibility === 'visible')) continue;
    el.setAttribute('data-hf-vis13', el.style.opacity); el.style.opacity = '0'; n++;
  }
  return n;
}

/** All of the above, for BlockClip to call after applyRenderCompat while rendering. */
export function applyRenderCompatFinal13(root, doc = typeof document !== 'undefined' ? document : null) {
  return applyHiddenSubtreeCompat(root) + applyTextWrapperSpanCompat(root, doc) + applyTabularNumsCompat(root, doc) + applySvgVarPaintCompat(root) + applyHiddenDashCompat(root) + applyOpacityGroupCompat(root, doc) + applyRenderCompatFinal25(root) + applyRenderCompatFinal14(root, doc);
}
