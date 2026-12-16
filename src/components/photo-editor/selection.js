/**
 * Selection masks (pure). A mask is `{ width, height, data: Uint8Array }` with 0 = not selected,
 * 255 = fully selected, in selection space. The editor keeps its selection in CANVAS space at a
 * capped resolution (`maskSizeFor`), so mask coordinates are canvas coordinates times `scale`.
 */

export const SELECTION_CAP = 2048;

export const maskSizeFor = (cw, ch, cap = SELECTION_CAP) => {
  const scale = Math.min(1, cap / Math.max(cw, ch, 1));
  return { width: Math.max(1, Math.round(cw * scale)), height: Math.max(1, Math.round(ch * scale)), scale };
};

export const createMask = (width, height, fill = 0) => ({ width, height, data: new Uint8Array(width * height).fill(fill) });
export const cloneMask = (m) => ({ width: m.width, height: m.height, data: new Uint8Array(m.data) });
export const clampN = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function maskIsEmpty(m) {
  if (!m) return true;
  for (let i = 0; i < m.data.length; i += 1) if (m.data[i] > 0) return false;
  return true;
}

/** Share of the mask that is selected (0..1). */
export function maskCoverage(m) {
  let s = 0;
  for (let i = 0; i < m.data.length; i += 1) s += m.data[i];
  return m.data.length ? s / m.data.length / 255 : 0;
}

