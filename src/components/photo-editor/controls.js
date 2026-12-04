/**
 * Generic control renderer for engine tools: builds sliders, selects, toggles, colour, number and
 * text inputs from a tool's `controls` array and honours `showWhen`.
 */
import { h, sliderField, selectField, toggleField, colorField, textField, numberField } from './dom.js';

/** Is a control visible given the current values? (showWhen: {key,in} | {key,notIn}) */
export function isControlVisible(control, values) {
  const sw = control.showWhen;
  if (!sw) return true;
  const v = values[sw.key];
  if (Array.isArray(sw.in)) return sw.in.includes(v);
  if (Array.isArray(sw.notIn)) return !sw.notIn.includes(v);
  return true;
}

export const defaultsOf = (controls) => Object.fromEntries(controls.filter((c) => c.key).map((c) => [c.key, c.default]));

/**
 * @param onChange (key, value, final) — final=false while a slider is dragged
 * @returns element with `.update(values)` to refresh from outside
 */
export function renderControls(controls, values, onChange) {
  const root = h('div', { class: 'pe-controls' });
  const current = { ...defaultsOf(controls), ...values };
  const rows = [];
  controls.forEach((c) => {
    const val = current[c.key];
    const fire = (v, final = true) => { current[c.key] = v; refreshVisibility(); onChange(c.key, v, final); };
    let row;
    switch (c.type) {
      case 'range':
        row = sliderField({ label: c.label, value: val, min: c.min, max: c.max, step: c.step || 1, unit: c.unit || '', onInput: (v) => fire(v, false), onChange: (v) => fire(v, true) });
        break;
      case 'select':
        row = selectField({ label: c.label, value: val, options: c.options || [], onChange: (v) => fire(v) });
        break;
      case 'toggle':
        row = toggleField({ label: c.label, value: val === true || val === 'true', onChange: (v) => fire(v) });
        break;
      case 'color':
        row = colorField({ label: c.label, value: val, onInput: (v) => fire(v, false), onChange: (v) => fire(v, true) });
        break;
      case 'number':
        row = numberField({ label: c.label, value: val, min: c.min, max: c.max, step: c.step || 1, onChange: (v) => fire(v) });
        break;
      case 'text':
        row = textField({ label: c.label, value: val, onInput: (v) => fire(v, false), onChange: (v) => fire(v, true) });
        break;
      case 'file': {
        // The chosen file's text becomes the value (e.g. a .cube LUT), so it is kept with the project.
        const note = h('span', { class: 'pe-note' }, val ? `Loaded (${String(val).length.toLocaleString()} characters).` : 'No file chosen.');
        const input = h('input', { type: 'file', class: 'pe-input', accept: c.accept || '', 'aria-label': c.label });
        input.addEventListener('change', async () => {
          const f = input.files && input.files[0];
          if (!f) return;
          try { const text = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => rej(r.error); r.readAsText(f); }); note.textContent = `${f.name} loaded.`; fire(text, true); } catch { note.textContent = 'Could not read that file.'; }
        });
        row = h('label', { class: 'pe-field' }, h('span', { class: 'pe-lbl' }, c.label), input, note);
        row.set = (v) => { note.textContent = v ? 'Loaded.' : 'No file chosen.'; };
        break;
      }
      default:
        row = null;
    }
    if (row) { row.dataset.key = c.key; rows.push({ c, row }); root.append(row); }
  });
  function refreshVisibility() { rows.forEach(({ c, row }) => { row.hidden = !isControlVisible(c, current); }); }
  refreshVisibility();
  root.update = (vals) => {
    Object.assign(current, vals);
    rows.forEach(({ c, row }) => row.set?.(c.type === 'toggle' ? current[c.key] === true || current[c.key] === 'true' : current[c.key]));
    refreshVisibility();
  };
  return root;
}
