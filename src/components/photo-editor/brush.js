/** Brush engine: soft/hard round dabs stamped along a path, composited once at stroke opacity. */
import { newCanvas } from './assets.js';
import { hexToRgb } from './blend.js';

/** A square canvas holding one dab (opaque centre, falloff beyond `hardness`). */
export function makeDab(diameter, hardness, color) {
  const d = Math.max(2, Math.ceil(diameter));
  const c = newCanvas(d + 2, d + 2);
  const g = c.getContext('2d');
  const r = d / 2; const cx = (d + 2) / 2;
  const [R, G, B] = hexToRgb(color);
  if (hardness >= 0.99) {
    g.fillStyle = `rgb(${R},${G},${B})`;
    g.beginPath(); g.arc(cx, cx, r, 0, Math.PI * 2); g.fill();
  } else {
    const grad = g.createRadialGradient(cx, cx, 0, cx, cx, r);
    const h = Math.max(0, hardness);
    grad.addColorStop(0, `rgba(${R},${G},${B},1)`);
    grad.addColorStop(h, `rgba(${R},${G},${B},1)`);
    grad.addColorStop(1, `rgba(${R},${G},${B},0)`);
    g.fillStyle = grad; g.fillRect(0, 0, d + 2, d + 2);
  }
  return c;
}

/** Points to stamp between a and b so that dabs are `spacing` px apart (carry keeps spacing across segments). */
export function dabPoints(a, b, spacing, carry = 0) {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const pts = [];
  let t = spacing - carry;
  while (t <= dist) { const k = dist === 0 ? 0 : t / dist; pts.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }); t += spacing; }
  return { pts, carry: dist - (t - spacing) };
}

/**
 * One stroke on a raster. `base` is the pixels before the stroke; the stroke is accumulated at full
 * strength on its own canvas and merged with `opacity` (or erased) into `work`, so overlapping dabs
 * of one stroke never darken beyond the chosen opacity.
 */
export class RasterStroke {
  constructor(base, { size, hardness, opacity, color, erase }) {
    this.base = base;
    this.work = newCanvas(base.width, base.height);
    this.stroke = newCanvas(base.width, base.height);
    this.opts = { size, hardness, opacity, color, erase };
    this.dab = makeDab(size, hardness, erase ? '#000000' : color);
    this.spacing = Math.max(1, size * 0.12);
    this.carry = 0;
    this.last = null;
    this.compose();
  }

  stamp(p) {
    const s = this.dab.width / 2;
    this.stroke.getContext('2d').drawImage(this.dab, p.x - s, p.y - s);
  }

  begin(p) { this.last = p; this.stamp(p); this.compose(); }

  move(p) {
    if (!this.last) { this.begin(p); return; }
    const { pts, carry } = dabPoints(this.last, p, this.spacing, this.carry);
    pts.forEach((q) => this.stamp(q));
    this.carry = carry; this.last = p;
    this.compose();
  }

  compose() {
    const g = this.work.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    g.clearRect(0, 0, this.work.width, this.work.height);
    g.drawImage(this.base, 0, 0);
    g.globalAlpha = this.opts.opacity;
    g.globalCompositeOperation = this.opts.erase ? 'destination-out' : 'source-over';
    g.drawImage(this.stroke, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
}
