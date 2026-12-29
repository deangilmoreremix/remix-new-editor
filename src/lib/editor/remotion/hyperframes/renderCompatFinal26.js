// Slice final41: render-time compat for the web renderer, additive to renderCompatFinal24.js (one call at the end of applyRenderCompatFinal20). RENDERING only.
//
//  applySvgTextContextUnwrap  hw-path-text (645 .. 8208 px against the preview): per-character <tspan>s on a <textPath> lost almost every letter in the export
//                             (only "c", "t", "w" of "come on this wild ..." were drawn, the rest of the line was missing).
//                             Cause (measured: the markup the renderer serialises for the <svg> held `<tspan><span xmlns="http://www.w3.org/1999/xhtml" data-hf22-ctx>o</span></tspan>`,
//                             drawn on its own as an image 578 lit px, with the wrappers taken out 2700): applyTextContextCompat (final22) wraps every text node whose ink changes
//                             with its neighbours (the contextual alternates of Caveat) in an inline HTML <span>. That is meaningful for HTML text, which the renderer draws word by
//                             word on a canvas; an inline <svg> is serialised alone into an IMAGE, where an HTML <span> inside a <tspan> is not SVG text content and its letter is
//                             not drawn. The image is shaped by the browser as a whole run anyway, so nothing is lost by taking the wrapper out again.
//                             Fix: this pass runs right after final22 and unwraps every `[data-hf22-ctx]` that sits inside an <svg>.
//
//  applyRadialLayerOrder      stop-motion-cadence (mismatch 4180 / 14999 / 16402 px): the export drew only a pale vignette, the floor, the four shapes and their shadows
//                             were missing, the preview had them all.
//                             Cause (measured: the DOM of the live export frame replayed in a plain page reproduced it; taking the one `<img data-hf-layer>` out of the
//                             demo's root made every element appear): the demo's `#root { background: radial-gradient(...) }` is rasterised by rasterRadials (BlockClip)
//                             into a PNG <img data-hf-layer> that is PREPENDED to the element (behind its content: the renderer paints in DOM order). applyPaintOrderCompat
//                             (renderCompat) then sorts the out-of-flow children of every element the way a browser paints them, and an absolutely positioned `z-index: auto`
//                             image goes ABOVE the in-flow, non-positioned content that follows it (the mount div): the picture was re-appended after the whole composition and
//                             covered it. paintOrder keeps its own `data-hf-bg` images in front but did not know these.
//                             Fix: this pass runs after applyPaintOrderCompat and puts every rasterRadials layer image (`<img data-hf-layer>` that is a direct child of an
//                             element marked `data-hf-layers`, and not one of the other layer kinds) back in front of its siblings, in the order they had.

const A_CTX = 'data-hf22-ctx';

/** Takes the final22 context wrappers out of inline <svg> text (the text node goes back where the wrapper was). Returns how many wrappers were removed. Re-runnable. */
export function applySvgTextContextUnwrap(root) {
  if (!root || !root.querySelectorAll) return 0;
  let n = 0;
  for (const el of Array.from(root.querySelectorAll(`[${A_CTX}]`))) {
    if (!el.closest || !el.closest('svg')) continue;
    const p = el.parentNode;
    if (!p) continue;
    while (el.firstChild) p.insertBefore(el.firstChild, el);
    p.removeChild(el);
    n++;
  }
  return n;
}

const OTHER_LAYER = ['data-hf-bg', 'data-hf-swarm', 'data-hf-urlbg', 'data-hf-video-frame'];

/** Puts the gradient images rasterRadials prepended back in front of their siblings (see the header). Returns how many images moved. Re-runnable. */
export function applyRadialLayerOrder(root) {
  if (!root || !root.querySelectorAll) return 0;
  let n = 0;
  for (const el of [root, ...root.querySelectorAll('[data-hf-layers]')]) {
    if (!el.hasAttribute || !el.hasAttribute('data-hf-layers')) continue;
    const imgs = [...el.children].filter((c) => c.tagName === 'IMG' && c.hasAttribute('data-hf-layer') && !OTHER_LAYER.some((a) => c.hasAttribute(a)));
    if (!imgs.length) continue;
    const kids = [...el.children].filter((c) => c.tagName !== 'STYLE' && c.tagName !== 'SCRIPT');
    if (imgs.every((im, i) => kids[i] === im)) continue; // already in front
    for (let i = imgs.length - 1; i >= 0; i--) { el.prepend(imgs[i]); n++; }
  }
  return n;
}

/** The final26 render passes (one call). */
export function applyRenderCompatFinal26(root) {
  return applySvgTextContextUnwrap(root) + applyRadialLayerOrder(root);
}