/** Bounding box of the selected pixels (>= 1) or null. x1/y1 exclusive. */
export function maskBox(m) {
  let x0 = m.width; let y0 = m.height; let x1 = -1; let y1 = -1;
  for (let y = 0; y < m.height; y += 1) {
    for (let x = 0; x < m.width; x += 1) {
      if (m.data[y * m.width + x] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  return x1 < 0 ? null : { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}

// ── shapes ───────────────────────────────────────────────────────────────
/** Anti-aliased rectangle (float coordinates in mask pixels). */
export function rectMask(width, height, ax, ay, bx, by) {
  const m = createMask(width, height);
  const x0 = Math.min(ax, bx); const x1 = Math.max(ax, bx); const y0 = Math.min(ay, by); const y1 = Math.max(ay, by);
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(height, Math.ceil(y1)); y += 1) {
    const cy = clampN(Math.min(y + 1, y1) - Math.max(y, y0), 0, 1);
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(width, Math.ceil(x1)); x += 1) {
      const cx = clampN(Math.min(x + 1, x1) - Math.max(x, x0), 0, 1);
      m.data[y * width + x] = Math.round(cx * cy * 255);
    }
  }
  return m;
}

/** Anti-aliased ellipse inscribed in the box (ax,ay)-(bx,by). */
export function ellipseMask(width, height, ax, ay, bx, by) {
  const m = createMask(width, height);
  const cx = (ax + bx) / 2; const cy = (ay + by) / 2;
  const rx = Math.abs(bx - ax) / 2; const ry = Math.abs(by - ay) / 2;
  if (rx < 0.01 || ry < 0.01) return m;
  const edge = Math.min(rx, ry);
  for (let y = Math.max(0, Math.floor(cy - ry) - 1); y < Math.min(height, Math.ceil(cy + ry) + 1); y += 1) {
    for (let x = Math.max(0, Math.floor(cx - rx) - 1); x < Math.min(width, Math.ceil(cx + rx) + 1); x += 1) {
      const d = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry);
      m.data[y * width + x] = Math.round(clampN((1 - d) * edge + 0.5, 0, 1) * 255);
    }
  }
  return m;
}

/** Even-odd polygon fill with 4x vertical supersampling and exact horizontal coverage. */
export function polygonMask(width, height, points) {
  const m = createMask(width, height);
  if (!points || points.length < 3) return m;
  const SUB = 4;
  const ys = points.map((p) => p.y);
  const yMin = Math.max(0, Math.floor(Math.min(...ys))); const yMax = Math.min(height - 1, Math.ceil(Math.max(...ys)));
  const acc = new Float32Array(width);
  const n = points.length;
  for (let y = yMin; y <= yMax; y += 1) {
    acc.fill(0);
    for (let s = 0; s < SUB; s += 1) {
      const sy = y + (s + 0.5) / SUB;
      const xs = [];
      for (let i = 0; i < n; i += 1) {
        const a = points[i]; const b = points[(i + 1) % n];
        if ((a.y <= sy && b.y > sy) || (b.y <= sy && a.y > sy)) xs.push(a.x + ((sy - a.y) / (b.y - a.y)) * (b.x - a.x));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = clampN(xs[k], 0, width); const xb = clampN(xs[k + 1], 0, width);
        for (let x = Math.floor(xa); x < Math.ceil(xb) && x < width; x += 1) acc[x] += clampN(Math.min(x + 1, xb) - Math.max(x, xa), 0, 1);
      }
    }
    for (let x = 0; x < width; x += 1) if (acc[x] > 0) m.data[y * width + x] = Math.round(clampN(acc[x] / SUB, 0, 1) * 255);
  }
  return m;
}

// ── magic wand ───────────────────────────────────────────────────────────
/** Colour distance used by the wand: RMS difference over R,G,B,A (0..255). */
export const pixelDistance = (d, i, r, g, b, a) => {
  const dr = d[i] - r; const dg = d[i + 1] - g; const db = d[i + 2] - b; const da = d[i + 3] - a;
  return Math.sqrt((dr * dr + dg * dg + db * db + da * da) / 4);
};

/**
 * Flood-select pixels whose colour is within `tolerance` (0..255 RMS) of the pixel at (sx, sy).
 * `contiguous` = 4-connected region only; otherwise every matching pixel in the picture.
 */
export function floodSelect(pic, sx, sy, tolerance = 32, { contiguous = true } = {}) {
  const { data, width, height } = pic;
  const m = createMask(width, height);
  const x0 = Math.floor(sx); const y0 = Math.floor(sy);
  if (x0 < 0 || y0 < 0 || x0 >= width || y0 >= height) return m;
  const si = (y0 * width + x0) * 4;
  const r = data[si]; const g = data[si + 1]; const b = data[si + 2]; const a = data[si + 3];
  const match = (p) => pixelDistance(data, p * 4, r, g, b, a) <= tolerance;
  if (!contiguous) {
    for (let p = 0; p < width * height; p += 1) if (match(p)) m.data[p] = 255;
    return m;
  }
  const stack = new Int32Array(width * height);
  let top = 0;
  stack[top++] = y0 * width + x0; m.data[y0 * width + x0] = 255;
  while (top > 0) {
    const p = stack[--top];
    const x = p % width; const y = (p - x) / width;
    if (x > 0 && !m.data[p - 1] && match(p - 1)) { m.data[p - 1] = 255; stack[top++] = p - 1; }
    if (x < width - 1 && !m.data[p + 1] && match(p + 1)) { m.data[p + 1] = 255; stack[top++] = p + 1; }
    if (y > 0 && !m.data[p - width] && match(p - width)) { m.data[p - width] = 255; stack[top++] = p - width; }
    if (y < height - 1 && !m.data[p + width] && match(p + width)) { m.data[p + width] = 255; stack[top++] = p + width; }
  }
  return m;
}

// ── combining & editing ──────────────────────────────────────────────────
export const COMBINE_MODES = ['replace', 'add', 'subtract', 'intersect'];

/** Combine an existing selection `a` (or null) with a new shape `b`. */
export function combineMasks(a, b, mode = 'replace') {
  if (!a || mode === 'replace') return b;
  const out = createMask(a.width, a.height);
  for (let i = 0; i < out.data.length; i += 1) {
    const p = a.data[i]; const q = b.data[i];
    out.data[i] = mode === 'add' ? Math.max(p, q) : mode === 'subtract' ? Math.round((p * (255 - q)) / 255) : Math.round((p * q) / 255);
  }
  return out;
}

export function invertMask(m) {
  const out = createMask(m.width, m.height);
  for (let i = 0; i < out.data.length; i += 1) out.data[i] = 255 - m.data[i];
  return out;
}

/** Three box-blur passes ~ a gaussian of the given radius (px). Edges replicate. */
export function featherMask(m, radius) {
  const r = Math.round(radius);
  if (r < 1) return cloneMask(m);
  const pass = Math.max(1, Math.round(r * 0.58));
  const cur = Float32Array.from(m.data);
  const { width: w, height: h } = m;
  const tmp = new Float32Array(w * h);
  for (let it = 0; it < 3; it += 1) {
    const win = 2 * pass + 1;
    for (let y = 0; y < h; y += 1) {
      const row = y * w; let sum = 0;
      for (let k = -pass; k <= pass; k += 1) sum += cur[row + clampN(k, 0, w - 1)];
      for (let x = 0; x < w; x += 1) { tmp[row + x] = sum / win; sum += cur[row + clampN(x + pass + 1, 0, w - 1)] - cur[row + clampN(x - pass, 0, w - 1)]; }
    }
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let k = -pass; k <= pass; k += 1) sum += tmp[clampN(k, 0, h - 1) * w + x];
      for (let y = 0; y < h; y += 1) { cur[y * w + x] = sum / win; sum += tmp[clampN(y + pass + 1, 0, h - 1) * w + x] - tmp[clampN(y - pass, 0, h - 1) * w + x]; }
    }
  }
  const out = createMask(w, h);
  for (let i = 0; i < out.data.length; i += 1) out.data[i] = Math.round(cur[i]);
  return out;
}

