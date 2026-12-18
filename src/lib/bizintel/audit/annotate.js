/**
 * Client-side screenshot annotation: boxes are drawn on a canvas from DOM rectangles the server measured (domProbe), so the
 * server never has to draw on images. Pure helpers plus two canvas functions that take the canvas as an argument.
 */
export const BOX_STYLES = Object.freeze({
  'no-cta': { color: '#f59e0b', label: 'No call to action in the first screen' },
  'tap-target': { color: '#ef4444', label: 'Tap target under 44 px' },
  'low-contrast': { color: '#a855f7', label: 'Low text contrast' },
  'no-alt': { color: '#22d3ee', label: 'Image without alt text' },
});

/** Boxes for one capture (a domProbe result and the viewport name). Rect values stay in CSS pixels. */
export function boxesFromProbe(probe, { max = 60 } = {}) {
  if (!probe) return [];
  const boxes = [];
  const push = (kind, r, text) => { if (r && r.w > 0 && r.h > 0) boxes.push({ kind, x: r.x, y: r.y, w: r.w, h: r.h, text: text || BOX_STYLES[kind].label }); };
  if (!probe.ctaInFirstScreen) push('no-cta', { x: 0, y: 0, w: probe.firstScreen?.w || probe.viewport.w, h: probe.firstScreen?.h || probe.viewport.h }, 'No call to action found in the first screen');
  (probe.tapTargets || []).forEach((r) => push('tap-target', r, `${r.label || 'Target'} (${r.w}x${r.h})`));
  (probe.contrast || []).forEach((r) => push('low-contrast', r, `${r.ratio}:1, ${r.need}:1 needed`));
  (probe.noAlt || []).forEach((r) => push('no-alt', r, `No alt: ${r.label || 'image'}`));
  return boxes.slice(0, max);
}

/** Draw the boxes over an already-drawn screenshot. `scale` = image pixels per CSS pixel. */
export function drawAnnotations(ctx, boxes, { scale = 1, imageHeight = Infinity, legend = true } = {}) {
  ctx.save();
  ctx.lineWidth = Math.max(2, 2 * scale); ctx.font = `${Math.round(12 * scale)}px sans-serif`; ctx.textBaseline = 'top';
  boxes.forEach((b, i) => {
    const s = BOX_STYLES[b.kind]; const x = b.x * scale; const y = b.y * scale; const w = b.w * scale; const h = Math.min(b.h * scale, imageHeight - y);
    if (y >= imageHeight || h <= 0) return;
    ctx.strokeStyle = s.color; ctx.fillStyle = `${s.color}22`;
    if (b.kind === 'no-cta') ctx.setLineDash([10 * scale, 6 * scale]); else ctx.setLineDash([]);
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
    const tag = String(i + 1); const tw = ctx.measureText(tag).width + 8 * scale;
    ctx.fillStyle = s.color; ctx.fillRect(x, y, tw, 16 * scale); ctx.fillStyle = '#0b0f14'; ctx.fillText(tag, x + 4 * scale, y + 2 * scale);
  });
  if (legend) {
    const kinds = [...new Set(boxes.map((b) => b.kind))]; let ly = 8 * scale;
    kinds.forEach((k) => { const s = BOX_STYLES[k]; ctx.fillStyle = 'rgba(11,15,20,0.85)'; ctx.fillRect(8 * scale, ly, 260 * scale, 20 * scale); ctx.fillStyle = s.color; ctx.fillRect(12 * scale, ly + 4 * scale, 12 * scale, 12 * scale); ctx.fillStyle = '#fff'; ctx.fillText(s.label, 30 * scale, ly + 4 * scale); ly += 22 * scale; });
  }
  ctx.restore();
}

/** Load an image (data URL or same-origin URL), paint it on `canvas`, draw the boxes, and return the canvas. */
export async function annotateToCanvas(canvas, imageSrc, boxes, { cssWidth } = {}) {
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('image failed to load')); img.src = imageSrc; });
  canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
  drawAnnotations(ctx, boxes, { scale: cssWidth ? img.naturalWidth / cssWidth : 1, imageHeight: img.naturalHeight });
  return canvas;
}

export const canvasToPngBlob = (canvas) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('export failed'))), 'image/png'));
