/** Collage layout calculator: fractional templates -> pixel cells (pure). */

const g = (cols, rows) => {
  const cells = [];
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < cols; c += 1) cells.push({ x: c / cols, y: r / rows, w: 1 / cols, h: 1 / rows });
  return cells;
};

export const COLLAGE_TEMPLATES = [
  { id: '2-up', name: '2-up', cells: g(2, 1) },
  { id: '2-stack', name: '2 stacked', cells: g(1, 2) },
  { id: '3-up', name: '3-up', cells: g(3, 1) },
  { id: '2x2', name: '2 × 2', cells: g(2, 2) },
  { id: '1+2', name: '1 + 2', cells: [{ x: 0, y: 0, w: 0.6, h: 1 }, { x: 0.6, y: 0, w: 0.4, h: 0.5 }, { x: 0.6, y: 0.5, w: 0.4, h: 0.5 }] },
  { id: '1+3', name: '1 + 3', cells: [{ x: 0, y: 0, w: 1, h: 0.62 }, { x: 0, y: 0.62, w: 1 / 3, h: 0.38 }, { x: 1 / 3, y: 0.62, w: 1 / 3, h: 0.38 }, { x: 2 / 3, y: 0.62, w: 1 / 3, h: 0.38 }] },
  { id: '3x3', name: 'Grid 3 × 3', cells: g(3, 3) },
  { id: 'polaroid', name: 'Polaroid strip', polaroid: true, cells: [0, 1, 2].map((i) => ({ x: 0.08, y: 0.03 + i * 0.32, w: 0.84, h: 0.29, rotation: [-2, 1.5, -1][i] })) },
];

export const getTemplate = (id) => COLLAGE_TEMPLATES.find((t) => t.id === id) || COLLAGE_TEMPLATES[0];

/**
 * Pixel rectangles for a template on a W x H canvas.
 * `margin` is the empty border around the whole collage; `gutter` is the gap between neighbouring cells.
 * Cells never overlap and always sit inside the canvas.
 */
export function computeCells(templateId, W, H, { gutter = 16, margin = 16 } = {}) {
  const t = getTemplate(templateId);
  const m = Math.max(0, Math.min(margin, Math.min(W, H) / 4));
  const area = { x: m, y: m, w: W - 2 * m, h: H - 2 * m };
  const half = t.polaroid ? 0 : Math.max(0, gutter) / 2;
  return t.cells.map((c) => {
    const x = area.x + c.x * area.w; const y = area.y + c.y * area.h;
    const w = c.w * area.w; const h = c.h * area.h;
    const outer = (a, b, lo, hi) => ({ a: Math.abs(a - lo) < 1e-6 ? 0 : half, b: Math.abs(b - hi) < 1e-6 ? 0 : half });
    const ex = outer(c.x, c.x + c.w, 0, 1); const ey = outer(c.y, c.y + c.h, 0, 1);
    const cell = { x: x + ex.a, y: y + ey.a, w: Math.max(1, w - ex.a - ex.b), h: Math.max(1, h - ey.a - ey.b) };
    if (c.rotation) cell.rotation = c.rotation;
    return cell;
  });
}

export const CANVAS_PRESETS = [
  { label: 'Keep size', w: 0, h: 0 },
  { label: 'Square 1080', w: 1080, h: 1080 },
  { label: 'Portrait 1080×1350', w: 1080, h: 1350 },
  { label: 'Story 1080×1920', w: 1080, h: 1920 },
  { label: 'Landscape 1920×1080', w: 1920, h: 1080 },
];