/** Chamfer distance (px) from each pixel to the nearest pixel where `inSet(i)` is true. */
function distanceTo(w, h, inSet) {
  const INF = 1e9; const D1 = 1; const D2 = Math.SQRT2;
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i += 1) d[i] = inSet(i) ? 0 : INF;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x; let v = d[i];
      if (x > 0) v = Math.min(v, d[i - 1] + D1);
      if (y > 0) {
        v = Math.min(v, d[i - w] + D1);
        if (x > 0) v = Math.min(v, d[i - w - 1] + D2);
        if (x < w - 1) v = Math.min(v, d[i - w + 1] + D2);
      }
      d[i] = v;
    }
  }
  for (let y = h - 1; y >= 0; y -= 1) {
    for (let x = w - 1; x >= 0; x -= 1) {
      const i = y * w + x; let v = d[i];
      if (x < w - 1) v = Math.min(v, d[i + 1] + D1);
      if (y < h - 1) {
        v = Math.min(v, d[i + w] + D1);
        if (x < w - 1) v = Math.min(v, d[i + w + 1] + D2);
        if (x > 0) v = Math.min(v, d[i + w - 1] + D2);
      }
      d[i] = v;
    }
  }
  return d;
}

/** Expand the selection by `radius` px (round). */
export function growMask(m, radius) {
  const r = Math.max(0, radius);
  if (r === 0) return cloneMask(m);
  const d = distanceTo(m.width, m.height, (i) => m.data[i] >= 128);
  const out = createMask(m.width, m.height);
  for (let i = 0; i < out.data.length; i += 1) out.data[i] = d[i] <= r ? 255 : 0;
  return out;
}

/** Contract the selection by `radius` px; the picture border is not an edge. */
export function shrinkMask(m, radius) {
  const r = Math.max(0, radius);
  if (r === 0) return cloneMask(m);
  const d = distanceTo(m.width, m.height, (i) => m.data[i] < 128);
  const out = createMask(m.width, m.height);
  for (let i = 0; i < out.data.length; i += 1) out.data[i] = m.data[i] >= 128 && d[i] > r ? 255 : 0;
  return out;
}

/** Selection weight (0..1) at a point in mask space, bilinear. */
export function sampleMask(m, x, y) {
  const fx = x - 0.5; const fy = y - 0.5;
  const x0 = Math.floor(fx); const y0 = Math.floor(fy);
  const tx = fx - x0; const ty = fy - y0;
  const at = (xx, yy) => (xx < 0 || yy < 0 || xx >= m.width || yy >= m.height ? 0 : m.data[yy * m.width + xx]);
  const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
  const b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
  return (a * (1 - ty) + b * ty) / 255;
}

/** Boundary pixels (selected next to unselected) as a Uint8Array 0/1, for the marching ants. */
export function edgeMap(m, threshold = 128) {
  const { width: w, height: h, data } = m;
  const out = new Uint8Array(w * h);
  const sel = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? false : data[y * w + x] >= threshold);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (data[y * w + x] >= threshold && (!sel(x + 1, y) || !sel(x, y + 1) || !sel(x - 1, y) || !sel(x, y - 1))) out[y * w + x] = 1;
    }
  }
  return out;
}
