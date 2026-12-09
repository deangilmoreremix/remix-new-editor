/**
 * Pure maths on "fields": Float32Array planes of width*height (masks 0..1, or a
 * channel 0..255). Everything the on-device AI tools need around their models:
 * polygon filling, blurring, morphology and a guided (edge-preserving) filter.
 * No DOM, safe in tests and workers.
 */

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a || 1e-9)); return t * t * (3 - 2 * t); };

export const newField = (w, h, fill = 0) => new Float32Array(w * h).fill(fill);

function boxH(src, dst, w, h, r) {
  const win = 2 * r + 1;
  for (let y = 0; y < h; y += 1) {
    const base = y * w; let sum = 0;
    for (let k = -r; k <= r; k += 1) sum += src[base + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x += 1) {
      dst[base + x] = sum / win;
      sum += src[base + Math.min(w - 1, x + r + 1)] - src[base + Math.max(0, x - r)];
    }
  }
}
function boxV(src, dst, w, h, r) {
  const win = 2 * r + 1;
  for (let x = 0; x < w; x += 1) {
    let sum = 0;
    for (let k = -r; k <= r; k += 1) sum += src[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y += 1) {
      dst[y * w + x] = sum / win;
      sum += src[Math.min(h - 1, y + r + 1) * w + x] - src[Math.max(0, y - r) * w + x];
    }
  }
}

/** Box blur of radius r (edge-clamped). Returns a new field. */
export function boxBlur(f, w, h, r) {
  const rr = Math.round(r);
  if (rr < 1) return Float32Array.from(f);
  const tmp = new Float32Array(f.length); const out = new Float32Array(f.length);
  boxH(f, tmp, w, h, rr); boxV(tmp, out, w, h, rr);
  return out;
}

/** Smooth, Gaussian-like blur (two box passes of about radius/1.4). */
export function blurField(f, w, h, radius) {
  if (radius < 0.75) return Float32Array.from(f);
  const r = Math.max(1, Math.round(radius / 1.4));
  return boxBlur(boxBlur(f, w, h, r), w, h, r);
}

function extremeH(src, dst, w, h, r, max) {
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    let v = src[y * w + x];
    for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k += 1) { const s = src[y * w + k]; if (max ? s > v : s < v) v = s; }
    dst[y * w + x] = v;
  }
}
function extremeV(src, dst, w, h, r, max) {
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    let v = src[y * w + x];
    for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k += 1) { const s = src[k * w + x]; if (max ? s > v : s < v) v = s; }
    dst[y * w + x] = v;
  }
}
/** Grow (positive) a mask by `radius` px using a square window (max filter). */
export function dilateField(f, w, h, radius) {
  const r = Math.round(radius);
  if (r < 1) return Float32Array.from(f);
  const t = new Float32Array(f.length); const o = new Float32Array(f.length);
  extremeH(f, t, w, h, r, true); extremeV(t, o, w, h, r, true);
  return o;
}
/** Shrink a mask by `radius` px (min filter). */
export function erodeField(f, w, h, radius) {
  const r = Math.round(radius);
  if (r < 1) return Float32Array.from(f);
  const t = new Float32Array(f.length); const o = new Float32Array(f.length);
  extremeH(f, t, w, h, r, false); extremeV(t, o, w, h, r, false);
  return o;
}

