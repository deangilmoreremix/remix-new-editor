/** Effects-tab sections: one-click chips, Upscale, Blur background (pixel-replacing jobs with progress + cancel). */
import { h, selectField, sliderField, button, section } from './dom.js';
import { QUICK_CHIPS } from './chips.js';
import { selectedLayer } from './model.js';
import { upscaleLayer, blurBackground, cancelJob } from './retouch.js';

export function createChipsSection(editor) {
  const row = h('div', { class: 'pe-actions' }, QUICK_CHIPS.map((c) => button(c.label, () => {
    const l = selectedLayer(editor.state);
    if (!l || l.type !== 'image') { editor.toast('Select a photo layer first.'); return; }
    editor.addEffect(l.id, c.slug, c.values);
  }, { cls: 'pe-sm', title: `Add "${c.label}" to the selected layer` })));
  return section('One-click', row, h('p', { class: 'pe-note' }, 'Each chip adds an effect you can tweak, reorder or remove below.'));
}

export function createRetouchSection(editor, ui) {
  const opts = { scale: '2x', method: 'fast', amount: 40 };
  const status = h('p', { class: 'pe-note' });
  const cancelBtn = button('Cancel', () => cancelJob(ui), { cls: 'pe-sm pe-danger' });
  const runUp = button('Upscale', () => run('up'), { cls: 'pe-primary pe-sm' });
  const runBlur = button('Blur background', () => run('blur'), { cls: 'pe-primary pe-sm' });

  async function run(kind) {
    const l = selectedLayer(editor.state);
    if (!l || l.type !== 'image') { editor.toast('Select a photo layer first.'); return; }
    if (kind === 'up') await upscaleLayer(editor, ui, l.id, opts.scale, opts.method);
    else await blurBackground(editor, ui, l.id, opts.amount);
  }
  function sync() {
    const j = ui.job;
    runUp.disabled = !!j; runBlur.disabled = !!j; cancelBtn.hidden = !j;
    status.textContent = j && j.name !== 'Remove object' ? `${j.name}: ${j.text}` : ui.jobError || '';
    status.style.color = !j && ui.jobError && ui.jobError !== 'Cancelled.' ? '#fecaca' : '';
  }
  ui.on((t) => { if (t === 'job') sync(); });
  const el = h('div', null,
    section('Upscale',
      h('div', { class: 'pe-grid2' },
        selectField({ label: 'Scale', value: opts.scale, options: ['2x', '4x'], onChange: (v) => { opts.scale = v; } }),
        selectField({ label: 'Method', value: opts.method, options: [{ value: 'fast', label: 'Fast (instant)' }, { value: 'ai', label: 'AI detail (slow)' }], onChange: (v) => { opts.method = v; } })),
      h('div', { class: 'pe-actions' }, runUp),
      h('p', { class: 'pe-note' }, 'Replaces the layer\'s pixels (undoable). It keeps its size on the canvas, so the picture just gets sharper. AI detail downloads a model on first use.')),
    section('Blur background',
      sliderField({ label: 'Blur amount', value: opts.amount, min: 1, max: 100, onInput: (v) => { opts.amount = v; } }),
      h('div', { class: 'pe-actions' }, runBlur),
      h('p', { class: 'pe-note' }, 'Keeps the subject sharp and blurs the rest. First use downloads the cut-out model (~190 MB); it is kept for next time.')),
    status, h('div', { class: 'pe-actions' }, cancelBtn));
  sync();
  return { el, sync };
}
