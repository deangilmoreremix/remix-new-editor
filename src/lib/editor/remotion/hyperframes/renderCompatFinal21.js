// Slice final26: render-time compat for the web renderer (@remotion/web-renderer), additive to renderCompatFinal20.js. Runs while RENDERING only (one call at the
// end of applyRenderCompatFinal20, plus `registerMaskImage` from setMask), so the live preview markup and behaviour are untouched. Every DOM pass first gives back
// what an earlier pass changed.
//
//  1. applyTextShadowReachCompat  a text element that is drawn in a precomposed layer (filter, mask, blend mode, opacity group) is cut at the layer's rectangle, and
//                                 that rectangle is the biggest bounding rect of the subtree plus its BOX-shadows: neither the reach of a `text-shadow` nor the halo of a
//                                 child's `filter: blur()` is counted. A big glow (mg:53dd0f34: `text-shadow: 0 0 40px, 0 0 80px, 0 0 140px` on 300 px digits) came out
//                                 with a hard rectangular edge at the text box (export 3360 px different from the preview at 2.4 s). applyTextShadowCompat turns each
//                                 shadow layer into a blurred copy `[data-hf-ts-copy]` inside the element, and that copy's halo is what is cut. The copy (or, for text that
//                                 keeps its text-shadow, the element) gets a fully transparent extra `box-shadow` as wide as the halo: it draws nothing, but enlarges the
//                                 layer rectangle. No layout change.
//  2. maskImageGuard              the renderer fills a mask image into its layer with `destination-in` and a rectangle in LAYER PIXELS (maskRect * layerScale), but
//                                 it does not reset the canvas transform first. When the layer's content included an `<svg>` or a rounded `overflow:hidden` child the
//                                 canvas transform is left at scale(layerScale), so the mask is drawn layerScale times too large (probe: a 300 x 100 mask under
//                                 `scale(1.5)`: drawImage(mask, 5, 5, 450, 150) with ctm scale 1.5 on a 460 x 160 layer; with a text-only or plain child the ctm is the
//                                 identity and the mask is exact, at every scale 0.5 to 2.13). The old fix (final20: bake the mask S times larger) was right for the
//                                 svg case only and wrong for the plain case (mg:b30d07d4, S = 2.13), which is why it was limited to S <= 1.5 and could not handle
//                                 S < 1. The guard puts the identity transform back for exactly the draws that are the renderer's own mask fills: `destination-in`
//                                 drawImage of an image whose pixel size is the size of a mask this module registered (every PNG written by setMask), on an
//                                 OffscreenCanvas 2D context (the renderer's layers). Idempotent; installed on first registration.
//
// Findings without a code change (probed, see docs/remotion-upgrade/slice-final26.md): hw-title (the renderer draws one `fillText` per word, a Caveat run drawn as
// one string equals the DOM exactly, per word it does not because the font's contextual alternates span the word boundary) and the `auto` vs `geometricPrecision`
// canvas raster of hinted TrueType text.

const A_TS = 'data-hf21-ts';
export const MAX_REACH_ELEMENTS = 24;
const XHTML = 'http://www.w3.org/1999/xhtml';

// ---- 1. text-shadow reach --------------------------------------------------------------------------------------------------------------------------------
function splitTopLevel(v) {
  const out = []; let depth = 0, cur = '';
  for (const ch of v) {
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/** Largest distance (px) a computed `text-shadow` list reaches beyond the glyphs: max over shadows of max(|x|, |y|) + blur. 0 for none / unparsable. */
export function textShadowReach(value) {
  if (!value || value === 'none') return 0;
  let reach = 0;
  for (const part of splitTopLevel(value)) {
    const nums = (part.replace(/rgba?\([^)]*\)|hsla?\([^)]*\)|color\([^)]*\)/gi, ' ').match(/-?\d*\.?\d+(?:px)?/g) || []).map(parseFloat);
    if (nums.length < 2) continue;
    const [x, y, blur = 0] = nums;
    if (![x, y, blur].every(Number.isFinite)) continue;
    reach = Math.max(reach, Math.max(Math.abs(x), Math.abs(y)) + Math.max(0, blur));
  }
  return reach;
}

/** Reach (px) of the halo of a text-shadow copy: its offset plus three sigma of its `filter: blur()` (the copy is translated by `translate(x, y)`). */
export function blurCopyReach(el) {
  const f = /blur\(\s*(-?\d*\.?\d+)px\s*\)/.exec(el.style.filter || '');
  const t = /translate\(\s*(-?\d*\.?\d+)px\s*,\s*(-?\d*\.?\d+)px\s*\)/.exec(el.style.transform || '');
  const sigma = f ? parseFloat(f[1]) : 0;
  const off = t ? Math.max(Math.abs(parseFloat(t[1])), Math.abs(parseFloat(t[2]))) : 0;
  return sigma > 0 ? off + 3 * sigma : 0;
}

