/** Left tool rail and the contextual tool-options bar. */
import { h, sliderField, selectField, toggleField, colorField, button, clear } from './dom.js';
import { ICONS } from './icons.js';
import { CROP_ASPECTS } from './geometry.js';
import { TEXT_FONTS } from './textLayout.js';
import { selectedLayer } from './model.js';
import { RETOUCH_TOOLS } from './retouchStroke.js';
import { removeObject, cancelJob, rasterToLayerMask, alphaPlane, hasGeometryEffects } from './retouch.js';

export const TOOLS = [
  { id: 'move', label: 'Move / transform (V)', icon: 'move' },
  { id: 'crop', label: 'Crop canvas (C)', icon: 'crop' },
  { id: 'brush', label: 'Brush (B)', icon: 'brush' },
  { id: 'eraser', label: 'Eraser (E)', icon: 'eraser' },
  { id: 'mask', label: 'Mask brush (M)', icon: 'mask' },
  { id: 'text', label: 'Text (T)', icon: 'text' },
  { id: 'rect', label: 'Rectangle (R)', icon: 'rect' },
  { id: 'rounded', label: 'Rounded rectangle (Shift+R)', icon: 'rounded' },
  { id: 'ellipse', label: 'Ellipse (O)', icon: 'ellipse' },
  { id: 'line', label: 'Line (L)', icon: 'line' },
  { id: 'arrow', label: 'Arrow (A)', icon: 'arrow' },
  { id: 'highlighter', label: 'Highlighter (H)', icon: 'highlighter' },
  { id: 'remove', label: 'Remove object (X)', icon: 'remove' },
  { id: 'retouch', label: 'Retouch: clone, heal, dodge, burn, smudge… (J)', icon: 'retouch' },
  { id: 'select', label: 'Select: rectangle, ellipse, lasso, polygon (S)', icon: 'select' },
  { id: 'wand', label: 'Magic wand (W)', icon: 'wand' },
  { id: 'pickobject', label: 'Cut out object: click it (K)', icon: 'pickobject' },
  { id: 'hand', label: 'Pan (Space)', icon: 'hand' },
];

export function createToolRail(ui) {
  const el = h('div', { class: 'pe-tools', role: 'toolbar', 'aria-label': 'Tools' });
  const btns = TOOLS.map((t) => {
    const b = h('button', { type: 'button', class: 'pe-tool', title: t.label, 'aria-label': t.label, html: ICONS[t.icon] });
    b.addEventListener('click', () => ui.setTool(t.id));
    el.append(b);
    return [t.id, b];
  });
  const sync = () => btns.forEach(([id, b]) => b.classList.toggle('pe-on', id === ui.tool));
  ui.on((t) => { if (t === 'tool') sync(); });
  sync();
  return el;
}

const pct = (v) => Math.round(v * 100);
const SELECT_MODES = [{ value: 'replace', label: 'New' }, { value: 'add', label: 'Add' }, { value: 'subtract', label: 'Subtract' }, { value: 'intersect', label: 'Intersect' }];

