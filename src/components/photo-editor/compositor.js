/**
 * Canvas compositor: draws the layer stack with blend modes, opacity, masks, clipping masks,
 * drop shadows and borders. Used for the live preview, compare view, merge and export.
 *
 * env = {
 *   getSource(layer) -> drawable | null   pixels of an image layer (after its effect stack)
 *   getMask(layer)   -> canvas | null     effective mask (inversion already applied)
 *   measure(text, font) -> number
 * }
 */
import { blendToOp, rgba, makeGradient } from './blend.js';
import { layoutText, paintText } from './textLayout.js';

const pool = [];
function scratch(w, h) {
  const i = pool.findIndex((c) => c.width === w && c.height === h);
  if (i >= 0) { const c = pool.splice(i, 1)[0]; const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.shadowColor = 'rgba(0,0,0,0)'; g.shadowBlur = 0; g.shadowOffsetX = 0; g.shadowOffsetY = 0; g.clearRect(0, 0, w, h); return c; }
  const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
}
function release(c) { if (c && pool.length < 10) pool.push(c); }

function roundedRectPath(g, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  if (rr <= 0) { g.rect(x, y, w, h); return; }
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

function drawShape(g, l) {
  const hw = l.w / 2; const hh = l.h / 2;
  const sw = l.strokeEnabled ? Math.max(0, l.strokeWidth) : 0;
  if (l.shape === 'line' || l.shape === 'arrow' || l.shape === 'highlighter') {
    const a = { x: -hw + l.p1[0] * l.w, y: -hh + l.p1[1] * l.h };
    const b = { x: -hw + l.p2[0] * l.w, y: -hh + l.p2[1] * l.h };
    const width = Math.max(1, l.strokeWidth);
    g.strokeStyle = l.stroke; g.fillStyle = l.stroke; g.lineWidth = width;
    g.lineCap = l.shape === 'highlighter' ? 'butt' : 'round'; g.lineJoin = 'round';
    let end = b;
    let head = null;
    if (l.shape === 'arrow') {
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const len = Math.min(Math.max(width * 3.6, 16), Math.hypot(b.x - a.x, b.y - a.y) * 0.9);
      end = { x: b.x - Math.cos(ang) * len * 0.8, y: b.y - Math.sin(ang) * len * 0.8 };
      head = { ang, len, tip: b };
    }
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(end.x, end.y); g.stroke();
    if (head) {
      const { ang, len, tip } = head; const wing = len * 0.5;
      g.beginPath();
      g.moveTo(tip.x, tip.y);
      g.lineTo(tip.x - Math.cos(ang) * len + Math.cos(ang + Math.PI / 2) * wing, tip.y - Math.sin(ang) * len + Math.sin(ang + Math.PI / 2) * wing);
      g.lineTo(tip.x - Math.cos(ang) * len - Math.cos(ang + Math.PI / 2) * wing, tip.y - Math.sin(ang) * len - Math.sin(ang + Math.PI / 2) * wing);
      g.closePath(); g.fill();
    }
    return;
  }
  const inset = sw / 2;
  const x = -hw + inset; const y = -hh + inset; const w = Math.max(1, l.w - sw); const h = Math.max(1, l.h - sw);
  if (l.shape === 'ellipse') { g.beginPath(); g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); } else roundedRectPath(g, x, y, w, h, l.shape === 'rounded' ? l.radius : 0);
  if (l.fillEnabled) { g.fillStyle = l.fill; g.fill(); }
  if (sw > 0) { g.strokeStyle = l.stroke; g.lineWidth = sw; g.lineJoin = 'round'; g.stroke(); }
}

function drawContent(g, l, env) {
  if (l.type === 'image') {
    const src = env.getSource(l);
    if (!src) return;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.save();
    if (l.radius > 0) { roundedRectPath(g, -l.w / 2, -l.h / 2, l.w, l.h, l.radius); g.clip(); }
    const sw = src.width; const sh = src.height;
    if (l.crop) g.drawImage(src, l.crop.x * sw, l.crop.y * sh, l.crop.w * sw, l.crop.h * sh, -l.w / 2, -l.h / 2, l.w, l.h);
    else g.drawImage(src, -l.w / 2, -l.h / 2, l.w, l.h);
    g.restore();
  } else if (l.type === 'gradient') {
    g.save();
    g.translate(-l.w / 2, -l.h / 2);
    g.fillStyle = makeGradient(g, l.gradient, l.w, l.h);
    g.fillRect(0, 0, l.w, l.h);
    g.restore();
  } else if (l.type === 'shape') {
    drawShape(g, l);
  } else if (l.type === 'text') {
    paintText(g, l, layoutText(l, env.measure));
  }
}

function applyLayerTransform(g, l, s) {
  g.setTransform(s, 0, 0, s, 0, 0);
  g.translate(l.x, l.y);
  g.rotate(((l.rotation || 0) * Math.PI) / 180);
  g.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
}

