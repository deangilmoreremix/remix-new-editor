/** Select tab: selection status and operations (modify, to mask, fill, delete). */
import { h, sliderField, toggleField, colorField, button, section } from './dom.js';
import { selectedLayer } from './model.js';
import { maskCoverage } from './selection.js';

export function createSelectPanel(editor, ui) {
  const el = h('div');
  const status = h('p', { class: 'pe-note' });
  const amount = { feather: 8, grow: 4 };
  const f = ui.fillOpts;

  const needSel = (fn) => () => { if (!editor.selection) { editor.toast('Make a selection first (Select or Magic wand tool).'); return; } fn(); };
  const needLayer = (fn) => needSel(() => { const l = selectedLayer(editor.state); if (!l || l.type === 'group') { editor.toast('Select a layer first.'); return; } fn(l); });

  const gradRow = h('div', { class: 'pe-grid2' });
  const color2 = colorField({ label: 'Colour 2', value: f.color2, onInput: (v) => { f.color2 = v; } });
  const angle = sliderField({ label: 'Angle', value: f.angle, min: 0, max: 360, unit: '°', onInput: (v) => { f.angle = v; } });
  gradRow.append(color2, angle);
  const syncGrad = () => { gradRow.hidden = !f.gradient; };

  el.append(
    section('Selection', status,
      h('div', { class: 'pe-actions' },
        button('Select all', () => editor.selectAll(), { cls: 'pe-sm' }),
        button('Deselect', () => editor.selectNone(), { cls: 'pe-sm' }),
        button('Invert', () => editor.invertSelection(), { cls: 'pe-sm' })),
      h('div', { class: 'pe-actions' },
        button('Rectangle / lasso…', () => ui.setTool('select'), { cls: 'pe-sm' }),
        button('Magic wand…', () => ui.setTool('wand'), { cls: 'pe-sm' }))),
    section('Modify',
      sliderField({ label: 'Feather (px)', value: amount.feather, min: 1, max: 100, onInput: (v) => { amount.feather = v; } }),
      button('Feather selection', needSel(() => editor.modifySelection('feather', amount.feather)), { cls: 'pe-sm' }),
      h('div', { style: { height: '8px' } }),
      sliderField({ label: 'Grow / shrink by (px)', value: amount.grow, min: 1, max: 100, onInput: (v) => { amount.grow = v; } }),
      h('div', { class: 'pe-actions' },
        button('Grow', needSel(() => editor.modifySelection('grow', amount.grow)), { cls: 'pe-sm' }),
        button('Shrink', needSel(() => editor.modifySelection('shrink', amount.grow)), { cls: 'pe-sm' }))),
    section('Use the selection on the selected layer',
      h('div', { class: 'pe-actions' },
        button('Selection → mask', needLayer((l) => editor.selectionToMask(l.id, { mode: 'replace' })), { cls: 'pe-sm pe-primary', title: 'Make the selection the layer mask (adjustments and effects on the layer then only show inside it)' }),
        button('Keep inside (intersect mask)', needLayer((l) => editor.selectionToMask(l.id, { mode: 'intersect' })), { cls: 'pe-sm' }),
        button('Hide inside', needLayer((l) => editor.selectionToMask(l.id, { mode: 'subtract' })), { cls: 'pe-sm' }),
        button('Delete selection', needLayer(() => editor.deleteSelection()), { cls: 'pe-sm pe-danger', title: 'Erase the selected pixels from the layer' })),
      h('p', { class: 'pe-note' }, 'Retouch brushes, fill and delete only change what is inside the selection. To limit an effect or adjustment to a region, turn the selection into a mask on that layer.')),
    section('Fill selection',
      colorField({ label: 'Colour', value: f.color, onInput: (v) => { f.color = v; } }),
      toggleField({ label: 'Gradient fill', value: f.gradient, onChange: (v) => { f.gradient = v; syncGrad(); } }),
      gradRow,
      sliderField({ label: 'Opacity', value: Math.round(f.opacity * 100), min: 1, max: 100, unit: '%', onInput: (v) => { f.opacity = v / 100; } }),
      button('Fill selection', needSel(() => editor.fillSelection({ color: f.color, color2: f.gradient ? f.color2 : null, angle: f.angle, opacity: f.opacity })), { cls: 'pe-sm pe-primary' }),
      h('p', { class: 'pe-note' }, 'Fills the selected photo or paint layer; on other layer types a new paint layer is made.')),
  );
  syncGrad();

  let lastSel;
  function refresh() {
    const sel = editor.selection;
    if (sel === lastSel && status.textContent) return;
    lastSel = sel;
    const b = editor.selectionBounds();
    status.textContent = sel && b ? `Active: ${Math.round(b.w)} × ${Math.round(b.h)} px box, ${Math.round(maskCoverage(sel) * 100)}% of the picture.` : 'Nothing selected. Pick the Select (S) or Magic wand (W) tool and click or drag on the picture.';
  }
  return { el, refresh };
}
