// personalizeRail.js
//
// The reusable expandable sidebar for ONE demo card.
//
//   createPersonalizeRail(frame, { store })
//
// Collapsed it is a slim "Personalize" tab on the left edge of the card's
// video; click it and the inputs come up. It lives entirely INSIDE the video
// frame: it is appended as one child and never touches the card's title,
// description or action buttons. All state is the shared store, so every
// card's sidebar shows the same details and personalizes together.
//
// Vanilla DOM + inline styles so it needs no stylesheet and works on every
// card factory. Visitor text is only ever set through .value / textContent.

import { fetchBrandFromUrl, normalizeWebsiteUrl } from './brandDiscovery.js';
import { MAX_FIELD_LENGTH } from './personalizeLiveRecipes.js';
import { isApprovalStale } from './personalizeStore.js';
// The same tokens the personalization modal uses, so the rail looks like the modal (and follows each app's palette).
import { C, labelStyle as modalLabel, hintStyle as modalHint, inputStyle as modalInput } from '../../features/personalization/shared/personalization/guided/tokens';

const NEON = C.cyan;
const TAB_W = 26;
const PANEL_W = 300;
const SHEET_BELOW = 520; // frames narrower than this get a bottom sheet, not a side panel

const FIELDS = [
  { key: 'firstName', label: 'First name', placeholder: 'Alex' },
  { key: 'company', label: 'Company', placeholder: 'Acme Co' },
  { key: 'title', label: 'Role', placeholder: 'Founder' },
  { key: 'painPoint', label: 'Offer or message', placeholder: 'Cut your editing time in half' },
];

let uid = 0;

const UNITLESS = new Set(['lineHeight', 'fontWeight', 'opacity', 'zIndex', 'flex']);
const css = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' && !UNITLESS.has(k) ? `${v}px` : v]));

function el(tag, style = {}, props = {}) {
  const node = document.createElement(tag);
  Object.assign(node.style, css(style));
  Object.assign(node, props);
  return node;
}

