// src/lib/outreach/thumbnailGeometry.js
//
// The two pure helpers the thumbnail drawing shares (line wrapping and crop placement), kept free of other imports so the
// layouts can use them on their own.

export function wrapLines(measure, text, maxWidth, maxLines = 2) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (measure(next) <= maxWidth || !line) line = next;
    else { lines.push(line); line = w; }
    if (lines.length === maxLines) break;
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    let last = lines[maxLines - 1];
    while (last && measure(`${last}…`) > maxWidth) last = last.slice(0, -1);
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

/** Draw `img` to fill the box. `focal` (0..1) keeps that spot of the picture as near the middle of the box as the edges allow. */
export const coverPlacement = (iw, ih, x, y, w, h, alignTop = false, focal = null) => {
  const s = Math.max(w / iw, h / ih);
  const dw = iw * s; const dh = ih * s;
  const clampMove = (want, room) => Math.max(-room, Math.min(0, want));
  const ox = focal ? clampMove(w / 2 - focal.x * dw, dw - w) : -(dw - w) / 2;
  const oy = alignTop ? 0 : focal ? clampMove(h / 2 - focal.y * dh, dh - h) : -(dh - h) / 2;
  return { x: x + ox, y: y + oy, w: dw, h: dh };
};
