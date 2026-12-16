/** Collage tab: layout templates that place photos into editable cells. */
import { h, clear, button, sliderField, colorField, selectField, section } from './dom.js';
import { COLLAGE_TEMPLATES, CANVAS_PRESETS } from './collage.js';
import { pickFiles, IMAGE_ACCEPT } from './actions.js';

export function createCollagePanel(editor, ui, ctx) {
  const el = h('div');
  const opts = { templateId: null, gutter: 16, margin: 16, radius: 0, background: '#ffffff', sizeIdx: 0 };
  const info = h('p', { class: 'pe-note' });
  const grid = h('div', { class: 'pe-templates' });
  const btns = new Map();

  const apply = () => {
    if (!opts.templateId) return;
    const p = CANVAS_PRESETS[opts.sizeIdx];
    const res = editor.applyCollage({ templateId: opts.templateId, gutter: opts.gutter, margin: opts.margin, radius: opts.radius, background: opts.background, size: p.w ? { w: p.w, h: p.h } : null });
    info.textContent = res.images < res.cells ? `This layout has ${res.cells} cells but you have ${res.images} photo${res.images === 1 ? '' : 's'}. Add ${res.cells - res.images} more to fill it.` : res.images > res.cells ? `${res.images - res.cells} extra photo(s) are not in a cell yet; delete or hide them, or pick a bigger layout.` : `${res.cells} photos placed. Each cell is a normal layer: select, swap effects, mask or move it.`;
    ctx.fitSoon?.();
  };

  COLLAGE_TEMPLATES.forEach((t) => {
    const b = h('button', { type: 'button', class: 'pe-tpl', title: t.name, 'aria-label': `${t.name} layout` });
    t.cells.forEach((c) => {
      const i = h('i');
      Object.assign(i.style, { left: `${6 + c.x * 88 + 1}%`, top: `${6 + c.y * 88 + 1}%`, width: `${c.w * 88 - 2}%`, height: `${c.h * 88 - 2}%`, transform: c.rotation ? `rotate(${c.rotation}deg)` : '' });
      b.append(i);
    });
    b.addEventListener('click', () => {
      if (!editor.collageLayers().length) { editor.toast('Add some photos first (Layers tab or the button below).'); return; }
      opts.templateId = t.id; btns.forEach((x, k) => x.classList.toggle('pe-on', k === t.id)); apply();
    });
    btns.set(t.id, b); grid.append(b);
  });

  el.append(
    section('Collage layout',
      h('p', { class: 'pe-note' }, '2-up, 3-up, 2×2, 1+2, 1+3, 3×3 grid and a Polaroid strip. Photos are cropped to fit each cell, never stretched.'),
      grid,
      button('+ Add photos for the collage', async () => { const files = await pickFiles(IMAGE_ACCEPT, true); await ctx.addFiles(files, { keepCanvas: true }); if (opts.templateId) apply(); }, { cls: 'pe-sm pe-primary' }),
      info),
    section('Spacing & style',
      selectField({ label: 'Canvas size', value: 0, options: CANVAS_PRESETS.map((p, i) => ({ value: i, label: p.label })), onChange: (v) => { opts.sizeIdx = Number(v); apply(); } }),
      sliderField({ label: 'Gutter between photos', value: opts.gutter, min: 0, max: 120, unit: 'px', onInput: (v) => { opts.gutter = v; apply(); } }),
      sliderField({ label: 'Outer margin', value: opts.margin, min: 0, max: 160, unit: 'px', onInput: (v) => { opts.margin = v; apply(); } }),
      sliderField({ label: 'Corner radius', value: opts.radius, min: 0, max: 200, unit: 'px', onInput: (v) => { opts.radius = v; apply(); } }),
      colorField({ label: 'Background colour', value: opts.background, onInput: (v) => { opts.background = v; apply(); } }),
    ),
  );
  return { el, refresh() { const n = editor.collageLayers().length; if (!opts.templateId && n) info.textContent = `${n} photo${n === 1 ? '' : 's'} ready. Choose a layout.`; else if (!n) info.textContent = 'No photos yet.'; }, clear: () => clear(el) };
}
