/**
 * Free image editing — text on a picture (canvas). Any system font, colour,
 * opacity, outline, shadow, nine positions, and text curved along an arc.
 */
import { makeCanvas } from './canvasOps.js';
import { parseColor } from './pixels.js';

const FONTS = {
  'Sans-serif': 'system-ui, "Segoe UI", Helvetica, Arial, sans-serif',
  Serif: 'Georgia, "Times New Roman", serif',
  Monospace: '"SFMono-Regular", Menlo, Consolas, "Courier New", monospace',
  Impact: 'Impact, "Arial Black", sans-serif',
  Georgia: 'Georgia, serif',
  Courier: '"Courier New", Courier, monospace',
};
export const fontStack = (name) => FONTS[name] || FONTS['Sans-serif'];

/** Where the text block sits: anchor (0..1) and the matching canvas textAlign. */
export function positionAnchor(position = 'Bottom center') {
  const [v, h] = position.toLowerCase().split(' ');
  const ay = v === 'top' ? 0 : v === 'bottom' ? 1 : 0.5;
  const ax = h === 'left' ? 0 : h === 'right' ? 1 : 0.5;
  return { ax, ay };
}

const rgba = (hex, a) => { const [r, g, b] = parseColor(hex, [255, 255, 255]); return `rgba(${r},${g},${b},${a})`; };

/**
 * Draw text onto a canvas (returns a NEW canvas). `size` is a % of the
 * picture height; `curve` -100..100 bends the line (positive = arch up).
 */
export function drawText(source, opts = {}) {
  const { text = '', font = 'Sans-serif', size = 10, color = '#ffffff', opacity = 100, position = 'Bottom center', bold = true, italic = false, outline = 0, outlineColor = '#000000', shadow = true, curve = 0 } = opts;
  const out = makeCanvas(source.width, source.height);
  const g = out.getContext('2d');
  g.drawImage(source, 0, 0);
  const lines = String(text).split('\n').filter((l, i, a) => l.length || a.length === 1);
  if (!lines.length || !String(text).trim()) return out;

  const px = Math.max(8, Math.round((size / 100) * source.height));
  g.font = `${italic ? 'italic ' : ''}${bold ? '700 ' : '400 '}${px}px ${fontStack(font)}`;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const margin = Math.round(Math.min(source.width, source.height) * 0.04);
  const lineH = px * 1.2;
  const { ax, ay } = positionAnchor(position);
  const blockH = lineH * lines.length;
  const top = margin + (source.height - 2 * margin - blockH) * ay;
  const fill = rgba(color, Math.min(1, Math.max(0, opacity / 100)));

  const paint = (str, x, y, rot = 0) => {
    g.save();
    g.translate(x, y); g.rotate(rot);
    if (shadow) { g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = px * 0.18; g.shadowOffsetY = px * 0.05; }
    if (outline > 0) { g.shadowColor = 'transparent'; g.lineWidth = outline * (px / 40) * 2; g.strokeStyle = rgba(outlineColor, Math.min(1, opacity / 100)); g.strokeText(str, 0, 0); }
    if (shadow && outline > 0) { g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = px * 0.18; }
    g.fillStyle = fill; g.fillText(str, 0, 0);
    g.restore();
  };

  lines.forEach((line, i) => {
    const y = top + lineH * (i + 0.5);
    const w = g.measureText(line).width;
    const cx = margin + (source.width - 2 * margin) * ax; // anchor column
    const left = ax === 0 ? margin : ax === 1 ? source.width - margin - w : cx - w / 2;
    if (!curve || Math.abs(curve) < 1) { g.textAlign = 'left'; paint(line, left, y); return; }
    // Curved: place each character along a circular arc through the line's centre.
    const span = Math.min(Math.PI * 1.6, (Math.abs(curve) / 100) * Math.PI * 1.4);
    const radius = w / span; // positive curve arches upward (circle centre below the line), negative dips
    const midX = left + w / 2;
    const centerY = y + (curve > 0 ? radius : -radius);
    let acc = 0; g.textAlign = 'center';
    for (const ch of line) {
      const cw = g.measureText(ch).width; const t = (acc + cw / 2) / w - 0.5; acc += cw; // -0.5..0.5 along the text
      const ang = t * span;
      if (curve > 0) paint(ch, midX + Math.sin(ang) * radius, centerY - Math.cos(ang) * radius, ang);
      else paint(ch, midX + Math.sin(ang) * radius, centerY + Math.cos(ang) * radius, -ang);
    }
  });
  return out;
}
