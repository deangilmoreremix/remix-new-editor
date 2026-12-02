/** Tiny DOM helpers + reusable form fields used by every panel. */

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    Object.entries(attrs).forEach(([k, v]) => {
      if (v === undefined || v === null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'hidden') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    });
  }
  children.flat().forEach((c) => { if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return el;
}

export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };

/** Slider with a number read-out. onInput fires while dragging, onChange on release. */
export function sliderField({ label, value, min, max, step = 1, unit = '', onInput, onChange, title }) {
  const out = h('span', { class: 'pe-val' }, fmt(value, step, unit));
  const input = h('input', { type: 'range', min, max, step, value, title });
  const sync = () => { out.textContent = fmt(input.value, step, unit); };
  input.addEventListener('input', () => { sync(); onInput?.(Number(input.value)); });
  input.addEventListener('change', () => { sync(); (onChange || onInput)?.(Number(input.value)); });
  const row = h('label', { class: 'pe-field' }, h('span', { class: 'pe-lbl' }, label, out), input);
  row.set = (v) => { input.value = v; sync(); };
  row.input = input;
  return row;
}

const fmt = (v, step, unit) => {
  const n = Number(v);
  const s = step < 1 ? n.toFixed(step < 0.1 ? 2 : 1) : String(Math.round(n));
  return `${s}${unit || ''}`;
};

export function selectField({ label, value, options, onChange }) {
  const sel = h('select', { class: 'pe-input' }, options.map((o) => {
    const v = typeof o === 'object' ? o.value : o; const t = typeof o === 'object' ? o.label : o;
    return h('option', { value: v, selected: String(v) === String(value) }, t);
  }));
  sel.addEventListener('change', () => onChange?.(sel.value));
  const row = h('label', { class: 'pe-field' }, h('span', { class: 'pe-lbl' }, label), sel);
  row.set = (v) => { sel.value = v; };
  return row;
}

export function toggleField({ label, value, onChange }) {
  const cb = h('input', { type: 'checkbox', checked: !!value });
  cb.addEventListener('change', () => onChange?.(cb.checked));
  const row = h('label', { class: 'pe-field pe-check' }, cb, h('span', null, label));
  row.set = (v) => { cb.checked = !!v; };
  return row;
}

export function colorField({ label, value, onInput, onChange }) {
  const input = h('input', { type: 'color', value: toHex(value) });
  input.addEventListener('input', () => onInput?.(input.value));
  input.addEventListener('change', () => (onChange || onInput)?.(input.value));
  const row = h('label', { class: 'pe-field pe-color' }, h('span', { class: 'pe-lbl' }, label), input);
  row.set = (v) => { input.value = toHex(v); };
  return row;
}

export function textField({ label, value, multiline = false, placeholder = '', onInput, onChange }) {
  const input = multiline ? h('textarea', { class: 'pe-input', rows: 3, placeholder }) : h('input', { class: 'pe-input', type: 'text', placeholder });
  input.value = value ?? '';
  input.addEventListener('input', () => onInput?.(input.value));
  input.addEventListener('change', () => (onChange || onInput)?.(input.value));
  const row = h('label', { class: 'pe-field' }, h('span', { class: 'pe-lbl' }, label), input);
  row.set = (v) => { if (input.value !== v) input.value = v ?? ''; };
  row.input = input;
  return row;
}

export function numberField({ label, value, min, max, step = 1, onChange }) {
  const input = h('input', { class: 'pe-input', type: 'number', min, max, step, value });
  input.addEventListener('change', () => onChange?.(Number(input.value)));
  const row = h('label', { class: 'pe-field' }, h('span', { class: 'pe-lbl' }, label), input);
  row.set = (v) => { input.value = v; };
  row.input = input;
  return row;
}

export function button(label, onClick, { cls = '', title = '', disabled = false } = {}) {
  const b = h('button', { type: 'button', class: `pe-btn ${cls}`.trim(), title: title || undefined, disabled }, label);
  b.addEventListener('click', (e) => { e.preventDefault(); onClick?.(e); });
  return b;
}

export const section = (title, ...children) => h('section', { class: 'pe-section' }, title ? h('h3', null, title) : null, ...children);

export function toHex(c) {
  const s = String(c || '#000000').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  const m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(s);
  if (m) return `#${[1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, '0')).join('')}`;
  return '#000000';
}

export function debounce(fn, ms) {
  let t = null;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.cancel = () => clearTimeout(t);
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}
