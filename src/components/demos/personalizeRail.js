// personalizeRail.js
//
// The reusable expandable sidebar for ONE demo card.
//
//   createPersonalizeRail(frame, { store })
//
// Collapsed it is a slim "Personalize" tab on the right edge of the card's
// video; click it and the inputs come up. It lives entirely INSIDE the video
// frame: it is appended as one child and never touches the card's title,
// description or action buttons. All state is the shared store, so every
// card's sidebar shows the same details and personalizes together.
//
// Vanilla DOM + inline styles so it needs no stylesheet and works on every
// card factory. Visitor text is only ever set through .value / textContent.

import { fetchBrandFromUrl, normalizeWebsiteUrl } from './brandDiscovery.js';
import { MAX_FIELD_LENGTH } from './personalizeLiveRecipes.js';

const NEON = '#d9ff00';
const TAB_W = 26;
const PANEL_W = 200;
const SHEET_BELOW = 280; // frames narrower than this get a bottom sheet, not a side panel

const FIELDS = [
  { key: 'firstName', label: 'First name', placeholder: 'Alex' },
  { key: 'company', label: 'Company', placeholder: 'Acme Co' },
  { key: 'title', label: 'Role', placeholder: 'Founder' },
  { key: 'painPoint', label: 'Offer or message', placeholder: 'Cut your editing time in half' },
];

let uid = 0;

function el(tag, style = {}, props = {}) {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  Object.assign(node, props);
  return node;
}

