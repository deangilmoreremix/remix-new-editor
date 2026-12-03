/** Canvas tab: size, background, transparency, rotate/flip the whole picture. */
import { h, numberField, colorField, toggleField, selectField, button, section } from './dom.js';

const PRESETS = [
  ['Original', 0, 0], ['1:1 · 1080', 1080, 1080], ['4:5 · 1080×1350', 1080, 1350], ['9:16 · 1080×1920', 1080, 1920], ['16:9 · 1920×1080', 1920, 1080], ['A4 · 2480×3508', 2480, 3508],
];

export function createCanvasPanel(editor, ui) {
  const el = h('div');
  const mode = { v: 'center' };
  const wRow = numberField({ label: 'Width px', value: 1080, min: 16, max: 8192, onChange: () => {} });
  const hRow = numberField({ label: 'Height px', value: 1080, min: 16, max: 8192, onChange: () => {} });
  const bg = colorField({ label: 'Background colour', value: '#ffffff', onInput: (v) => editor.setCanvas({ background: v, transparent: false }, { key: 'bg' }) });
  const tr = toggleField({ label: 'Transparent background (PNG / WebP / AVIF keep it)', value: false, onChange: (v) => editor.setCanvas({ transparent: v }) });
  const info = h('p', { class: 'pe-note' });

  el.append(
    section('Canvas size',
      h('div', { class: 'pe-grid2' }, wRow, hRow),
      selectField({ label: 'Resize behaviour', value: 'center', options: [{ value: 'center', label: 'Keep layers as they are (centred)' }, { value: 'scale', label: 'Scale layers to fit the new size' }], onChange: (v) => { mode.v = v; } }),
      h('div', { class: 'pe-actions' }, button('Apply size', () => editor.resizeCanvas(Number(wRow.input.value), Number(hRow.input.value), mode.v), { cls: 'pe-primary pe-sm' }),
        ...PRESETS.map(([n, w, hh]) => button(n, () => { const fs = editor.firstImageSize; const W = w || fs?.width || editor.state.canvas.width; const H = hh || fs?.height || editor.state.canvas.height; editor.resizeCanvas(W, H, mode.v); }, { cls: 'pe-sm' }))),
      info),
    section('Background', bg, tr),
    section('Crop, rotate & flip the whole picture',
      h('div', { class: 'pe-actions' },
        button('Crop…', () => ui.setTool('crop'), { cls: 'pe-sm' }),
        button('⟲ Rotate 90°', () => editor.rotateCanvas(-1), { cls: 'pe-sm' }),
        button('⟳ Rotate 90°', () => editor.rotateCanvas(1), { cls: 'pe-sm' }),
        button('Flip ↔', () => editor.flipCanvas('h'), { cls: 'pe-sm' }),
        button('Flip ↕', () => editor.flipCanvas('v'), { cls: 'pe-sm' })),
      h('p', { class: 'pe-note' }, 'To straighten one layer, use its Rotate slider in the Adjust tab (0.1° steps).')),
  );

  function refresh() {
    const c = editor.state.canvas;
    if (!el.contains(document.activeElement)) { wRow.set(c.width); hRow.set(c.height); bg.set(c.background); tr.set(c.transparent); }
    info.textContent = `${c.width} × ${c.height} px (${((c.width * c.height) / 1e6).toFixed(1)} MP)`;
  }
  return { el, refresh };
}
