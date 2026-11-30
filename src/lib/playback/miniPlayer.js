/** Geometry for the floating in-app mini-player. Pure so snapping and clamping are testable. */
export const MINI_MARGIN = 16;
export const MINI_MIN_W = 200;
export const MINI_MAX_W = 560;
export const CORNERS = ['tl', 'tr', 'bl', 'br'];

export const clampMiniWidth = (w, vw = Infinity) => Math.max(MINI_MIN_W, Math.min(MINI_MAX_W, Math.min(w, vw - MINI_MARGIN * 2)));

/** Which corner a dropped player is closest to, from its centre. */
export function nearestCorner(left, top, w, h, vw, vh) {
  const cx = left + w / 2; const cy = top + h / 2;
  return `${cy < vh / 2 ? 't' : 'b'}${cx < vw / 2 ? 'l' : 'r'}`;
}

export function cornerPosition(corner, w, h, vw, vh, margin = MINI_MARGIN) {
  const c = CORNERS.includes(corner) ? corner : 'br';
  return {
    left: c[1] === 'l' ? margin : Math.max(margin, vw - w - margin),
    top: c[0] === 't' ? margin : Math.max(margin, vh - h - margin),
  };
}

export function clampPosition(left, top, w, h, vw, vh) {
  return {
    left: Math.max(0, Math.min(left, Math.max(0, vw - w))),
    top: Math.max(0, Math.min(top, Math.max(0, vh - h))),
  };
}