/** Even-odd scanline fill of a polygon [{x,y}] into a 0/1 field (pixel centres). */
export function fillPolygon(points, w, h) {
  const out = new Float32Array(w * h);
  const n = points.length;
  if (n < 3) return out;
  let minY = Infinity; let maxY = -Infinity;
  for (const p of points) { if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
  const y0 = Math.max(0, Math.floor(minY - 0.5)); const y1 = Math.min(h - 1, Math.ceil(maxY));
  const xs = [];
  for (let y = y0; y <= y1; y += 1) {
    const cy = y + 0.5; xs.length = 0;
    for (let i = 0; i < n; i += 1) {
      const a = points[i]; const b = points[(i + 1) % n];
      if ((a.y <= cy && b.y > cy) || (b.y <= cy && a.y > cy)) xs.push(a.x + ((cy - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.ceil(xs[k] - 0.5)); const xb = Math.min(w - 1, Math.ceil(xs[k + 1] - 0.5) - 1);
      for (let x = xa; x <= xb; x += 1) out[y * w + x] = 1;
    }
  }
  return out;
}

/** An ellipse with a soft rim as a field: 1 inside, falling to 0 over `soft` (a fraction of the radius) around the rim. */
export function ellipseField(cx, cy, rx, ry, w, h, soft = 0.35) {
  const out = new Float32Array(w * h);
  const ex = rx * (1 + soft); const ey = ry * (1 + soft);
  const x0 = Math.max(0, Math.floor(cx - ex)); const x1 = Math.min(w - 1, Math.ceil(cx + ex));
  const y0 = Math.max(0, Math.floor(cy - ey)); const y1 = Math.min(h - 1, Math.ceil(cy + ey));
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
    const d = Math.hypot((x + 0.5 - cx) / Math.max(rx, 0.5), (y + 0.5 - cy) / Math.max(ry, 0.5)); // 1 at the rim
    out[y * w + x] = soft > 0 ? 1 - smoothstep(1 - soft, 1 + soft, d) : (d <= 1 ? 1 : 0);
  }
  return out;
}

export const centroid = (pts) => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });
export const scalePolygon = (pts, k, about = centroid(pts)) => pts.map((p) => ({ x: about.x + (p.x - about.x) * k, y: about.y + (p.y - about.y) * k }));
export function pointsBounds(pts) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  return { x0, y0, x1, y1, width: x1 - x0, height: y1 - y0 };
}

/** Per-pixel multiply of fields. */
export function multiplyFields(...fields) {
  const out = Float32Array.from(fields[0]);
  for (let k = 1; k < fields.length; k += 1) { const f = fields[k]; for (let i = 0; i < out.length; i += 1) out[i] *= f[i]; }
  return out;
}

/**
 * Guided filter (He et al.) with a grey guide: an edge-preserving smoother.
 * `guide` and each `plane` are fields 0..255; flat areas are smoothed, strong
 * edges (variance > eps) survive.
 */
export function guidedFilter(guide, plane, w, h, radius, eps) {
  const n = w * h;
  const meanI = boxBlur(guide, w, h, radius); const meanP = boxBlur(plane, w, h, radius);
  const ip = new Float32Array(n); const ii = new Float32Array(n);
  for (let i = 0; i < n; i += 1) { ip[i] = guide[i] * plane[i]; ii[i] = guide[i] * guide[i]; }
  const corrIp = boxBlur(ip, w, h, radius); const corrII = boxBlur(ii, w, h, radius);
  const a = new Float32Array(n); const b = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const varI = corrII[i] - meanI[i] * meanI[i]; const cov = corrIp[i] - meanI[i] * meanP[i];
    a[i] = cov / (varI + eps); b[i] = meanP[i] - a[i] * meanI[i];
  }
  const ma = boxBlur(a, w, h, radius); const mb = boxBlur(b, w, h, radius);
  const q = new Float32Array(n);
  for (let i = 0; i < n; i += 1) q[i] = ma[i] * guide[i] + mb[i];
  return q;
}

/** Median of an array of numbers (sorts a copy; fine for small windows). */
export function median(values) {
  if (!values.length) return 0;
  const s = Float32Array.from(values).sort();
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Split an RGBA picture into R, G, B, luma fields (0..255). */
export function splitChannels(img) {
  const n = img.width * img.height; const d = img.data;
  const r = new Float32Array(n); const g = new Float32Array(n); const b = new Float32Array(n); const y = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i += 1, p += 4) { r[i] = d[p]; g[i] = d[p + 1]; b[i] = d[p + 2]; y[i] = 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2]; }
  return { r, g, b, y };
}

/**
 * Connected components of a binary field (4-connected). Returns
 * [{ pixels: number[], x0, y0, x1, y1 }].
 */
export function labelComponents(bin, w, h) {
  const seen = new Uint8Array(w * h); const comps = []; const stack = [];
  for (let s = 0; s < bin.length; s += 1) {
    if (!bin[s] || seen[s]) continue;
    const pixels = []; let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
    stack.push(s); seen[s] = 1;
    while (stack.length) {
      const p = stack.pop(); pixels.push(p);
      const x = p % w; const y = (p - x) / w;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && bin[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack.push(p - 1); }
      if (x < w - 1 && bin[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack.push(p + 1); }
      if (y > 0 && bin[p - w] && !seen[p - w]) { seen[p - w] = 1; stack.push(p - w); }
      if (y < h - 1 && bin[p + w] && !seen[p + w]) { seen[p + w] = 1; stack.push(p + w); }
    }
    comps.push({ pixels, x0, y0, x1, y1 });
  }
  return comps;
}
