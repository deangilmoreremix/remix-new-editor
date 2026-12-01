/** Layers tab: list (drag to reorder), add buttons and layer operations. */
import { h, clear, button } from './dom.js';
import { ICONS } from './icons.js';
import { indexOfLayer, selectedLayer, layerRows, canNest, isGroup, effectivelyVisible } from './model.js';
import { effectsKey } from './effectsRunner.js';
import { pickFiles, IMAGE_ACCEPT } from './actions.js';

const miniBtn = (iconName, title, on, onClick) => {
  const b = h('button', { type: 'button', class: `pe-mini${on ? ' pe-on' : ''}`, title, 'aria-label': title, html: ICONS[iconName] });
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(e); });
  return b;
};

function thumb(editor, l) {
  const box = h('div', { class: 'pe-thumb' });
  if (l.type === 'image') {
    const src = editor.env.getSource(l);
    if (src) {
      const c = document.createElement('canvas'); const r = Math.min(68 / src.width, 68 / src.height);
      c.width = Math.max(1, Math.round(src.width * r)); c.height = Math.max(1, Math.round(src.height * r));
      c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      box.append(c);
    }
  } else if (l.type === 'text') { box.textContent = 'T'; box.style.color = l.color; box.style.background = '#2a2a2e'; }
  else if (l.type === 'shape') { box.style.background = l.fillEnabled ? l.fill : l.stroke; box.style.opacity = '.85'; }
  else if (l.type === 'gradient') {
    const st = l.gradient.stops.map((s) => `${s.color} ${Math.round(s.offset * 100)}%`).join(',');
    box.style.background = l.gradient.kind === 'radial' ? `radial-gradient(circle,${st})` : `linear-gradient(${l.gradient.angle}deg,${st})`;
  }
  return box;
}

