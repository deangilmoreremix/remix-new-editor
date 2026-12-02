/** Effects tab: a non-destructive, reorderable stack of engine tools per image layer. */
import { h, clear, button, selectField, section } from './dom.js';
import { renderControls } from './controls.js';
import { EFFECT_TOOLS, getEffectTool, effectDefaults } from './effectsRunner.js';
import { selectedLayer } from './model.js';
import { createChipsSection, createRetouchSection } from './retouchPanel.js';

const groups = () => {
  const m = new Map();
  EFFECT_TOOLS.forEach((t) => { if (!m.has(t.group)) m.set(t.group, []); m.get(t.group).push(t); });
  return [...m.entries()];
};

export function createEffectsPanel(editor, ui) {
  const el = h('div');
  const chips = createChipsSection(editor);
  const retouch = createRetouchSection(editor, ui);
  let sig = '';
  let status = null;
  const open = new Set();
  const controlsById = new Map(); // effect id -> { ctl, json } so undo/redo can move the sliders back
  let pick = EFFECT_TOOLS[0].slug;

  function build(l) {
    clear(el);
    controlsById.clear();
    el.append(chips);
    const sel = h('select', { class: 'pe-input', 'aria-label': 'Choose an effect' }, groups().map(([g, tools]) => h('optgroup', { label: g }, tools.map((t) => h('option', { value: t.slug, selected: t.slug === pick }, t.name)))));
    sel.addEventListener('change', () => { pick = sel.value; });
    status = h('p', { class: 'pe-note' });
    el.append(
      section('Add an effect',
        h('div', { style: { display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px' } }, sel, button('Add', () => { editor.addEffect(l.id, pick); const fx = editor.state.layers.find((q) => q.id === l.id).effects; open.add(fx[fx.length - 1].id); }, { cls: 'pe-primary pe-sm' })),
        h('p', { class: 'pe-note' }, 'Effects run on a copy; the original photo is kept. Order matters: they apply top to bottom. Remove or reorder any time.'),
        button('Remove background (AI, on device)', () => { editor.addEffect(l.id, 'remove-background'); }, { cls: 'pe-sm' }),
        status),
    );
    el.append(retouch.el);
    const fxs = l.effects || [];
    if (!fxs.length) el.append(h('p', { class: 'pe-note' }, 'No effects on this layer yet.'));
    fxs.forEach((e, i) => {
      const tool = getEffectTool(e.slug);
      if (!tool) return;
      const body = h('div', { class: 'pe-fxbody' });
      if (tool.controls?.length) {
        const ctl = renderControls(tool.controls, { ...effectDefaults(e.slug), ...e.values }, (key, value, final) => editor.updateEffect(l.id, e.id, { [key]: value }, final));
        controlsById.set(e.id, { ctl, json: JSON.stringify(e.values || {}) });
        body.append(ctl);
      } else body.append(h('p', { class: 'pe-note' }, tool.description || 'No settings.'));
      body.append(button('Reset to defaults', () => { editor.updateEffect(l.id, e.id, effectDefaults(e.slug), true); sig = ''; refresh(); }, { cls: 'pe-sm' }));
      body.hidden = !open.has(e.id);
      const head = h('header', null,
        h('input', { type: 'checkbox', checked: e.enabled !== false, title: 'Enable / disable', 'aria-label': 'Enable effect' }),
        h('b', null, `${i + 1}. ${tool.name}`),
        button('↑', () => editor.moveEffect(l.id, e.id, -1), { cls: 'pe-sm', disabled: i === 0, title: 'Move up (applies earlier)' }),
        button('↓', () => editor.moveEffect(l.id, e.id, 1), { cls: 'pe-sm', disabled: i === fxs.length - 1, title: 'Move down' }),
        button('✕', () => { open.delete(e.id); editor.removeEffect(l.id, e.id); }, { cls: 'pe-sm pe-danger', title: 'Remove effect' }));
      head.querySelector('input').addEventListener('change', (ev) => editor.setEffectEnabled(l.id, e.id, ev.target.checked));
      head.querySelector('input').addEventListener('click', (ev) => ev.stopPropagation());
      head.addEventListener('click', (ev) => { if (ev.target.closest('button,input')) return; if (open.has(e.id)) open.delete(e.id); else open.add(e.id); body.hidden = !open.has(e.id); });
      el.append(h('div', { class: `pe-fx${e.enabled === false ? ' pe-off' : ''}` }, head, body));
    });
  }

  function refresh() {
    const l = selectedLayer(editor.state);
    if (!l || l.type !== 'image') {
      if (sig !== 'none') { sig = 'none'; clear(el); el.append(h('p', { class: 'pe-note' }, 'Select a photo layer to add effects. Text, shapes and gradients have no pixel effects.')); }
      return;
    }
    const s = `${l.id}|${(l.effects || []).map((e) => `${e.id}:${e.slug}:${e.enabled !== false}`).join(',')}`;
    if (s !== sig) { sig = s; build(l); } else {
      // same effects, but a value may have changed through undo / redo: bring the controls (and their conditional rows) back in line
      (l.effects || []).forEach((e) => {
        const c = controlsById.get(e.id);
        const json = JSON.stringify(e.values || {});
        if (c && c.json !== json) { c.json = json; c.ctl.update({ ...effectDefaults(e.slug), ...e.values }); }
      });
    }
    if (status) {
      const st = editor.effectState(l);
      status.textContent = st.error ? `⚠ ${st.error}` : st.pending ? 'Processing…' : (l.effects || []).length ? 'Up to date.' : '';
    }
  }
  return { el, refresh };
}
