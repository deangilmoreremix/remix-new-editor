// src/lib/recorder/presenterLayout.js
//
// Where the presenter (camera) window sits in a screen + camera take, and what shape it has.
// Pure maths, shared by the live preview (drag, resize, presets) and the final composition
// (composeBoth.jsx). Everything is a fraction of the frame, so the preview and the render agree:
//   size  = width of the window as a fraction of the frame width (it is square)
//   left  = distance of its left edge from the frame's left edge, as a fraction of the width
//   bottom = distance of its bottom edge from the frame's bottom edge, as a fraction of the height

export const SHAPES = [
  { id: 'circle', label: 'Circle', tip: 'Round face bubble', radius: '50%' },
  { id: 'rounded', label: 'Rounded', tip: 'Rounded rectangle camera', radius: 0.1 },
  { id: 'rect', label: 'Square', tip: 'Square-cornered camera', radius: 0 },
];

export const MIN_SIZE = 0.1;
export const MAX_SIZE = 0.5;
export const DEFAULT_SIZE = 0.2;
export const MARGIN = 0.03;

export const shapeId = (s) => (SHAPES.some((x) => x.id === s) ? s : 'circle');

/** Corner radius in px for a window of `size` px, or the string '50%' for a circle. */
export function shapeRadius(shape, size) {
  const sh = SHAPES.find((x) => x.id === shape) || SHAPES[0];
  return typeof sh.radius === 'string' ? sh.radius : Math.round(size * sh.radius);
}

/** Keep the window fully inside the frame and within the size limits. `aspect` = frame width / height. */
export function clampLayout(l = {}, aspect = 16 / 9) {
  const size = Math.max(MIN_SIZE, Math.min(MAX_SIZE, Number.isFinite(l.size) ? l.size : DEFAULT_SIZE));
  const heightFrac = size * aspect; // the window is square, so it is taller as a fraction of the height
  const left = Math.max(0, Math.min(1 - size, Number.isFinite(l.left) ? l.left : MARGIN));
  const bottom = Math.max(0, Math.min(1 - heightFrac, Number.isFinite(l.bottom) ? l.bottom : MARGIN * aspect));
  return { size, left, bottom };
}

export const POSITIONS = [
  { id: 'bottom-left', label: 'Bottom left' },
  { id: 'bottom-right', label: 'Bottom right' },
  { id: 'top-left', label: 'Top left' },
  { id: 'top-right', label: 'Top right' },
  { id: 'center', label: 'Centre' },
];

/** A preset position at a given size. */
export function presetLayout(position, size = DEFAULT_SIZE, aspect = 16 / 9) {
  const s = Math.max(MIN_SIZE, Math.min(MAX_SIZE, size));
  const h = s * aspect;
  const mx = MARGIN;
  const my = MARGIN * aspect;
  const left = { 'bottom-left': mx, 'top-left': mx, 'bottom-right': 1 - s - mx, 'top-right': 1 - s - mx, center: (1 - s) / 2 }[position] ?? mx;
  const bottom = { 'bottom-left': my, 'bottom-right': my, 'top-left': 1 - h - my, 'top-right': 1 - h - my, center: (1 - h) / 2 }[position] ?? my;
  return clampLayout({ size: s, left, bottom }, aspect);
}

/** The nearest preset to a layout (for highlighting a button), or '' when it was dragged elsewhere. */
export function layoutPreset(l, aspect = 16 / 9) {
  const c = clampLayout(l, aspect);
  for (const p of POSITIONS) {
    const t = presetLayout(p.id, c.size, aspect);
    if (Math.abs(t.left - c.left) < 0.004 && Math.abs(t.bottom - c.bottom) < 0.004) return p.id;
  }
  return '';
}

/** Move by a pointer drag: dx, dy are fractions of the frame width and height (dy positive = down). */
export function dragLayout(l, dx, dy, aspect = 16 / 9) {
  return clampLayout({ ...l, left: l.left + dx, bottom: l.bottom - dy }, aspect);
}

/** Resize by a drag of the corner handle (dx fraction of frame width); the left/top-left edge stays put. */
export function resizeLayout(l, dx, aspect = 16 / 9) {
  const size = Math.max(MIN_SIZE, Math.min(MAX_SIZE, l.size + dx));
  // Keep the top-left corner fixed: the bottom edge moves down as the window grows.
  const delta = (size - l.size) * aspect;
  return clampLayout({ size, left: l.left, bottom: l.bottom - delta }, aspect);
}

/** Pixel box in a WIDTH x HEIGHT frame, with a CSS `bottom` as the composition uses. */
export function layoutBox(l, width, height) {
  const c = clampLayout(l, width / height);
  const size = Math.round(c.size * width);
  return { size, left: Math.round(c.left * width), bottom: Math.round(c.bottom * height) };
}
