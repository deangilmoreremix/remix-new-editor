// Shared 3-zone "workbench" layout for Template Studio and Cinema Template
// Studio.
//
//   Inputs (always visible) | Advanced (one tab at a time) | Preview + Output
//   --------------------- sticky action bar (Generate) -----------------------
//
// The studios build their sections as before and append them to `leftPanel`.
// Each section is tagged with `data-ws-tab="<tabId>"`; untagged nodes are
// essentials and stay in the Inputs zone, and `data-ws-tab="bar"` nodes go to
// the sticky action bar. Everything stays inside `leftPanel`/the DOM (inactive
// tabs are only `hidden`), so existing querySelector / event wiring keeps
// working.

import { WORKBENCH_THEME } from '../../lib/workbenchTheme.js';

const WB = WORKBENCH_THEME;
const GRID_ADVANCED = 'grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)_440px]';
const GRID_QUICK = 'grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[minmax(360px,520px)_minmax(0,1fr)]';

function readMode(storageKey, fallback) {
  try {
    const v = window.localStorage.getItem(storageKey);
    return v === 'quick' || v === 'advanced' ? v : fallback;
  } catch {
    return fallback;
  }
}

function writeMode(storageKey, mode) {
  try { window.localStorage.setItem(storageKey, mode); } catch { /* storage unavailable */ }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/**
 * @param {object} opts
 * @param {HTMLElement} opts.leftPanel  holds every tagged section (becomes a `contents` wrapper)
 * @param {HTMLElement} opts.rightPanel preview + output
 * @param {{id:string,label:string}[]} opts.tabs  advanced tabs, in display order
 * @param {string} [opts.storageKey]    remembers Quick / Advanced
 * @param {'quick'|'advanced'} [opts.defaultMode]
 * @param {(mode:string)=>void} [opts.onModeChange]
 */
export function arrangeWorkbench({ leftPanel, rightPanel, tabs, storageKey = 'studio_workbench_mode', defaultMode = 'advanced', onModeChange }) {
  const nodes = Array.from(leftPanel.children);
  const byTab = new Map(tabs.map((t) => [t.id, []]));
  const inputNodes = [];
  const barNodes = [];
  nodes.forEach((node) => {
    const id = node.dataset?.wsTab;
    if (id === 'bar') barNodes.push(node);
    else if (id && byTab.has(id)) byTab.get(id).push(node);
    else inputNodes.push(node);
  });
  const activeTabs = tabs.filter((t) => byTab.get(t.id).length);

  // Zones
  const inputsZone = el('section', WB.zone);
  inputsZone.dataset.wsZone = 'inputs';
  inputsZone.setAttribute('aria-label', 'Inputs');
  inputNodes.forEach((n) => { n.classList.remove('mt-6'); n.classList.add('mt-4', 'first:mt-0'); inputsZone.appendChild(n); });

  const tabsZone = el('section', WB.zone);
  tabsZone.dataset.wsZone = 'advanced';
  tabsZone.setAttribute('aria-label', 'Advanced settings');
  const tabList = el('div', 'sticky top-0 z-10 -mx-1 mb-4 flex flex-wrap gap-1 bg-[#0a0a0b]/90 px-1 pb-2 backdrop-blur');
  tabList.setAttribute('role', 'tablist');
  tabsZone.appendChild(tabList);

  const panels = new Map();
  const tabButtons = new Map();
  let activeId = activeTabs[0]?.id || null;
  const select = (id) => {
    activeId = id;
    panels.forEach((panel, pid) => panel.classList.toggle('hidden', pid !== id));
    tabButtons.forEach((btn, pid) => {
      btn.className = pid === id ? WB.tabActive : WB.tab;
      btn.setAttribute('aria-selected', pid === id ? 'true' : 'false');
    });
    // Sections that mirror values set from code (e.g. Creative Intelligence
    // previews) re-read them whenever their tab is shown.
    panels.get(id)?.querySelectorAll('[data-refresh-on-show]').forEach((n) => n.dispatchEvent(new Event('ws:refresh')));
  };
  activeTabs.forEach((t) => {
    const btn = el('button', WB.tab, t.label);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.dataset.wsTabBtn = t.id;
    btn.dataset.help = `workbench tab ${t.id}`; // hover help copy: lib/help/studioHelp.js
    btn.onclick = () => select(t.id);
    const dot = el('span', WB.dot);
    dot.dataset.wsDot = '';
    dot.classList.add('hidden');
    btn.appendChild(dot);
    tabList.appendChild(btn);
    tabButtons.set(t.id, btn);

    const panel = el('div', 'hidden space-y-4');
    panel.setAttribute('role', 'tabpanel');
    panel.dataset.wsPanel = t.id;
    byTab.get(t.id).forEach((n) => { n.classList.remove('mt-6'); panel.appendChild(n); });
    // Dot = the user touched something in this tab.
    const mark = () => dot.classList.remove('hidden');
    ['input', 'change'].forEach((evt) => panel.addEventListener(evt, mark));
    panels.set(t.id, panel);
    tabsZone.appendChild(panel);
  });
  if (activeId) select(activeId);

  rightPanel.className = `${WB.zoneLast} space-y-4`;
  rightPanel.dataset.wsZone = 'output';

  // Sticky action bar
  const actionBar = el('div', WB.actionBar);
  actionBar.dataset.wsActionBar = '';
  barNodes.forEach((n) => {
    n.className = n.className.replace(/\bmt-\d+\b/g, '').trim();
    actionBar.appendChild(n);
  });

  // Mode toggle (Quick = essentials + output only)
  let mode = readMode(storageKey, defaultMode);
  const grid = el('div', GRID_ADVANCED);
  const seg = el('div', WB.segment);
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'Studio mode');
  const modeBtns = {};
  ['quick', 'advanced'].forEach((m) => {
    const b = el('button', WB.segmentBtn, m === 'quick' ? 'Quick' : 'Advanced');
    b.type = 'button';
    b.dataset.wsMode = m;
    b.dataset.help = `workbench mode ${m}`;
    b.onclick = () => setMode(m);
    modeBtns[m] = b;
    seg.appendChild(b);
  });

  // Phones/tablets: one zone at a time.
  const mobileNav = el('div', 'flex shrink-0 gap-1 border-b border-white/10 bg-black/40 px-4 py-2 xl:hidden');
  const mobileBtns = {};
  let mobileActive = 'inputs';
  const zonesById = { inputs: inputsZone, advanced: tabsZone, output: rightPanel };
  const applyMobile = () => {
    Object.entries(zonesById).forEach(([id, zone]) => {
      zone.classList.toggle('hidden', id !== mobileActive);
      zone.classList.toggle('xl:block', true);
    });
    Object.entries(mobileBtns).forEach(([id, b]) => { b.className = id === mobileActive ? WB.tabActive : WB.tab; });
  };
  [['inputs', 'Inputs'], ['advanced', 'Advanced'], ['output', 'Output']].forEach(([id, label]) => {
    const b = el('button', WB.tab, label);
    b.type = 'button';
    b.dataset.help = `workbench zone ${id}`;
    b.onclick = () => { mobileActive = id; applyMobile(); };
    mobileBtns[id] = b;
    mobileNav.appendChild(b);
  });

  function setMode(next) {
    mode = next === 'quick' ? 'quick' : 'advanced';
    writeMode(storageKey, mode);
    grid.className = mode === 'quick' ? GRID_QUICK : GRID_ADVANCED;
    tabsZone.style.display = mode === 'quick' ? 'none' : '';
    mobileBtns.advanced.style.display = mode === 'quick' ? 'none' : '';
    if (mode === 'quick' && mobileActive === 'advanced') mobileActive = 'inputs';
    Object.entries(modeBtns).forEach(([m, b]) => { b.className = m === mode ? WB.segmentBtnActive : WB.segmentBtn; });
    applyMobile();
    onModeChange?.(mode);
  }

  leftPanel.className = 'contents';
  leftPanel.appendChild(inputsZone);
  leftPanel.appendChild(tabsZone);
  grid.appendChild(leftPanel);
  grid.appendChild(rightPanel);
  setMode(mode);

  // A field that fails validation must never sit hidden in another zone or tab:
  // below xl only one zone shows at a time, but Generate stays in the action bar.
  // When a field is flagged `aria-invalid="true"`, bring its zone/tab to the front
  // and focus it (the studios' own validation focuses it too, but while hidden).
  const revealField = (target) => {
    const panel = target.closest('[data-ws-panel]');
    if (panel) {
      if (mode === 'quick') setMode('advanced');
      select(panel.dataset.wsPanel);
      mobileActive = 'advanced';
    } else {
      mobileActive = 'inputs';
    }
    applyMobile();
    requestAnimationFrame(() => target.focus?.());
  };
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver((records) => {
      const hit = records.find((r) => r.target.getAttribute?.('aria-invalid') === 'true');
      if (hit) revealField(hit.target);
    }).observe(leftPanel, { subtree: true, attributes: true, attributeFilter: ['aria-invalid'] });
  }

  /** Open an advanced tab (e.g. when an error points at a field inside it). */
  const openTab = (id) => {
    if (!panels.has(id)) return;
    if (mode === 'quick') setMode('advanced');
    select(id);
  };

  /**
   * Bring the Output zone to the front (phones/tablets show one zone at a time, so a finished result would otherwise
   * land in a hidden zone). A no-op on xl, where all zones are always visible.
   */
  const showOutput = () => {
    mobileActive = 'output';
    applyMobile();
    rightPanel.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  return { grid, actionBar, modeToggle: seg, mobileNav, openTab, showOutput, setMode, getMode: () => mode, inputsZone, tabsZone };
}