export function createPersonalizeRail(frame, { store, onPreviewApprove = null, onPractice = null }) {
  const id = `sv-pz-rail-${++uid}`;
  let open = false;
  let sheet = false;
  let abort = null;

  const root = el('div', { position: 'absolute', zIndex: '30', display: 'flex', pointerEvents: 'none' });
  root.setAttribute('data-pz-rail', '');

  // ---- tab (collapsed state) ------------------------------------------------
  const tab = el('button', {
    pointerEvents: 'auto', cursor: 'pointer', border: '0', color: C.cyan, fontWeight: '800', fontSize: '11px', textTransform: 'uppercase',
    letterSpacing: '.08em', background: C.modal, borderRight: `1px solid ${C.borderStrong}`,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  }, { type: 'button', textContent: '✦ Personalize' });
  tab.setAttribute('aria-expanded', 'false');
  tab.setAttribute('aria-controls', id);
  tab.setAttribute('aria-label', 'Personalize this demo');

  // ---- panel (expanded state) ----------------------------------------------
  const panel = el('div', {
    pointerEvents: 'auto', overflowY: 'auto', background: C.panel, color: C.text,
    fontFamily: 'inherit', fontSize: '13px', lineHeight: '1.45', padding: '12px 16px', boxSizing: 'border-box',
    borderRight: `1px solid ${C.borderStrong}`, display: 'none',
  }, { id });
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Personalize this demo');

  const header = el('div', { display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '8px' });
  const tile = el('span', { flex: '0 0 auto', width: 22, height: 22, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', background: C.cyanSoft, border: `1px solid ${C.cyanBorder}`, color: C.cyan, fontSize: '11px' }, { textContent: '✦' });
  tile.setAttribute('aria-hidden', 'true');
  const titleWrap = el('div', { flex: '1', minWidth: '0' });
  const title = el('strong', { display: 'block', fontSize: '13px', fontWeight: '700', color: C.text, lineHeight: '22px' }, { textContent: 'Personalize' });
  titleWrap.append(title);
  const closeBtn = el('button', { background: 'none', border: '0', color: C.muted, cursor: 'pointer', fontSize: '12px', padding: '2px 4px', flex: '0 0 auto' }, { type: 'button', textContent: '✕' });
  closeBtn.setAttribute('aria-label', 'Close personalize sidebar');
  header.append(tile, titleWrap, closeBtn);

  const inputStyle = { ...modalInput, minHeight: 38, boxSizing: 'border-box', marginTop: 3, padding: '0 11px', fontSize: 14, borderRadius: 9 };
  const labelStyle = { ...modalLabel, fontSize: 11 };
  // Action buttons wear the internal studios' own classes (outlined, 8px corners, neon for the main action).
  const studioBtn = (tag, className, style, props) => { const b = el(tag, style, { type: 'button', ...props }); b.className = className; return b; };
  const inputs = new Map();

  const field = (key, label, placeholder, extra = {}) => {
    const wrap = el('div', { marginBottom: '10px', ...(extra.wrap || {}) });
    const lab = el('label', labelStyle, { textContent: label, htmlFor: `${id}-${key}` });
    const input = el('input', inputStyle, { id: `${id}-${key}`, type: 'text', placeholder, autocomplete: 'off', maxLength: MAX_FIELD_LENGTH });
    wrap.append(lab, input);
    inputs.set(key, input);
    return { wrap, input };
  };

  // website + auto-fill
  const siteWrap = el('div', { marginBottom: '10px' });
  const siteHead = el('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' });
  siteHead.appendChild(el('label', labelStyle, { textContent: 'Your website', htmlFor: `${id}-site` }));
  const fillBtn = el('button', { background: 'none', border: '0', padding: '0', cursor: 'pointer', color: C.cyan, font: 'inherit', fontSize: '11px', fontWeight: '800', letterSpacing: '.06em', textTransform: 'uppercase' }, { type: 'button', textContent: 'Auto-fill' });
  siteHead.appendChild(fillBtn);
  const siteInput = el('input', { ...inputStyle, width: '100%' }, { id: `${id}-site`, type: 'text', placeholder: 'acme.com', autocomplete: 'off', inputMode: 'url' });
  siteWrap.append(siteHead, siteInput);
  const status = el('div', { ...modalHint, marginBottom: '2px' });
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  // Brand colour swatches (shown after a website lookup found more than one colour).
  const swatchRow = el('div', { display: 'none', gap: '6px', alignItems: 'center', marginBottom: '6px', flexWrap: 'wrap' });
  panel.append(header, siteWrap, status, swatchRow);
  const moreWrap = el('div', { display: 'none' });
  const moreBtn = el('button', { background: 'none', border: '0', color: C.cyan, cursor: 'pointer', fontSize: '11px', fontWeight: '700', padding: '2px 0 6px' }, { type: 'button', textContent: 'More details +' });
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.addEventListener('click', () => {
    const show = moreWrap.style.display === 'none';
    moreWrap.style.display = show ? 'block' : 'none';
    moreBtn.setAttribute('aria-expanded', String(show));
    moreBtn.textContent = show ? 'Fewer details −' : 'More details +';
  });
  FIELDS.forEach((f, i) => (i === 0 ? panel : moreWrap).appendChild(field(f.key, f.label, f.placeholder).wrap));
  panel.append(moreBtn, moreWrap);

  const footer = el('div', { display: 'flex', gap: '10px', paddingTop: '2px' });
  const sampleBtn = el('button', { background: 'none', border: '0', color: C.muted, textDecoration: 'underline', cursor: 'pointer', fontSize: '12px', padding: '0' }, { type: 'button', textContent: 'Use sample data' });
  const clearBtn = el('button', { background: 'none', border: '0', color: C.muted, textDecoration: 'underline', cursor: 'pointer', fontSize: '12px', padding: '0' }, { type: 'button', textContent: 'Clear' });
  footer.append(sampleBtn, clearBtn);
  panel.appendChild(footer);

  // Approve and keep (light version of the full modal's "Preview and approve" step).
  const approveRow = el('div', { display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '8px', flexWrap: 'wrap' });
  const approveBtn = studioBtn('button', 'btn-secondary-modern', {}, { type: 'button', textContent: 'Approve and keep' });
  const approveNote = el('span', { ...modalHint, margin: '0' });
  approveNote.setAttribute('role', 'status');
  const fullBtn = studioBtn('button', 'btn-primary-modern', { marginTop: '8px', width: '100%' }, { type: 'button', textContent: 'Preview and approve →' });
  fullBtn.setAttribute('aria-label', 'Open the full Preview and approve step for this video');
  fullBtn.style.display = onPreviewApprove ? 'flex' : 'none';
  // Practice: the REAL personalization engine on this clip (not the quick text overlay), shown over the video.
  const practiceBtn = studioBtn('button', 'btn-secondary-modern', { marginTop: '6px', width: '100%' }, { type: 'button', textContent: 'See the real video' });
  practiceBtn.setAttribute('aria-label', 'Render your details onto this demo with the real personalization engine');
  practiceBtn.style.display = onPractice ? 'flex' : 'none';
  approveRow.append(approveBtn, approveNote, practiceBtn, fullBtn);
  panel.appendChild(approveRow);

  // On small cards the sheet covers most of the video, so offer the full-screen studio (what is typed carries over).
  const bigLink = el('button', { display: 'none', background: 'none', border: '0', padding: '0 0 8px', cursor: 'pointer', color: C.cyan, font: 'inherit', fontSize: '12px', fontWeight: '700', textAlign: 'left' }, { type: 'button', textContent: 'Type in a bigger window ↗' });
  bigLink.setAttribute('aria-label', 'Open the full-screen studio to type and see your details on the video');
  bigLink.addEventListener('click', () => practiceBtn.click());
  bigLink.style.padding = '0'; bigLink.style.fontSize = '11px';
  titleWrap.append(bigLink);

  root.append(tab, panel);

  // Before / After / Split bar: floats on the video while the panel is closed, so the
  // visitor can compare the original clip with their personalized one.
  const bar = el('div', {
    position: 'absolute', top: '8px', left: '50%', transform: 'translateX(-50%)', zIndex: '30', display: 'none',
    background: C.modal, border: `1px solid ${C.borderStrong}`, borderRadius: '999px', padding: '3px', gap: '3px',
  });
  bar.setAttribute('data-pz-viewbar', '');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Compare original and personalized');
  const viewBtns = new Map();
  for (const [key, label] of [['before', 'Before'], ['after', 'After'], ['split', 'Split']]) {
    const b = studioBtn('button', 'btn-secondary-modern', { padding: '3px 8px', fontSize: 10 }, { type: 'button', textContent: label });
    b.addEventListener('click', () => store.setView(key));
    viewBtns.set(key, b);
    bar.appendChild(b);
  }
  function syncBar() {
    const { enabled, view } = store.get();
    bar.style.display = enabled && !store.get().demoing ? 'flex' : 'none';
    for (const [key, b] of viewBtns) {
      b.setAttribute('aria-pressed', String(key === view)); // the studios' selected look (neon) comes from aria-pressed
    }
  }
  function syncApprove() {
    const s = store.get();
    const stale = isApprovalStale(s);
    approveBtn.disabled = s.approved && !stale;
    approveBtn.textContent = s.approved && !stale ? 'Approved ✓' : stale ? 'Approve again' : 'Approve and keep';
    approveNote.textContent = stale ? 'Changed since you approved.' : '';
  }

  // ---- layout ---------------------------------------------------------------
  function layout() {
    sheet = frame.clientWidth > 0 && frame.clientWidth < SHEET_BELOW;
    bigLink.style.display = open && sheet && onPractice ? 'block' : 'none';
    // In the sheet the header (with the bigger-window link) stays pinned while the fields scroll.
    Object.assign(header.style, sheet ? { position: 'sticky', top: '-12px', zIndex: '2', background: C.panel, padding: '12px 0 6px', margin: '-12px 0 4px' } : { position: 'static', top: '', zIndex: '', background: '', padding: '', margin: '0 0 8px' });
    // Collapsed: a slim tab on the left edge. Expanded: a column slides out from the left edge (a short sheet from
    // the bottom on phones) and the rest of the video stays visible beside it, so the visitor watches while typing.
    if (open) {
      if (sheet) {
        Object.assign(root.style, { top: 'auto', bottom: '0', left: '0', right: '0', width: '', maxWidth: '', height: '66%', flexDirection: 'column', alignItems: 'stretch' });
        Object.assign(panel.style, { width: '100%', height: '100%', borderRight: '0', borderTop: `1px solid ${C.borderStrong}`, padding: '12px 14px' });
      } else {
        Object.assign(root.style, { top: '0', bottom: '0', left: '0', right: 'auto', width: `${PANEL_W}px`, maxWidth: '58%', height: '', flexDirection: 'row', alignItems: 'stretch' });
        // The card draws its category badge above the frame's top-left: leave that strip clear.
        Object.assign(panel.style, { width: '100%', height: '100%', borderTop: '0', borderRight: `1px solid ${C.borderStrong}`, padding: '48px 16px 16px' });
      }
    } else {
      Object.assign(root.style, { top: '0', bottom: '0', left: '0', right: 'auto', width: '', maxWidth: '', height: '', flexDirection: 'row', alignItems: 'stretch' });
      Object.assign(tab.style, { width: `${TAB_W}px`, height: '100%', writingMode: 'vertical-rl', padding: '0', borderRadius: '0', borderTop: '0' });
    }
    // With the panel open, park the Before / After / Split bar just right of it so it stays on the visible video.
    if (open && !sheet) Object.assign(bar.style, { left: `${(root.offsetWidth || PANEL_W) + 8}px`, transform: 'none' });
    else Object.assign(bar.style, { left: '50%', transform: 'translateX(-50%)' });
  }

  function slideIn() {
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { panel.style.transition = 'none'; panel.style.transform = 'none'; return; }
    panel.style.transition = 'none';
    panel.style.transform = sheet ? 'translateY(100%)' : 'translateX(-100%)';
    void panel.offsetWidth; // commit the start position so the slide animates
    panel.style.transition = 'transform .18s ease-out';
    panel.style.transform = 'none';
  }

  function setOpen(next, { focus = true } = {}) {
    open = next;
    layout();
    panel.style.display = open ? 'block' : 'none';
    tab.style.display = open ? 'none' : 'flex';
    if (open) slideIn();
    tab.setAttribute('aria-expanded', String(open));
    syncBar();
    if (open) {
      store.stopDemo?.();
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
  let swatchKey = '';
  function renderSwatches() {
    const { brand } = store.get();
    const palette = brand?.palette || [];
    // Only the chosen colour changed: restyle the buttons in place so a keyboard user keeps focus on the one they pressed.
    if (swatchKey === palette.join(',') && swatchRow.querySelector('button')) {
      for (const b of swatchRow.querySelectorAll('button')) {
        const on = b.dataset.hex === brand.accent;
        b.setAttribute('aria-pressed', String(on));
        b.style.border = on ? '2px solid #fff' : '1px solid rgba(255,255,255,.3)';
      }
      return;
    }
    swatchKey = palette.join(',');
    swatchRow.replaceChildren();
    swatchRow.style.display = palette.length > 1 ? 'flex' : 'none';
    if (palette.length < 2) return;
    swatchRow.appendChild(el('span', { fontSize: '9px', letterSpacing: '.12em', textTransform: 'uppercase', color: C.muted }, { textContent: 'Brand color' }));
    for (const hex of palette) {
      const b = el('button', { width: '18px', height: '18px', borderRadius: '50%', background: hex, cursor: 'pointer', padding: '0', border: hex === brand.accent ? '2px solid #fff' : '1px solid rgba(255,255,255,.3)' }, { type: 'button' });
      b.dataset.hex = hex;
      b.setAttribute('aria-label', `Use brand color ${hex}`);
      b.setAttribute('aria-pressed', String(hex === brand.accent));
      b.addEventListener('click', () => store.setAccent(hex));
      swatchRow.appendChild(b);
    }
  }
  const unsubscribe = store.subscribe(() => { sync(); renderSwatches(); syncBar(); syncApprove(); });
  sync();
  renderSwatches();
  syncBar();
  syncApprove();

  // ---- events ---------------------------------------------------------------
  tab.addEventListener('click', () => setOpen(true));
  tab.addEventListener('pointerenter', () => store.startDemo?.());
  tab.addEventListener('focus', () => store.startDemo?.());
  closeBtn.addEventListener('click', () => setOpen(false));
  for (const [key, input] of inputs) input.addEventListener('input', () => store.setInput(key, input.value));
  siteInput.addEventListener('input', () => store.setWebsite(siteInput.value));
  siteInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fillBtn.click(); } });
  sampleBtn.addEventListener('click', () => store.useSample());
  clearBtn.addEventListener('click', () => store.clear());
  approveBtn.addEventListener('click', () => store.approve());
  practiceBtn.addEventListener('click', () => { setOpen(false); Promise.resolve(onPractice?.(frame, store)).catch(() => { status.style.color = C.danger; status.textContent = 'Could not start the real preview. Try again.'; }); });
  // Opening can take a few seconds while an unloaded clip reports its length and shape, so show that it's working.
  fullBtn.addEventListener('click', () => {
    if (fullBtn.disabled) return;
    const label = fullBtn.textContent;
    fullBtn.disabled = true;
    fullBtn.setAttribute('aria-busy', 'true');
    fullBtn.textContent = 'Opening…';
    Promise.resolve(onPreviewApprove?.(frame, store.get(), fullBtn))
      .catch(() => { status.style.color = C.danger; status.textContent = 'Could not open the full preview. Try again.'; })
      .finally(() => { fullBtn.disabled = false; fullBtn.removeAttribute('aria-busy'); fullBtn.textContent = label; });
  });

  fillBtn.addEventListener('click', async () => {
    const website = siteInput.value;
    status.style.color = C.danger;
    if (!normalizeWebsiteUrl(website)) { status.textContent = 'Enter a website like acme.com.'; return; }
    abort?.abort();
    abort = new AbortController();
    fillBtn.disabled = true;
    status.style.color = C.muted;
    status.textContent = 'Looking…';
    try {
      const ep = store.beginLookup();
      const brand = await fetchBrandFromUrl(website, { signal: abort.signal });
      if (store.epoch() !== ep) { status.textContent = ''; return; }
      store.applyBrand(brand);
      status.style.color = NEON;
      status.textContent = 'Pulled your brand.';
    } catch (err) {
      if (err?.name === 'AbortError') return;
      status.style.color = C.danger;
      status.textContent = err?.message || 'Lookup failed. Try again.';
    } finally {
      fillBtn.disabled = false;
    }
  });

  // The card is clickable (and `role=button`) in some places: nothing that
  // happens in the sidebar may reach it, or typing a space would open the demo.
  [root, bar].forEach((node) => ['click', 'dblclick', 'pointerdown', 'mousedown', 'touchstart', 'keydown', 'keyup', 'keypress', 'focusin'].forEach((type) => {
    node.addEventListener(type, (e) => {
      if (type === 'keydown' && e.key === 'Escape' && open) setOpen(false);
      e.stopPropagation();
    });
  }));

  let resizeObs = null;
  if (typeof window.ResizeObserver === 'function') {
    resizeObs = new window.ResizeObserver(() => layout());
    resizeObs.observe(frame);
  }

  if (getComputedStyle(frame).position === 'static') frame.style.position = 'relative';
  layout();
  frame.appendChild(root);
  frame.appendChild(bar);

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
      bar.remove();
    },
  };
}
