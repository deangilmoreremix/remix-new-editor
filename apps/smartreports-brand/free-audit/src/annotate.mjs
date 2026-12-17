// Marks the problems the browser found onto the first-screen picture: a box around each one and a numbered badge, so a client can see exactly
// which button is too small or which text is hard to read. The numbers match the key shown under the picture. Pure image work with sharp; the
// boxes come from the browser worker (collectMarks in browser/render.mjs), the page itself is never touched.
import sharp from 'sharp';

export const MAX_MARKS = 12;
const COLOR = { tap: '#ef4444', text: '#f59e0b', alt: '#3b82f6', contrast: '#a855f7', overflow: '#ec4899' };
const esc = (s) => String(s).replace(/[<>&"']/g, '');

const iou = (a, b) => {
  const x1 = Math.max(a.x, b.x); const y1 = Math.max(a.y, b.y); const x2 = Math.min(a.x + a.w, b.x + b.w); const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return inter / (a.w * a.h + b.w * b.h - inter || 1);
};

/** Keeps the marks worth showing: inside the picture, not on top of each other, in reading order, at most MAX_MARKS. */
export function pickMarks(marks, width, height) {
  const kept = [];
  const valid = (Array.isArray(marks) ? marks : []).filter((m) => m && COLOR[m.kind] && [m.x, m.y, m.w, m.h].every(Number.isFinite) && m.w > 0 && m.h > 0)
    .map((m) => { const x = Math.max(0, m.x); const y = Math.max(0, m.y); return { ...m, x, y, w: Math.min(m.w - (x - m.x), width - x), h: Math.min(m.h - (y - m.y), height - y) }; })
    .filter((m) => m.w >= 6 && m.h >= 6)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  for (const m of valid) { if (kept.length >= MAX_MARKS) break; if (!kept.some((k) => iou(k, m) > 0.5)) kept.push(m); }
  return kept;
}

/** Returns { buffer, items: [{ n, kind, label }] } with the markers drawn on, or null when there is nothing to mark. */
export async function annotate(buffer, marks) {
  const meta = await sharp(buffer).metadata();
  const width = meta.width || 0; const height = meta.height || 0;
  if (!width || !height) return null;
  const kept = pickMarks(marks, width, height);
  if (!kept.length) return null;
  const parts = kept.map((m, i) => {
    const c = COLOR[m.kind];
    const bx = Math.min(width - 14, Math.max(14, m.x + 2)); const by = Math.min(height - 14, Math.max(14, m.y + 2));
    return `<rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" rx="3" fill="none" stroke="#fff" stroke-width="5"/>`
      + `<rect x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" rx="3" fill="${c}" fill-opacity="0.12" stroke="${c}" stroke-width="3"/>`
      + `<circle cx="${bx}" cy="${by}" r="13" fill="${c}" stroke="#fff" stroke-width="2.5"/>`
      + `<text x="${bx}" y="${by + 5}" text-anchor="middle" font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-weight="700" font-size="${i + 1 >= 10 ? 12 : 14}" fill="#fff">${i + 1}</text>`;
  });
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${parts.join('')}</svg>`);
  const out = await sharp(buffer).composite([{ input: svg, top: 0, left: 0 }]).jpeg({ quality: 78 }).toBuffer();
  return { buffer: out, items: kept.map((m, i) => ({ n: i + 1, kind: m.kind, label: esc(m.label).slice(0, 120) })) };
}