export function createPersonalizeRail(frame, { store }) {
  const id = `sv-pz-rail-${++uid}`;
  let open = false;
  let sheet = false;
  let abort = null;

  const root = el('div', { position: 'absolute', zIndex: '30', display: 'flex', pointerEvents: 'none' });
  root.setAttribute('data-pz-rail', '');

  // ---- tab (collapsed state) ------------------------------------------------
  const tab = el('button', {
    pointerEvents: 'auto', cursor: 'pointer', border: '0', color: NEON, fontWeight: '700', fontSize: '11px',
    letterSpacing: '.08em', background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(6px)', borderLeft: `1px solid ${NEON}73`,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  }, { type: 'button', textContent: '✦ Personalize' });
  tab.setAttribute('aria-expanded', 'false');
  tab.setAttribute('aria-controls', id);
  tab.setAttribute('aria-label', 'Personalize this demo');

  // ---- panel (expanded state) ----------------------------------------------
  const panel = el('div', {
    pointerEvents: 'auto', overflowY: 'auto', background: 'rgba(13,13,16,.95)', backdropFilter: 'blur(8px)',
    color: '#fff', font: '12px/1.35 system-ui, sans-serif', padding: '9px 10px', boxSizing: 'border-box',
    borderLeft: `1px solid ${NEON}73`, display: 'none',
  }, { id });
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Personalize this demo');

  const header = el('div', { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' });
  const title = el('strong', { fontSize: '12px' }, { textContent: 'Personalize' });
  const closeBtn = el('button', { background: 'none', border: '0', color: '#9aa0aa', cursor: 'pointer', fontSize: '11px', padding: '2px 4px' }, { type: 'button', textContent: 'Close ✕' });
  closeBtn.setAttribute('aria-label', 'Close personalize sidebar');
  header.append(title, closeBtn);

  const inputStyle = {
    width: '100%', boxSizing: 'border-box', marginTop: '2px', padding: '5px 7px', borderRadius: '7px', fontSize: '11.5px',
    border: '1px solid rgba(255,255,255,.16)', background: 'rgba(255,255,255,.06)', color: '#fff',
  };
  const labelStyle = { display: 'block', fontSize: '9px', letterSpacing: '.12em', textTransform: 'uppercase', color: '#9aa0aa' };
  const miniBtn = { border: `1px solid ${NEON}8c`, color: NEON, background: 'transparent', borderRadius: '7px', padding: '5px 7px', fontSize: '10.5px', fontWeight: '700', cursor: 'pointer' };
  const inputs = new Map();

  const field = (key, label, placeholder, extra = {}) => {
    const wrap = el('div', { marginBottom: '5px', ...(extra.wrap || {}) });
    const lab = el('label', labelStyle, { textContent: label, htmlFor: `${id}-${key}` });
    const input = el('input', inputStyle, { id: `${id}-${key}`, type: 'text', placeholder, autocomplete: 'off', maxLength: MAX_FIELD_LENGTH });
    wrap.append(lab, input);
    inputs.set(key, input);
    return { wrap, input };
  };

  // website + auto-fill
  const siteWrap = el('div', { marginBottom: '4px' });
  siteWrap.appendChild(el('label', labelStyle, { textContent: 'Your website', htmlFor: `${id}-site` }));
  const siteRow = el('div', { display: 'flex', gap: '5px', marginTop: '2px' });
  const siteInput = el('input', { ...inputStyle, marginTop: '0', minWidth: '0', flex: '1' }, { id: `${id}-site`, type: 'text', placeholder: 'acme.com', autocomplete: 'off', inputMode: 'url' });
  const fillBtn = el('button', miniBtn, { type: 'button', textContent: 'Auto-fill' });
  siteRow.append(siteInput, fillBtn);
  siteWrap.appendChild(siteRow);
  const status = el('div', { fontSize: '10px', marginBottom: '2px' });
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  panel.append(header, siteWrap, status);
  FIELDS.forEach((f) => panel.appendChild(field(f.key, f.label, f.placeholder).wrap));

  const footer = el('div', { display: 'flex', gap: '10px', paddingTop: '2px' });
  const sampleBtn = el('button', { background: 'none', border: '0', color: '#9aa0aa', textDecoration: 'underline', cursor: 'pointer', fontSize: '10px', padding: '0' }, { type: 'button', textContent: 'Use sample data' });
  const clearBtn = el('button', { background: 'none', border: '0', color: '#9aa0aa', textDecoration: 'underline', cursor: 'pointer', fontSize: '10px', padding: '0' }, { type: 'button', textContent: 'Clear' });
  footer.append(sampleBtn, clearBtn);
  panel.appendChild(footer);

  root.append(tab, panel);

  // ---- layout ---------------------------------------------------------------
  function layout() {
    sheet = frame.clientWidth > 0 && frame.clientWidth < SHEET_BELOW;
    if (sheet) {
      Object.assign(root.style, { top: 'auto', bottom: '0', left: open ? '0' : 'auto', right: '0', height: 'auto', flexDirection: 'column', alignItems: 'flex-end' });
      Object.assign(tab.style, { width: 'auto', height: 'auto', writingMode: 'horizontal-tb', padding: '5px 10px', borderRadius: '10px 0 0 0', borderTop: `1px solid ${NEON}73` });
      header.style.paddingRight = '0';
      Object.assign(panel.style, { width: '100%', maxHeight: `${Math.max(120, Math.round(frame.clientHeight * 0.8))}px`, borderLeft: '0', borderTop: `1px solid ${NEON}73` });
    } else {
      Object.assign(root.style, { top: '0', bottom: '0', left: 'auto', right: '0', height: '', flexDirection: 'row', alignItems: 'stretch' });
      Object.assign(tab.style, { width: `${TAB_W}px`, height: '100%', writingMode: 'vertical-rl', padding: '0', borderRadius: '0', borderTop: '0' });
      // The card's own duration pill sits at the frame's top-right corner: keep Close clear of it.
      header.style.paddingRight = '46px';
      Object.assign(panel.style, { width: `${PANEL_W}px`, maxHeight: '', height: '100%', borderTop: '0', borderLeft: `1px solid ${NEON}73` });
    }
  }

  function setOpen(next, { focus = true } = {}) {
    open = next;
    layout();
    panel.style.display = open ? 'block' : 'none';
    tab.style.display = open ? 'none' : 'flex';
    tab.setAttribute('aria-expanded', String(open));
    if (open) {
      store.enable();
      if (focus) (inputs.get('firstName') || siteInput).focus();
    } else if (focus) {
      tab.focus();
    }
  }

  // ---- state sync (never overwrite the field being typed in) ---------------
  function sync() {
    const { inputs: values, website } = store.get();
    for (const [key, input] of inputs) {
      if (document.activeElement !== input && input.value !== (values[key] ?? '')) input.value = values[key] ?? '';
    }
    if (document.activeElement !== siteInput && siteInput.value !== website) siteInput.value = website;
  }
  const unsubscribe = store.subscribe(sync);
  sync();

  // ---- events ---------------------------------------------------------------
  tab.addEventListener('click', () => setOpen(true));
  closeBtn.addEventListener('click', () => setOpen(false));
  for (const [key, input] of inputs) input.addEventListener('input', () => store.setInput(key, input.value));
  siteInput.addEventListener('input', () => store.setWebsite(siteInput.value));
  siteInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fillBtn.click(); } });
  sampleBtn.addEventListener('click', () => store.useSample());
  clearBtn.addEventListener('click', () => store.clear());

  fillBtn.addEventListener('click', async () => {
    const website = siteInput.value;
    status.style.color = '#ff9a9a';
    if (!normalizeWebsiteUrl(website)) { status.textContent = 'Enter a website like acme.com'; return; }
    abort?.abort();
    abort = new AbortController();
    fillBtn.disabled = true;
    status.style.color = '#9aa0aa';
    status.textContent = 'Looking…';
    try {
      store.applyBrand(await fetchBrandFromUrl(website, { signal: abort.signal }));
      status.style.color = NEON;
      status.textContent = 'Pulled your brand';
    } catch (err) {
      if (err?.name === 'AbortError') return;
      status.style.color = '#ff9a9a';
      status.textContent = err?.message || 'Lookup failed';
    } finally {
      fillBtn.disabled = false;
    }
  });

  // The card is clickable (and `role=button`) in some places: nothing that
  // happens in the sidebar may reach it, or typing a space would open the demo.
  ['click', 'dblclick', 'pointerdown', 'mousedown', 'touchstart', 'keydown', 'keyup', 'keypress', 'focusin'].forEach((type) => {
    root.addEventListener(type, (e) => {
      if (type === 'keydown' && e.key === 'Escape' && open) setOpen(false);
      e.stopPropagation();
    });
  });

  let resizeObs = null;
  if (typeof window.ResizeObserver === 'function') {
    resizeObs = new window.ResizeObserver(() => layout());
    resizeObs.observe(frame);
  }

  if (getComputedStyle(frame).position === 'static') frame.style.position = 'relative';
  layout();
  frame.appendChild(root);

  return {
    el: root,
    open: () => setOpen(true),
    close: () => setOpen(false),
    isOpen: () => open,
    destroy() {
      abort?.abort();
      unsubscribe();
      resizeObs?.disconnect();
      root.remove();
    },
  };
}
