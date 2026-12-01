/** Right-hand panel: tab strip + the six tabs. Only the visible tab is kept up to date. */
import { h } from './dom.js';
import { createLayersPanel } from './layersPanel.js';
import { createAdjustPanel } from './adjustPanel.js';
import { createEffectsPanel } from './effectsPanel.js';
import { createSelectPanel } from './selectPanel.js';
import { createCollagePanel } from './collagePanel.js';
import { createCanvasPanel } from './canvasPanel.js';
import { createExportPanel } from './exportPanel.js';

export function createPanels(editor, ui, ctx) {
  const el = h('aside', { class: 'pe-panel', 'aria-label': 'Panels' });
  const tabs = h('div', { class: 'pe-tabs', role: 'tablist' });
  const body = h('div', { class: 'pe-body' });
  el.append(tabs, body);
  const pctx = { ...ctx, switchTab: (id) => setTab(id) };
  const defs = [
    ['layers', 'Layers', createLayersPanel(editor, ui, pctx)],
    ['adjust', 'Adjust', createAdjustPanel(editor, ui, pctx)],
    ['effects', 'Effects', createEffectsPanel(editor, ui, pctx)],
    ['select', 'Select', createSelectPanel(editor, ui, pctx)],
    ['collage', 'Collage', createCollagePanel(editor, ui, pctx)],
    ['canvas', 'Canvas', createCanvasPanel(editor, ui, pctx)],
    ['export', 'Export', createExportPanel(editor, ui, pctx)],
  ];
  let active = 'layers';
  const tabBtns = new Map();
  defs.forEach(([id, label]) => {
    const b = h('button', { type: 'button', class: 'pe-tab', role: 'tab', 'data-tab': id }, label);
    b.addEventListener('click', () => setTab(id));
    tabs.append(b); tabBtns.set(id, b);
  });
  defs.forEach(([id, , p]) => { p.el.hidden = id !== active; body.append(p.el); });

  function setTab(id) {
    active = id;
    defs.forEach(([k, , p]) => { p.el.hidden = k !== id; });
    tabBtns.forEach((b, k) => { b.classList.toggle('pe-on', k === id); b.setAttribute('aria-selected', String(k === id)); });
    refresh();
  }
  function refresh() { defs.find(([k]) => k === active)?.[2].refresh(); }
  setTab('layers');
  return { el, refresh, setTab, get active() { return active; } };
}
