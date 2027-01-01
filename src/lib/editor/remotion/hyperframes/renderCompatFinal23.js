// Slice final32: render-time compat for the web renderer, additive to renderCompatFinal21.js (one call at the end of applyRenderCompatFinal20). RENDERING only.
//
//  applyReachScopeCompat  renderCompatFinal21 gives EVERY text element with a text-shadow a transparent box-shadow as wide as the shadow, so that a precomposed layer
//                         (filter, mask, opacity group, blend mode) is not cut at the text box. A text element that is NOT in such a layer has no rectangle to be cut at,
//                         and the extra box-shadow only makes the renderer treat it as a box: mg:17a91a44 ("For Wagging Tails", text-shadow, root scale 2.4) went from
//                         PASS (final20 baseline snap) to WEAK, the text 1 to 2 device px off the DOM, 5600 px / 7 % of its drawn area at 1.6 and 2.4 s, once that pass
//                         existed. Re-verified: with the final21 pass removed 0 / 0 px, with it 5605 / 5144 px. The extra shadow is taken off again for a plain element
//                         (not a blurred text-shadow copy `[data-hf-ts-copy]`) that has no ancestor or self with a filter, backdrop-filter, mask, opacity < 1 or blend
//                         mode. The big glows that pass was made for (mg:53dd0f34: copies with `filter: blur()`) are untouched.

const A_TS = 'data-hf21-ts';
const XHTML = 'http://www.w3.org/1999/xhtml';

/** True when painting `el` goes through a precomposed layer: the element or an ancestor (up to `root`) has a filter, backdrop-filter, mask, opacity < 1 or a blend mode. */
export function inPrecomposedLayer(el, root, doc) {
  const view = doc?.defaultView || globalThis;
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const cs = view.getComputedStyle(n);
    const none = (v) => !v || v === 'none';
    if (!none(cs.filter) || !none(cs.backdropFilter) || !none(cs.webkitBackdropFilter) || !none(cs.maskImage) || !none(cs.webkitMaskImage)) return true;
    if (cs.opacity !== '' && Number.isFinite(parseFloat(cs.opacity)) && parseFloat(cs.opacity) < 0.999) return true;
    if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') return true;
    if (n === root) break;
  }
  return false;
}

/** Takes the reach shadow of renderCompatFinal21 off elements that are not in a precomposed layer. Returns how many were restored. */
export function applyReachScopeCompat(root, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !root) return 0;
  let n = 0;
  for (const el of root.querySelectorAll(`[${A_TS}]`)) {
    if (el.namespaceURI !== XHTML || el.hasAttribute('data-hf-ts-copy')) continue;
    if (inPrecomposedLayer(el, root, doc)) continue;
    el.style.boxShadow = el.getAttribute(A_TS) || '';
    el.removeAttribute(A_TS); n++;
  }
  return n;
}

export function applyRenderCompatFinal23(root, doc = typeof document !== 'undefined' ? document : null) {
  return applyReachScopeCompat(root, doc);
}