function undoTextShadowReach(root) {
  for (const el of [root, ...root.querySelectorAll(`[${A_TS}]`)]) {
    if (!el.hasAttribute || !el.hasAttribute(A_TS)) continue;
    el.style.boxShadow = el.getAttribute(A_TS);
    el.removeAttribute(A_TS);
  }
}

/** Gives every HTML element with its own text and a text-shadow a transparent box-shadow as wide as the text-shadow reach. Returns how many. */
export function applyTextShadowReachCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  undoTextShadowReach(root);
  const jobs = [];
  for (const el of root.querySelectorAll('*')) {
    if (el.namespaceURI !== XHTML) continue;
    if (el.hasAttribute('data-hf-ts-copy')) { // a blurred, offset copy of a text-shadow layer (applyTextShadowCompat)
      const reach = blurCopyReach(el);
      if (reach > 0) jobs.push({ el, reach, shadow: getComputedStyle(el).boxShadow });
      continue;
    }
    let own = false;
    for (const c of el.childNodes) if (c.nodeType === 3 && /\S/.test(c.nodeValue)) { own = true; break; }
    if (!own) continue;
    const cs = getComputedStyle(el);
    const reach = textShadowReach(cs.textShadow);
    if (reach <= 0) continue;
    jobs.push({ el, reach, shadow: cs.boxShadow });
  }
  // A transparent box-shadow is still drawn (blurred) by the renderer: tpl:rve:matrix-rain (hundreds of glowing characters, already 340 s) ran past 560 s with it.
  // The pass is for the few big glows of a title or counter, so a scene with more than MAX_REACH_ELEMENTS shadowed elements is left to the renderer.
  if (jobs.length > MAX_REACH_ELEMENTS) return 0;
  for (const { el, reach, shadow } of jobs) {
    el.setAttribute(A_TS, el.style.boxShadow || '');
    const extra = `0px 0px ${Math.ceil(reach) + 2}px 0px rgba(0, 0, 0, 0)`;
    el.style.boxShadow = shadow && shadow !== 'none' ? `${shadow}, ${extra}` : extra;
  }
  return jobs.length;
}

// ---- 2. mask draws without the leaked layer transform ----------------------------------------------------------------------------------------------------
const MASK_SIZES = new Set();
let guardInstalled = false;

/** Pixel size of a PNG data URL read from its IHDR (the first 24 bytes), null for anything else. */
export function pngSizeOfDataUrl(url) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]{32})/.exec(url || '');
  if (!m) return null;
  try {
    const bin = globalThis.atob(m[1]);
    if (bin.charCodeAt(1) !== 0x50 || bin.charCodeAt(2) !== 0x4e || bin.charCodeAt(3) !== 0x47) return null;
    const u32 = (o) => ((bin.charCodeAt(o) << 24) | (bin.charCodeAt(o + 1) << 16) | (bin.charCodeAt(o + 2) << 8) | bin.charCodeAt(o + 3)) >>> 0;
    return { w: u32(16), h: u32(20) };
  } catch { return null; }
}

const isIdentity = (m) => m.a === 1 && m.b === 0 && m.c === 0 && m.d === 1 && m.e === 0 && m.f === 0;

/** Wraps a drawImage so that a registered mask fill (`destination-in`) is drawn with the identity transform. Exported for tests. */
export function guardedDrawImage(orig) {
  return function drawImageGuard(img, ...rest) {
    if (this.globalCompositeOperation === 'destination-in' && img && MASK_SIZES.has(`${img.width}x${img.height}`)) {
      const m = this.getTransform();
      if (!isIdentity(m)) {
        this.save();
        this.setTransform(1, 0, 0, 1, 0, 0);
        try { return orig.call(this, img, ...rest); } finally { this.restore(); }
      }
    }
    return orig.call(this, img, ...rest);
  };
}

function installMaskGuard() {
  if (guardInstalled) return;
  guardInstalled = true;
  const C = globalThis.OffscreenCanvasRenderingContext2D;
  if (!C || !C.prototype || typeof C.prototype.drawImage !== 'function') return;
  C.prototype.drawImage = guardedDrawImage(C.prototype.drawImage);
}

/** Called by setMask for every mask image it writes: remembers the PNG's pixel size and installs the guard (once). */
export function registerMaskImage(url) {
  const s = pngSizeOfDataUrl(url);
  if (!s) return false;
  MASK_SIZES.add(`${s.w}x${s.h}`);
  installMaskGuard();
  return true;
}

/** All of the DOM passes above, called at the end of applyRenderCompatFinal20. */
export function applyRenderCompatFinal21(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!root) return 0;
  return applyTextShadowReachCompat(root, doc);
}