export function createLayersPanel(editor, ui, ctx) {
  const el = h('div');
  const list = h('div', { class: 'pe-layers', role: 'list' });
  let lastSig = '';
  let dragId = null;

  const addFiles = async (accept, opts) => { const files = await pickFiles(accept, !opts?.logo); await ctx.addFiles(files, opts); };

  const urlInput = h('input', { class: 'pe-input', type: 'url', placeholder: 'https://… image URL' });
  const urlBtn = button('Add URL', async () => {
    const u = urlInput.value.trim(); if (!u) return;
    try { await editor.addImageUrl(u); urlInput.value = ''; } catch (e) { editor.toast(e.message || 'Could not load that image.', 'error'); }
  }, { cls: 'pe-sm' });
  urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') urlBtn.click(); e.stopPropagation(); });

  const sel = () => selectedLayer(editor.state);
  const withSel = (fn) => () => { const l = sel(); if (l) fn(l); else editor.toast('Select a layer first.'); };

  const adders = h('div', { class: 'pe-actions' },
    button('+ Photo', () => addFiles(IMAGE_ACCEPT, {}), { cls: 'pe-primary pe-sm', title: 'Add photos from your device' }),
    button('+ Logo / watermark', () => addFiles('image/*', { logo: true }), { cls: 'pe-sm', title: 'Place a logo bottom-right at 22% width' }),
    button('+ Text', () => editor.addText({ font: ui.text.font, color: ui.text.color, bold: ui.text.bold }), { cls: 'pe-sm' }),
    button('+ Gradient', () => editor.addGradient(), { cls: 'pe-sm' }),
    button('+ Paint layer', () => editor.addPaintLayer(), { cls: 'pe-sm' }),
  );
  const ops = h('div', { class: 'pe-actions' },
    button('Duplicate', withSel((l) => editor.duplicateLayer(l.id)), { cls: 'pe-sm' }),
    button('Merge down', withSel(async (l) => { if (indexOfLayer(editor.state, l.id) < 1) { editor.toast('Nothing below to merge into.'); return; } try { await editor.mergeDown(l.id); } catch (e) { editor.toast(e.message, 'error'); } }), { cls: 'pe-sm' }),
    button('↑', withSel((l) => editor.moveLayer(l.id, 1)), { cls: 'pe-sm', title: 'Bring forward' }),
    button('↓', withSel((l) => editor.moveLayer(l.id, -1)), { cls: 'pe-sm', title: 'Send backward' }),
    button('Delete', withSel((l) => editor.removeLayer(l.id)), { cls: 'pe-sm pe-danger' }),
  );
  const groupOps = h('div', { class: 'pe-actions' },
    button('Group', () => {
      const ids = new Set(ui.multi); if (editor.state.selectedId) ids.add(editor.state.selectedId);
      const id = editor.groupLayers([...ids]); ui.multi.clear();
      if (id) lastSig = '';
    }, { cls: 'pe-sm pe-primary', title: 'Put the selected layers (Ctrl/Shift-click to pick several) in a group' }),
    button('Ungroup', withSel((l) => { if (isGroup(l)) editor.ungroup(l.id); else editor.toast('Select a group to ungroup.'); }), { cls: 'pe-sm' }),
  );
  el.append(adders, h('div', { class: 'pe-grid2', style: { gridTemplateColumns: '1fr auto', marginBottom: '8px' } }, urlInput, urlBtn), list, ops, groupOps,
    h('p', { class: 'pe-note' }, 'Tip: drag rows to reorder (drop on a group to move into it); Ctrl/Shift-click picks several layers to Group. Paste or drop pictures anywhere in the editor to add them.'));

  function startRename(row, l, nameEl) {
    const input = h('input', { class: 'pe-input', value: l.name });
    nameEl.replaceWith(input); input.focus(); input.select();
    const done = (ok) => { if (ok && input.value.trim()) editor.renameLayer(l.id, input.value.trim()); else { lastSig = ''; refresh(); } };
    input.addEventListener('blur', () => done(true), { once: true });
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { input.value = ''; input.blur(); } });
    input.addEventListener('click', (e) => e.stopPropagation());
  }

  function refresh() {
    const st = editor.state;
    const rows = layerRows(st);
    const sig = `${st.selectedId}|${[...ui.multi].join('+')}|${st.layers.map((l) => `${l.id}:${l.name}:${l.visible}:${l.locked}:${l.clip}:${l.type}:${l.parentId || ''}:${l.collapsed ? 1 : 0}:${l.assetId || ''}:${l.mask?.assetId || ''}:${effectsKey(l)}:${editor.runner.getStrict(l) ? 1 : 0}:${l.type === 'text' ? l.text + l.color : ''}:${l.type === 'shape' ? l.fill + l.stroke : ''}`).join(',')}`;
    if (sig === lastSig) return;
    lastSig = sig;
    clear(list);
    if (!st.layers.length) { list.append(h('p', { class: 'pe-note' }, 'No layers yet. Add a photo to start.')); return; }
    rows.forEach(({ layer: l, depth }) => {
      const group = isGroup(l);
      const hiddenByParent = !effectivelyVisible(st.layers, l);
      const nameEl = h('span', { class: 'pe-name', title: 'Double-click to rename' }, l.name);
      const caret = group ? miniBtn(l.collapsed ? 'right' : 'down', l.collapsed ? 'Expand group' : 'Collapse group', false, () => editor.updateLayer(l.id, { collapsed: !l.collapsed })) : null;
      const row = h('div', { class: `pe-layer${l.id === st.selectedId ? ' pe-sel' : ''}${ui.multi.has(l.id) ? ' pe-multi' : ''}${hiddenByParent ? ' pe-dim' : ''}${group ? ' pe-group' : ''}`, role: 'listitem', draggable: 'true', 'data-id': l.id, style: { marginLeft: `${depth * 14}px` } },
        caret, thumb(editor, l), nameEl,
        group ? h('span', { class: 'pe-tag', title: 'Layer group' }, 'group') : null,
        l.clip ? h('span', { class: 'pe-tag', title: 'Clipped to the layer below' }, 'clip') : null,
        l.mask ? h('span', { class: 'pe-tag', title: 'Has a mask' }, 'mask') : null,
        (l.effects || []).length ? h('span', { class: 'pe-tag', title: 'Has effects' }, `fx${l.effects.length}`) : null,
        miniBtn(l.locked ? 'lock' : 'unlock', l.locked ? 'Unlock' : 'Lock', l.locked, () => editor.updateLayer(l.id, { locked: !l.locked })),
        miniBtn(l.visible ? 'eye' : 'eyeOff', l.visible ? 'Hide' : 'Show', false, () => editor.updateLayer(l.id, { visible: !l.visible })),
      );
      row.addEventListener('click', (e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey) {
          if (ui.multi.has(l.id)) ui.multi.delete(l.id); else ui.multi.add(l.id);
          if (st.selectedId) ui.multi.add(st.selectedId);
          lastSig = ''; refresh(); return;
        }
        ui.multi.clear();
        editor.selectLayer(l.id);
      });
      nameEl.addEventListener('dblclick', (e) => { e.stopPropagation(); startRename(row, l, nameEl); });
      const zone = (e) => { const r = row.getBoundingClientRect(); const t = (e.clientY - r.top) / r.height; return group && t > 0.25 && t < 0.75 ? 'into' : t < 0.5 ? 'above' : 'below'; };
      const clearOver = () => row.classList.remove('pe-over', 'pe-over-top', 'pe-over-bottom');
      row.addEventListener('dragstart', (e) => { dragId = l.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.id); });
      row.addEventListener('dragover', (e) => {
        if (!dragId || dragId === l.id) return;
        const where = zone(e);
        if (!canNest(editor.state, dragId, where === 'into' ? l.id : l.parentId || null)) return;
        e.preventDefault(); clearOver();
        row.classList.add(where === 'into' ? 'pe-over' : where === 'above' ? 'pe-over-top' : 'pe-over-bottom');
      });
      row.addEventListener('dragleave', clearOver);
      row.addEventListener('drop', (e) => {
        e.preventDefault(); const where = zone(e); clearOver();
        if (dragId && dragId !== l.id) editor.placeLayer(dragId, l.id, where);
        dragId = null;
      });
      row.addEventListener('dragend', () => { dragId = null; });
      list.append(row);
    });
  }
  return { el, refresh };
}