/** Render one layer to its own transparent canvas; returns { content, final }. */
function renderLayer(l, env, s, pw, ph) {
  const content = scratch(pw, ph);
  const g = content.getContext('2d');
  applyLayerTransform(g, l, s);
  drawContent(g, l, env);
  if (l.border?.enabled && l.border.width > 0 && l.type !== 'shape') {
    g.save();
    roundedRectPath(g, -l.w / 2, -l.h / 2, l.w, l.h, l.type === 'image' ? l.radius || 0 : 0);
    g.clip();
    g.strokeStyle = l.border.color; g.lineWidth = l.border.width * 2;
    roundedRectPath(g, -l.w / 2, -l.h / 2, l.w, l.h, l.type === 'image' ? l.radius || 0 : 0);
    g.stroke();
    g.restore();
  }
  const mask = l.mask && l.mask.enabled !== false ? env.getMask?.(l) : null;
  if (mask) {
    applyLayerTransform(g, l, s);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(mask, -l.w / 2, -l.h / 2, l.w, l.h);
    g.globalCompositeOperation = 'source-over';
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (l.shadow?.enabled) {
    const out = scratch(pw, ph);
    const og = out.getContext('2d');
    og.shadowColor = rgba(l.shadow.color, l.shadow.opacity);
    og.shadowBlur = l.shadow.blur * s;
    og.shadowOffsetX = l.shadow.offsetX * s;
    og.shadowOffsetY = l.shadow.offsetY * s;
    og.drawImage(content, 0, 0);
    return { content, final: out };
  }
  return { content, final: content };
}

/**
 * Draw the layers whose parent is `parentId` into `g` (a context of pw x ph pixels). Groups are
 * drawn recursively: a "pass through" group at full opacity draws its children straight onto `g`;
 * any other group is composited as one flattened unit with its own opacity and blend mode.
 */
function drawLevel(g, state, parentId, env, sx, pw, ph, skipId) {
  let base = null; // the last non-clipped layer's content, for clipping masks
  const freeBase = () => { if (base) { release(base.content); if (base.final !== base.content) release(base.final); base = null; } };
  const siblings = state.layers.filter((q) => (q.parentId || null) === (parentId || null));
  state.layers.forEach((l) => {
    if ((l.parentId || null) !== (parentId || null)) return;
    const hidden = !l.visible || l.id === skipId;
    if (!l.clip) { freeBase(); if (hidden) return; } else if (hidden || !base) return;
    if (l.type === 'group') {
      if (l.opacity >= 0.999 && (l.blend === 'pass' || !l.blend)) {
        // A layer clipped to this group needs the group's combined shape, so draw it as one unit in that case.
        const next = siblings[siblings.indexOf(l) + 1];
        if (!(next && next.clip)) { drawLevel(g, state, l.id, env, sx, pw, ph, skipId); return; }
        const flat = scratch(pw, ph);
        drawLevel(flat.getContext('2d'), state, l.id, env, sx, pw, ph, skipId);
        g.drawImage(flat, 0, 0);
        base = { content: flat, final: flat };
        return;
      }
      const tmp = scratch(pw, ph);
      drawLevel(tmp.getContext('2d'), state, l.id, env, sx, pw, ph, skipId);
      g.globalAlpha = l.opacity;
      g.globalCompositeOperation = blendToOp(l.blend === 'pass' ? 'normal' : l.blend);
      g.drawImage(tmp, 0, 0);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      base = { content: tmp, final: tmp };
      return;
    }
    const out = renderLayer(l, env, sx, pw, ph);
    if (l.clip) {
      const og = out.content.getContext('2d');
      og.globalCompositeOperation = 'destination-in';
      og.drawImage(base.content, 0, 0);
      og.globalCompositeOperation = 'source-over';
      if (out.final !== out.content) { // re-do the shadow from the clipped result
        const fg = out.final.getContext('2d');
        fg.clearRect(0, 0, pw, ph);
        fg.shadowColor = rgba(l.shadow.color, l.shadow.opacity);
        fg.shadowBlur = l.shadow.blur * sx; fg.shadowOffsetX = l.shadow.offsetX * sx; fg.shadowOffsetY = l.shadow.offsetY * sx;
        fg.drawImage(out.content, 0, 0);
        fg.shadowColor = 'transparent';
      }
    }
    g.globalAlpha = l.opacity;
    g.globalCompositeOperation = blendToOp(l.blend);
    g.drawImage(out.final, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    if (l.clip) { release(out.content); if (out.final !== out.content) release(out.final); } else base = out;
  });
  freeBase();
}

/**
 * Draw the whole document into `canvas` at `scale` (canvas px -> output px).
 * `skipId` hides a layer (used while it is being edited elsewhere).
 */
export function renderScene(canvas, state, env, { scale = 1, skipId = null } = {}) {
  const W = state.canvas.width; const H = state.canvas.height;
  const pw = Math.max(1, Math.round(W * scale)); const ph = Math.max(1, Math.round(H * scale));
  if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
  const g = canvas.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, pw, ph);
  if (!state.canvas.transparent) { g.fillStyle = state.canvas.background || '#ffffff'; g.fillRect(0, 0, pw, ph); }
  drawLevel(g, state, null, env, pw / W, pw, ph, skipId);
  return canvas;
}

/** Measure text with a shared 2D context. */
let measureCtx = null;
export function measureText(text, font) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}
