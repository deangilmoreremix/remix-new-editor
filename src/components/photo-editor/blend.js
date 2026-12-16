/** Blend modes, gradient helpers and colour utilities (pure, no DOM). */

export const BLEND_MODES = [
  { id: 'normal', label: 'Normal', op: 'source-over' },
  { id: 'multiply', label: 'Multiply', op: 'multiply' },
  { id: 'screen', label: 'Screen', op: 'screen' },
  { id: 'overlay', label: 'Overlay', op: 'overlay' },
  { id: 'darken', label: 'Darken', op: 'darken' },
  { id: 'lighten', label: 'Lighten', op: 'lighten' },
  { id: 'color-dodge', label: 'Color dodge', op: 'color-dodge' },
  { id: 'color-burn', label: 'Color burn', op: 'color-burn' },
  { id: 'hard-light', label: 'Hard light', op: 'hard-light' },
  { id: 'soft-light', label: 'Soft light', op: 'soft-light' },
  { id: 'difference', label: 'Difference', op: 'difference' },
  { id: 'exclusion', label: 'Exclusion', op: 'exclusion' },
  { id: 'hue', label: 'Hue', op: 'hue' },
  { id: 'saturation', label: 'Saturation', op: 'saturation' },
  { id: 'color', label: 'Color', op: 'color' },
  { id: 'luminosity', label: 'Luminosity', op: 'luminosity' },
];

export const blendToOp = (id) => (BLEND_MODES.find((b) => b.id === id) || BLEND_MODES[0]).op;

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** '#rgb' / '#rrggbb' / rgb()/rgba() -> [r,g,b]. Falls back to black. */
export function hexToRgb(color) {
  const s = String(color || '').trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return m[1].split('').map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return [0, 0, 0];
}

export function rgba(color, alpha = 1) {
  const [r, g, b] = hexToRgb(color);
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1)})`;
}

/** Sort stops by offset, clamp values, guarantee at least two stops. */
export function normalizeStops(stops) {
  const list = (Array.isArray(stops) ? stops : [])
    .map((s) => ({ offset: clamp(Number(s?.offset) || 0, 0, 1), color: s?.color || '#000000', alpha: clamp(s?.alpha === undefined ? 1 : Number(s.alpha), 0, 1) }))
    .sort((a, b) => a.offset - b.offset);
  if (list.length >= 2) return list;
  if (list.length === 1) return [{ ...list[0], offset: 0 }, { ...list[0], offset: 1 }];
  return [{ offset: 0, color: '#000000', alpha: 1 }, { offset: 1, color: '#ffffff', alpha: 1 }];
}

/** Colour at position t (0..1) of a stop list (linear interpolation, premultiplied-free). */
export function sampleStops(stops, t) {
  const s = normalizeStops(stops);
  if (t <= s[0].offset) return { rgb: hexToRgb(s[0].color), alpha: s[0].alpha };
  for (let i = 1; i < s.length; i += 1) {
    if (t <= s[i].offset) {
      const a = s[i - 1]; const b = s[i];
      const k = b.offset === a.offset ? 0 : (t - a.offset) / (b.offset - a.offset);
      const ca = hexToRgb(a.color); const cb = hexToRgb(b.color);
      return { rgb: ca.map((v, j) => Math.round(v + (cb[j] - v) * k)), alpha: a.alpha + (b.alpha - a.alpha) * k };
    }
  }
  const l = s[s.length - 1];
  return { rgb: hexToRgb(l.color), alpha: l.alpha };
}

/**
 * Endpoints of a linear gradient across a w x h box for an angle in degrees
 * (CSS convention: 0 = bottom to top, 90 = left to right). The line spans the
 * full box like CSS does, so the corners get the first/last colours.
 */
export function linearGradientLine(w, h, angleDeg) {
  const a = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(a); const dy = -Math.cos(a);
  const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2;
  const cx = w / 2; const cy = h / 2;
  return { x0: cx - dx * half, y0: cy - dy * half, x1: cx + dx * half, y1: cy + dy * half };
}

/** Build a CanvasGradient on a 2D context for a gradient spec in a w x h box at (0,0). */
export function makeGradient(g, spec, w, h) {
  let grad;
  if (spec.kind === 'radial') {
    const r = Math.hypot(w, h) / 2;
    const cx = (spec.cx ?? 0.5) * w; const cy = (spec.cy ?? 0.5) * h;
    grad = g.createRadialGradient(cx, cy, 0, cx, cy, r * clamp(spec.radius ?? 1, 0.05, 2));
  } else {
    const { x0, y0, x1, y1 } = linearGradientLine(w, h, spec.angle ?? 90);
    grad = g.createLinearGradient(x0, y0, x1, y1);
  }
  normalizeStops(spec.stops).forEach((s) => grad.addColorStop(s.offset, rgba(s.color, s.alpha)));
  return grad;
}

export const GRADIENT_PRESETS = [
  { name: 'Sunset', kind: 'linear', angle: 135, stops: [{ offset: 0, color: '#ff6a00', alpha: 1 }, { offset: 1, color: '#ee0979', alpha: 1 }] },
  { name: 'Ocean', kind: 'linear', angle: 180, stops: [{ offset: 0, color: '#2193b0', alpha: 1 }, { offset: 1, color: '#6dd5ed', alpha: 1 }] },
  { name: 'Fade to black', kind: 'linear', angle: 180, stops: [{ offset: 0, color: '#000000', alpha: 0 }, { offset: 1, color: '#000000', alpha: 0.85 }] },
  { name: 'Vignette', kind: 'radial', radius: 1, stops: [{ offset: 0, color: '#000000', alpha: 0 }, { offset: 0.6, color: '#000000', alpha: 0 }, { offset: 1, color: '#000000', alpha: 0.75 }] },
  { name: 'Neon', kind: 'linear', angle: 90, stops: [{ offset: 0, color: '#d9ff00', alpha: 1 }, { offset: 0.5, color: '#00e5ff', alpha: 1 }, { offset: 1, color: '#7c4dff', alpha: 1 }] },
];
