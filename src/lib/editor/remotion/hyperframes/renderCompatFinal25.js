// Slice final40: render-time compat for the web renderer, additive to renderCompatFinal13/24 (one call at the end of applyRenderCompatFinal13). RENDERING only.
//
//  applyOffFrameGroupCompat  instagram-follow / tiktok-follow lost the dark rounded card (background + shadow) behind the avatar, the text and the button in the export
//                            (the content was drawn, the card was not; WEAK since final5).
//  Cause (measured by capturing the live DOM of frame 24 and replaying it in a plain page, then minimising: harness/final40/): applyOpacityGroupCompat (final13) appends a
//  `mix-blend-mode: multiply` marker to every element whose opacity went below 1 and never removes it. The renderer turns an element with such a child into an isolated
//  group and draws that group into a layer. When the LAYOUT box of that element (offsetLeft / offsetTop, i.e. before any ancestor `transform`) lies completely below or
//  beside the composition frame, the renderer draws the group's children but drops the element's OWN background and shadow. These blocks are authored 1080x1920
//  and scaled down by `transform: scale(0.5625)` into a 1920x1080 frame: the card sits at layout y 1590..1760 of a 1080 high frame, while its visual position is on screen.
//  Minimal repro: a bare card (background + shadow) with the marker, in a `scale(.5625)` wrapper, fails when its layout top is >= the frame height, passes at 1080-40.
//  The same card without the marker, or with the layout box inside the frame, renders fine (probed with card heights, scales, shadows, radii: only the layout position matters).
//  Fix: for a marked element whose layout box is entirely outside the frame, remove the marker (the opacity group is lost, which only matters for overlapping children
//  while the element is faded; the card itself is drawn again). Re-runnable; a marker is never removed from an element whose layout box touches the frame.

const MARKER_ATTR = 'data-hf-opacity-group';
const SCAFFOLD = '[class*="remotion-scaffold"]';

/** The layout box of `el` in the coordinates of `scaffold` (offsetLeft / offsetTop chain: ignores every transform), or null when it cannot be told. */
export function layoutBoxIn(el, scaffold) {
  let x = 0, y = 0, cur = el, guard = 0;
  while (cur && cur !== scaffold && guard++ < 200) {
    if (typeof cur.offsetLeft !== 'number') return null;
    x += cur.offsetLeft; y += cur.offsetTop;
    const p = cur.offsetParent;
    if (!p) return null; // fixed / display:none / detached: unknown
    cur = p;
  }
  if (cur !== scaffold) {
    // the scaffold is not in the offsetParent chain (it is not positioned): measure from it only when it is the chain's last element's container
    return null;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

/** True when the box lies completely outside [0, W] x [0, H]. */
export function boxOutside(b, W, H) {
  return b.y >= H || b.x >= W || b.y + b.h <= 0 || b.x + b.w <= 0;
}

/** Removes the opacity-group marker from elements whose layout box is completely outside the composition frame (see the header). Returns how many were removed. */
export function applyOffFrameGroupCompat(root) {
  if (!root) return 0;
  const scaffold = root.closest?.(SCAFFOLD);
  if (!scaffold) return 0;
  const W = scaffold.clientWidth, H = scaffold.clientHeight;
  if (!(W > 0 && H > 0)) return 0;
  let n = 0;
  for (const m of root.querySelectorAll(`[${MARKER_ATTR}]`)) {
    const host = m.parentElement;
    if (!host) continue;
    const box = layoutBoxIn(host, scaffold);
    if (box && box.w > 0 && box.h > 0 && boxOutside(box, W, H)) { m.remove(); n++; }
  }
  return n;
}

/** All of the above, for applyRenderCompatFinal13 to call after applyOpacityGroupCompat. */
export function applyRenderCompatFinal25(root) {
  return applyOffFrameGroupCompat(root);
}
