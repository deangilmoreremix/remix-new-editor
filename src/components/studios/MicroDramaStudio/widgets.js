// Fields, media and the paid buttons shared by the project steps.
import { el, tip, button, CONTROL_BTN, PRIMARY_BTN, FIELD, SECTION_LABEL } from './ui.js';
import { money } from './project.js';

/** A labelled input bound to obj[key]. */
export function field(store, obj, key, label, help, { rows, options } = {}) {
  const input = el(options ? 'select' : rows ? 'textarea' : 'input', FIELD);
  if (options) for (const [value, text] of options) { const o = el('option', 'bg-black', text); o.value = value; input.appendChild(o); }
  else if (rows) input.rows = rows;
  input.value = obj[key] || '';
  input.disabled = store.busy();
  input.setAttribute('aria-label', label);
  input[options ? 'onchange' : 'oninput'] = () => { obj[key] = input.value; store.edit(); };
  const wrap = el('label', 'flex flex-col gap-1');
  wrap.append(el('span', SECTION_LABEL, label), tip(input, label, help));
  return wrap;
}

export function media(tag, url, alt) {
  const node = el(tag, tag === 'audio' ? 'w-full' : 'w-full max-h-64 object-contain bg-black rounded');
  node.src = url;
  if (tag === 'img') node.alt = alt || '';
  else { node.controls = true; node.preload = 'metadata'; }
  return node;
}

export const failure = (item) => (item.status === 'failed' ? el('p', 'text-xs text-red-300 break-words', `Failed: ${item.error || 'no reason given'}`) : null);

export const removeButton = (store, list, item, what, rerender) => {
  const b = button('Remove', `${CONTROL_BTN} text-xs text-white/60 self-start`, `Remove ${what}`, `Takes this ${what} out of the project when you save.`, () => {
    list.splice(list.indexOf(item), 1);
    store.edit();
    rerender();
  });
  b.disabled = store.busy();
  return b;
};

/** A step's main paid button, with the estimate shown beside it before it can be clicked. */
export function paidBar(store, registry, { label, hint, action, ids, empty }) {
  const wrap = el('div', 'flex flex-col sm:flex-row sm:items-center gap-2');
  const cost = el('p', 'text-xs text-white/60');
  const run = button(label, PRIMARY_BTN, label, `${hint} It is paid with your MuAPI key.`, () => store.run({ action, ...(ids && { ids }) }));
  let ready = false;
  const sync = () => { run.disabled = !!empty || store.locked() || !ready; };
  registry.push(sync);
  sync();
  if (empty) cost.textContent = empty;
  else if (!store.busy() && !store.dirty) {
    cost.textContent = 'Estimating cost…';
    store.estimate(action, ids).then((e) => { cost.textContent = e.error ? `Cost estimate not available: ${e.error}` : money(e); ready = true; sync(); });
  }
  wrap.append(run, cost);
  return wrap;
}

/** A single item's paid button: the first click shows the estimate, the second runs it. */
export function redoButton(store, registry, { label, hint, action, id, instruction, disabled }) {
  let armed = false;
  const run = button(label, `${CONTROL_BTN} text-xs font-bold text-white self-start`, label, `${hint} Click once to see the cost, again to run it.`);
  const sync = () => { run.disabled = store.locked() || !!disabled; };
  run.onclick = async () => {
    const extra = instruction?.();
    if (extra !== undefined && !extra) return;
    if (armed) { store.run({ action, ids: [id], ...(extra && { instruction: extra }) }); return; }
    run.disabled = true;
    const e = await store.estimate(action, [id]);
    armed = true;
    run.textContent = `Confirm ${label.toLowerCase()} (${e.total === null || e.total === undefined ? 'cost not available' : `$${Number(e.total).toFixed(2)}`})`;
    sync();
  };
  registry.push(sync);
  sync();
  return run;
}