export function createOptionsBar(editor, ui, stage) {
  const el = h('div', { class: 'pe-opts' });
  function build() {
    clear(el);
    const t = ui.tool;
    const frame = () => ui.emit('redraw');
    if (t === 'move') {
      el.append(toggleField({ label: 'Snap to centre', value: ui.snap, onChange: (v) => { ui.snap = v; } }),
        h('span', { class: 'pe-hint' }, 'Drag to move · corner handles scale (Shift = free) · knob rotates (Shift = 15°) · Alt = from centre'));
    } else if (t === 'brush' || t === 'eraser' || t === 'mask') {
      const o = t === 'brush' ? ui.brush : t === 'eraser' ? ui.eraser : ui.mask;
      if (t === 'mask') {
        el.append(selectField({ label: 'Mode', value: ui.mask.mode, options: [{ value: 'hide', label: 'Hide (erase mask)' }, { value: 'reveal', label: 'Reveal (paint mask)' }], onChange: (v) => { ui.mask.mode = v; } }));
        const sel = selectedLayer(editor.state);
        el.append(button(sel && editor.hasMask(sel) ? 'Invert mask' : 'Add mask', () => {
          const l = selectedLayer(editor.state); if (!l) { editor.toast('Select a layer first.'); return; }
          if (editor.hasMask(l)) editor.invertMask(l.id); else editor.addMask(l.id);
        }, { cls: 'pe-sm' }));
      }
      if (t === 'brush') el.append(colorField({ label: 'Colour', value: ui.brush.color, onInput: (v) => { ui.brush.color = v; } }));
      el.append(
        sliderField({ label: 'Size', value: o.size, min: 1, max: 400, onInput: (v) => { o.size = v; frame(); } }),
        sliderField({ label: 'Hardness', value: pct(o.hardness), min: 0, max: 100, unit: '%', onInput: (v) => { o.hardness = v / 100; } }),
        sliderField({ label: 'Opacity', value: pct(o.opacity), min: 1, max: 100, unit: '%', onInput: (v) => { o.opacity = v / 100; } }),
      );
      if (t === 'eraser') el.append(h('span', { class: 'pe-hint' }, 'Erases paint on paint layers; on other layers it hides pixels with a mask.'));
      if (t === 'brush') el.append(h('span', { class: 'pe-hint' }, 'Paints on a paint layer (created automatically).'));
    } else if (t === 'text') {
      el.append(
        selectField({ label: 'Font', value: ui.text.font, options: TEXT_FONTS, onChange: (v) => { ui.text.font = v; } }),
        colorField({ label: 'Colour', value: ui.text.color, onInput: (v) => { ui.text.color = v; } }),
        toggleField({ label: 'Bold', value: ui.text.bold, onChange: (v) => { ui.text.bold = v; } }),
        h('span', { class: 'pe-hint' }, 'Click the picture to add text; edit it in the Adjust tab (size, outline, shadow, curve).'),
      );
    } else if (['rect', 'rounded', 'ellipse', 'line', 'arrow', 'highlighter'].includes(t)) {
      const linear = ['line', 'arrow', 'highlighter'].includes(t);
      if (!linear) el.append(toggleField({ label: 'Fill', value: ui.shape.fillEnabled, onChange: (v) => { ui.shape.fillEnabled = v; } }), colorField({ label: 'Fill colour', value: ui.shape.fill, onInput: (v) => { ui.shape.fill = v; } }), toggleField({ label: 'Outline', value: ui.shape.strokeEnabled, onChange: (v) => { ui.shape.strokeEnabled = v; } }));
      if (t !== 'highlighter') el.append(colorField({ label: linear ? 'Colour' : 'Outline colour', value: ui.shape.stroke, onInput: (v) => { ui.shape.stroke = v; } }), sliderField({ label: linear ? 'Thickness' : 'Outline width', value: ui.shape.strokeWidth, min: 1, max: 80, onInput: (v) => { ui.shape.strokeWidth = v; } }));
      el.append(h('span', { class: 'pe-hint' }, 'Drag on the picture to draw (Shift = square/circle).'));
    } else if (t === 'crop') {
      const info = h('span', { class: 'pe-hint' });
      const upd = () => { const r = ui.crop.rect; info.textContent = r ? `${Math.round(r.w)} × ${Math.round(r.h)} px` : ''; };
      el.append(
        selectField({ label: 'Aspect', value: ui.crop.aspect, options: CROP_ASPECTS, onChange: (v) => { ui.crop.aspect = v; stage.initCrop(); upd(); } }),
        info,
        button('Apply crop', () => stage.applyCrop(), { cls: 'pe-primary pe-sm' }),
        button('Cancel', () => ui.setTool('move'), { cls: 'pe-sm' }),
        h('span', { class: 'pe-hint' }, 'Drag a rectangle; Enter applies, Esc cancels. Rotate/flip are in the Canvas tab.'),
      );
      upd();
      el.updateCrop = upd;
    } else if (t === 'remove') {
      const status = h('span', { class: 'pe-hint', style: { flex: '1 1 260px' } });
      const runBtn = button('Remove', () => runRemove(), { cls: 'pe-primary pe-sm' });
      const cancelBtn = button('Cancel', () => cancelJob(ui), { cls: 'pe-sm' });
      const sync = () => {
        const j = ui.job;
        runBtn.disabled = !!j; cancelBtn.hidden = !j || j.name !== 'Remove object';
        status.textContent = j && j.name === 'Remove object' ? `${j.text}` : ui.jobError || 'Paint over the object on the selected photo, then press Remove. First use downloads a ~200 MB model (kept for next time); one run takes up to a minute.';
        status.style.color = !j && ui.jobError && ui.jobError !== 'Cancelled.' ? '#fecaca' : '';
      };
      async function runRemove() {
        const l = selectedLayer(editor.state);
        const m = ui.remove.mask;
        if (!l || l.type !== 'image') { editor.toast('Select a photo layer first.'); return; }
        if (!m || m.layerId !== l.id) { editor.toast('Paint over the object you want removed first.'); return; }
        const src = editor.sourceSize(l.id);
        const g = m.canvas.getContext('2d').getImageData(0, 0, m.canvas.width, m.canvas.height).data;
        const mask = rasterToLayerMask(alphaPlane(g), m.canvas.width, m.canvas.height, src.width, src.height);
        if (hasGeometryEffects(l)) editor.toast('This layer has effects that change its shape; the painted area is matched to the original photo.');
        const ok = await removeObject(editor, ui, l.id, mask);
        if (ok) { ui.remove.mask = null; ui.emit('redraw'); editor.requestRender(); }
      }
      el.append(
        sliderField({ label: 'Brush size', value: ui.remove.size, min: 5, max: 400, onInput: (v) => { ui.remove.size = v; frame(); } }),
        selectField({ label: 'Mode', value: ui.remove.mode, options: [{ value: 'paint', label: 'Paint object' }, { value: 'erase', label: 'Erase (correct)' }], onChange: (v) => { ui.remove.mode = v; } }),
        button('Clear', () => { ui.remove.mask = null; ui.emit('redraw'); }, { cls: 'pe-sm' }),
        runBtn, cancelBtn, status,
      );
      sync();
      el.updateJob = sync;
    } else if (t === 'retouch') {
      const r = ui.retouch;
      const m = r.mode;
      const strengthTools = ['dodge', 'burn', 'smudge', 'blur', 'sharpen'];
      el.append(selectField({ label: 'Tool', value: m, options: RETOUCH_TOOLS.map((x) => ({ value: x.id, label: x.label })), onChange: (v) => { r.mode = v; r.sourceHover = null; build(); ui.emit('redraw'); } }));
      if (m === 'clone' || m === 'heal') {
        el.append(
          button(r.source ? 'Reset source' : 'Set source', () => { r.settingSource = true; editor.toast('Tap/click the picture where the copy should come from.'); }, { cls: 'pe-sm pe-primary', title: 'Alt/Option-click also sets the source' }),
          toggleField({ label: 'Aligned', value: r.aligned, onChange: (v) => { r.aligned = v; r.offset = null; } }),
        );
      }
      el.append(sliderField({ label: 'Size', value: r.size, min: 2, max: 400, onInput: (v) => { r.size = v; frame(); } }));
      el.append(sliderField({ label: 'Hardness', value: pct(r.hardness), min: 0, max: 100, unit: '%', onInput: (v) => { r.hardness = v / 100; } }));
      if (strengthTools.includes(m)) el.append(sliderField({ label: m === 'dodge' || m === 'burn' ? 'Exposure' : 'Strength', value: pct(r.strength), min: 1, max: 100, unit: '%', onInput: (v) => { r.strength = v / 100; } }));
      else el.append(sliderField({ label: 'Opacity', value: pct(r.opacity), min: 1, max: 100, unit: '%', onInput: (v) => { r.opacity = v / 100; } }));
      if (m === 'dodge' || m === 'burn') el.append(selectField({ label: 'Range', value: r.range, options: [{ value: 'shadows', label: 'Shadows' }, { value: 'midtones', label: 'Midtones' }, { value: 'highlights', label: 'Highlights' }], onChange: (v) => { r.range = v; } }));
      if (m === 'recolor') el.append(colorField({ label: 'New colour', value: r.color, onInput: (v) => { r.color = v; } }), sliderField({ label: 'Tolerance', value: r.tolerance, min: 1, max: 100, unit: '%', onInput: (v) => { r.tolerance = v; } }));
      const hints = {
        clone: 'Alt/Option-click to set the source, then paint to copy it (Aligned keeps the offset between strokes).',
        heal: 'Like clone, but the copy takes on the colour and brightness of where you paint. Alt/Option-click sets the source.',
        spot: 'Click or drag over a blemish: it is filled from the pixels around it.',
        recolor: 'Colour under the first click is replaced by the new colour, keeping lightness.',
      };
      el.append(h('span', { class: 'pe-hint' }, `${hints[m] || 'Paint on the selected photo or paint layer.'}${editor.selection ? ' Limited to the active selection.' : ''}`));
    } else if (t === 'select') {
      el.append(
        selectField({ label: 'Shape', value: ui.select.shape, options: [{ value: 'rect', label: 'Rectangle' }, { value: 'ellipse', label: 'Ellipse' }, { value: 'lasso', label: 'Lasso (freehand)' }, { value: 'poly', label: 'Polygon (click points)' }], onChange: (v) => { ui.select.shape = v; ui.poly = null; ui.emit('redraw'); } }),
        selectField({ label: 'Mode', value: ui.select.mode, options: SELECT_MODES, onChange: (v) => { ui.select.mode = v; } }),
        button('All', () => editor.selectAll(), { cls: 'pe-sm' }), button('None', () => editor.selectNone(), { cls: 'pe-sm' }), button('Invert', () => editor.invertSelection(), { cls: 'pe-sm' }),
        h('span', { class: 'pe-hint' }, 'Shift = add, Alt = subtract, Shift+Alt = intersect. Polygon: click points, click the first point / double-click / Enter to close, Esc cancels. More in the Select tab.'),
      );
    } else if (t === 'wand') {
      const w = ui.wand;
      el.append(
        sliderField({ label: 'Tolerance', value: w.tolerance, min: 0, max: 128, onInput: (v) => { w.tolerance = v; } }),
        toggleField({ label: 'Contiguous', value: w.contiguous, onChange: (v) => { w.contiguous = v; } }),
        toggleField({ label: 'Sample all layers', value: w.sampleAll, onChange: (v) => { w.sampleAll = v; } }),
        selectField({ label: 'Mode', value: w.mode, options: SELECT_MODES, onChange: (v) => { w.mode = v; } }),
        h('span', { class: 'pe-hint' }, 'Click a colour to select it. Shift = add, Alt = subtract.'),
      );
    } else if (t === 'pickobject') {
      el.append(h('span', { class: 'pe-hint' }, 'Select a photo layer, then click the object you want. An on-device model finds it and the rest becomes transparent. Fine-tune it (edge, preview) in the Effects tab; remove the effect to undo. Free: runs on your device.'));
    } else if (t === 'hand') {
      el.append(h('span', { class: 'pe-hint' }, 'Drag to pan · wheel or pinch to zoom.'));
    }
  }
  ui.on((type) => { if (type === 'tool') build(); if (type === 'crop') el.updateCrop?.(); if (type === 'job') el.updateJob?.(); });
  build();
  return el;
}
