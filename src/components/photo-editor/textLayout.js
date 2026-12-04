/** Text layout (straight and curved) as pure data; the compositor just paints the instructions. */
import { fontStack } from '../../lib/freeImageEdit/textOverlay.js';

export const TEXT_FONTS = ['Sans-serif', 'Serif', 'Monospace', 'Impact', 'Georgia', 'Courier'];

export function fontString(layer) {
  return `${layer.italic ? 'italic ' : ''}${layer.bold ? '700' : '400'} ${Math.max(4, layer.fontSize)}px ${fontStack(layer.font)}`;
}

/**
 * @param layer text layer
 * @param measure (text, fontString) => width in px
 * @returns {{width,height,font,items:[{text,x,y,rot,align}]}} items are positioned around the origin (0,0 = box centre)
 */
export function layoutText(layer, measure) {
  const fs = Math.max(4, Number(layer.fontSize) || 4);
  const font = fontString(layer);
  const pad = (Number(layer.outlineWidth) || 0) + fs * 0.1;
  const raw = String(layer.text ?? '');
  const curve = Number(layer.curve) || 0;
  const lines = raw.split('\n');

  if (Math.abs(curve) < 1 || !raw.trim()) {
    const lh = fs * (layer.lineHeight || 1.2);
    const widths = lines.map((l) => measure(l, font));
    const maxW = Math.max(...widths, fs * 0.5);
    const width = maxW + 2 * pad;
    const height = Math.max(lh * lines.length, fs) + 2 * pad;
    const align = layer.align || 'center';
    const items = lines.map((text, i) => ({
      text,
      x: align === 'left' ? -maxW / 2 : align === 'right' ? maxW / 2 : 0,
      y: -height / 2 + pad + lh * (i + 0.5),
      rot: 0,
      align,
    }));
    return { width, height, font, items };
  }

  const str = lines.join(' ');
  const chars = Array.from(str);
  const total = Math.max(1, measure(str, font));
  const theta = (Math.min(100, Math.abs(curve)) / 100) * Math.PI;
  const R = total / theta;
  const up = curve > 0;
  const pts = []; let prefix = '';
  chars.forEach((ch) => {
    const before = measure(prefix, font);
    prefix += ch;
    const mid = before + measure(ch, font) / 2;
    const a = (mid / total - 0.5) * theta;
    pts.push({ text: ch, a, x: R * Math.sin(a), y: up ? -R * Math.cos(a) : R * Math.cos(a), rot: up ? a : -a });
  });
  const ext = fs * 0.75 + pad;
  const xs = pts.map((p) => p.x); const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs) - ext; const maxX = Math.max(...xs) + ext;
  const minY = Math.min(...ys) - ext; const maxY = Math.max(...ys) + ext;
  const cx = (minX + maxX) / 2; const cy = (minY + maxY) / 2;
  return {
    width: maxX - minX, height: maxY - minY, font,
    items: pts.map((p) => ({ text: p.text, x: p.x - cx, y: p.y - cy, rot: p.rot, align: 'center' })),
  };
}

/** Paint a layout into a context already translated to the layer centre. */
export function paintText(g, layer, layout) {
  g.font = layout.font;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.miterLimit = 2;
  layout.items.forEach((it) => {
    g.save();
    g.translate(it.x, it.y);
    g.rotate(it.rot);
    g.textAlign = it.align;
    if (layer.outlineWidth > 0) {
      g.lineWidth = layer.outlineWidth * 2;
      g.strokeStyle = layer.outlineColor || '#000000';
      g.strokeText(it.text, 0, 0);
    }
    g.fillStyle = layer.color || '#ffffff';
    g.fillText(it.text, 0, 0);
    g.restore();
  });
}
